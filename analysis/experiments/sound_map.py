"""Measures ways to draw the sound map on an analysed library: uv run --project analysis python analysis/experiments/sound_map.py <analysis folder>

Two questions, each on the finished 2D picture: is a different version of the same song under the 10 nearest tracks, and which
share of the 10 nearest tracks has the same genre tag? The numbers are in docs/decisions/sound-map.md.
"""

import json
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.manifold import TSNE

from edm_analysis import soundmap
from edm_analysis.soundmap import PERPLEXITY, STEMS, WEIGHTS, _principal, place_features, sound_map, standard, unit, word_features
from edm_analysis.tags import genre

GENRES = ("bass house", "tech house", "afro house", "deep house", "future house", "electro house", "progressive house", "melodic house", "hip hop",
          "techno", "drum & bass", "minimal", "latin", "trance", "mainstage", "indie dance", "nu disco", "dance / pop", "dance pop", "electro pop", "house", "pop")
SAME_GENRE = {"dance / pop": "pop", "dance pop": "pop", "electro pop": "pop", "latin": "pop"}
FILLER = set("the a and of dj vs ft feat x original mix extended remix edit clean dirty radio intro club".split())


def genre_of(tag):
    """One of GENRES, or "" for a tag that says too little, such as "Electronic / Dance"."""
    return next((SAME_GENRE.get(g, g) for part in (tag or "").lower().split(",") for g in GENRES if g in part), "")


def words(text):
    return re.sub(r"[^\w ]+", " ", text.lower()).split()


def versions(titles):
    """{row: rows with another version of the same song}. The same artist or title, and a common word on the other side of the dash; copies do not count."""
    bare = lambda s: " ".join(words(re.sub(r"\([^)]*\)|\b(ft|feat)\b.*", "", s, flags=re.I)))
    clean = [re.sub(r"\s*(\d{4})?\s*\[[^\]]*\]|-DESKTOP-\w+", "", t).replace("\ufeff", "") for t in titles]
    sides = [tuple(bare(s) for s in t.partition(" - ")[::2]) for t in clean]
    whole = [frozenset(words(t)) - FILLER for t in clean]
    by_side, out = defaultdict(set), defaultdict(set)
    for i, pair in enumerate(sides):
        for side in pair:
            if len(side) >= 4:
                by_side[side].add(i)
    for side, rows in by_side.items():
        other = {i: {w for s in sides[i] if s != side for w in words(s)} - FILLER for i in rows}
        for i in rows if len(rows) <= 12 else ():
            out[i] |= {j for j in rows if j != i and other[i] & other[j] and whole[i] != whole[j]}
    return {i: found for i, found in out.items() if found}


def score(P, songs, genres):
    distance = np.square(P[:, None] - P[None]).sum(axis=-1)
    np.fill_diagonal(distance, np.inf)
    order = np.argsort(distance, axis=1)
    rank = np.argsort(order, axis=1)
    counts = Counter(genres)
    tagged = np.array([bool(g) and counts[g] >= 8 for g in genres])
    same = [np.mean([genres[j] == genres[i] for j in [j for j in order[i] if tagged[j]][:10]]) for i in np.flatnonzero(tagged)]
    return f"{np.mean([min(rank[i][j] for j in found) < 10 for i, found in songs.items()]):.3f} | {np.mean(same):.3f}"


def main(folder):
    paths = [f for f in sorted(Path(folder).glob("*.json")) if re.fullmatch(r"[0-9a-f]{16}\.json", f.name)]
    docs = [json.loads(f.read_text()) for f in paths]
    sections = [json.loads((Path(folder) / "final" / f.name).read_text())["sections"] for f in paths]
    songs, genres = versions([d["track"]["title"] for d in docs]), [genre_of(genre(d["track"]["path"])) for d in docs]
    blocks, measures = [place_features(d) for d in docs], [word_features(d, s) for d, s in zip(docs, sections)]
    join = lambda weights: np.hstack([standard([b[k] for b in blocks]) * w / np.sqrt(np.size(blocks[0][k])) for k, w in weights.items()])
    mfcc = [np.nan_to_num(np.array(d["bars"].get("descriptors", {}).get("mfcc", np.zeros((2, 13))), float)) for d in docs]
    timbre = standard([np.concatenate([m.mean(axis=0), m.std(axis=0)]) for m in mfcc])
    tsne = lambda X: TSNE(perplexity=PERPLEXITY, init="pca", random_state=4, n_jobs=1).fit_transform(X)
    descriptors, bars, plain = np.hstack([standard(measures), 0.45 * timbre]), join(WEIGHTS), join(dict.fromkeys(WEIGHTS, 1.0))
    print(f"{len(docs)} tracks, {len(songs)} with another version, {sum(map(bool, genres))} with a clear genre tag\n| way | version | genre | seconds |\n|---|---|---|---|")
    print(f"| chance | {score(np.random.default_rng(1).random((len(docs), 2)), songs, genres)} | |")
    for name, X, draw in (("track descriptors, PCA", descriptors, _principal), ("track descriptors, t-SNE", descriptors, tsne), ("timbre only, t-SNE", timbre, tsne),
                          ("bar data, PCA", bars, _principal), ("bar data without weights, t-SNE", plain, tsne), ("bar data, t-SNE (chosen)", bars, tsne)):
        began = time.time()
        P = draw(X)
        print(f"| {name} | {score(P, songs, genres)} | {time.time() - began:.0f} |", flush=True)
    print("\n| added tracks | median move | 90 % move less than | tracks that change group | version | genre |\n|---|---|---|---|---|---|")
    ids, order = [f.stem for f in paths], np.random.default_rng(3).permutation(len(docs))
    part = lambda rows, last=None: sound_map([ids[i] for i in rows], [blocks[i] for i in rows], [measures[i] for i in rows], last)
    for share in (0.02, 0.1, 0.3):
        first = part(sorted(order[int(share * len(ids)):]))
        after = part(range(len(ids)), first)
        was, now = (np.array([m["tracks"][t] for t in first["tracks"]]) for m in (first, after))
        moved = np.linalg.norm(was[:, :2] - now[:, :2], axis=1)
        P = np.array([after["tracks"][t][:2] for t in ids])
        print(f"| {share:.0%} | {np.median(moved):.3f} | {np.quantile(moved, 0.9):.3f} | {np.mean(was[:, 2] != now[:, 2]):.1%} | {score(P, songs, genres)} |", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
