"""The sound map: <out>/map.json puts tracks that sound similar near each other, in groups with plain names.

{"version": 1, "tracks": {id: [x, y, group]}, "groups": [{"id", "name", "words"}], "free": id}, with x and y from 0 to 1.
A new map starts from the last one, so the picture that the person knows stays: old tracks move a little, and
groups keep their id and name. Sessions keep the ids too, so a new group never gets an old id: "free" is the next one. docs/decisions/sound-map.md says why the features and the layout are these.
"""

import json
import re
from itertools import combinations
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.manifold import TSNE
from threadpoolctl import threadpool_limits

MAP_FILE = "map.json"
STEMS = ("kick", "bass", "hihat", "vocal", "instruments")
WEIGHTS = {"tempo": 3.0, "timbre_loud": 2.0, "timbre_quiet": 1.0, "timbre_change": 1.0, "stems": 1.5}
PERPLEXITY = 28
SMALL = 8              # tracks: a neighbour layout needs more than this
EXTENT = 110           # the usual width of a t-SNE layout, to start again from positions between 0 and 1
CALM = 50              # tracks for each unit of the learning rate when a layout settles: one tenth of the usual rate moves the old tracks less
MAX_GROUPS = 8
GROUP_GROWTH = 14      # the number of groups is the root of tracks / GROUP_GROWTH: 930 tracks make 8, 30 tracks make 1 or 2
WORDS = {              # measured on the whole track: (more than the other tracks, less than the other tracks)
    "tempo": ("fast tempo", "slow tempo"), "kick": ("strong kick", "little kick"), "bass": ("heavy bass", "light bass"),
    "hihat": ("busy hats", "soft hats"), "vocal": ("many vocals", "few vocals"), "instruments": ("full melody", "little melody"),
    "contrast": ("big contrast", "even level"), "bright": ("bright sound", "dark sound"), "onsets": ("dense rhythm", "sparse rhythm"),
    "breaks": ("long breaks", "short breaks"), "drops": ("long drops", "short drops"),
}


def _rows(values, n):
    """One row per bar; a bar or a descriptor without a value is 0."""
    return np.nan_to_num(np.asarray(values if values is not None else np.zeros(n), float))


def place_features(doc):
    """{block: numbers} that put a track on the map: tempo, timbre of the loud and the quiet bars, how much the timbre changes, stem levels."""
    levels = doc["bars"]["levels"]
    loud = _rows(levels["loud"], 0)
    mfcc = _rows(doc["bars"].get("descriptors", {}).get("mfcc", np.zeros((len(loud), 13))), 0)[:, 1:]   # the first one is only loudness
    top, low = loud >= np.quantile(loud, 0.6), loud <= np.quantile(loud, 0.25)
    change = np.abs(np.diff(mfcc, axis=0)).mean(axis=0) if len(mfcc) > 1 else np.zeros(mfcc.shape[1])
    return {"tempo": [np.log2(doc["grid"]["bpm"])], "timbre_loud": mfcc[top].mean(axis=0), "timbre_quiet": mfcc[low].mean(axis=0),
            "timbre_change": change, "stems": [_rows(levels.get(s), len(loud))[top].mean() for s in STEMS]}


def word_features(doc, sections):
    """The numbers behind WORDS, in the same order."""
    levels, descriptors = doc["bars"]["levels"], doc["bars"].get("descriptors", {})
    n = len(levels["loud"])
    share = lambda label: sum(s["end_bar"] - s["start_bar"] for s in sections if s["label"] == label) / n
    mfcc = _rows(descriptors.get("mfcc", np.zeros((n, 13))), n)
    # the centroid is scaled inside each track, so it cannot compare tracks: the spectral tilt (second MFCC) can
    return [doc["grid"]["bpm"], *(_rows(levels.get(s), n).mean() for s in STEMS), _rows(levels["loud"], n).std(), -mfcc[:, 1].mean(),
            _rows(descriptors.get("onset_rate"), n).mean(), share("breakdown"), share("drop")]


def standard(X):
    """Each column as distance from the mean in standard deviations, 3 at most."""
    X = np.asarray(X, float)
    spread = X.std(axis=0)
    return np.clip((X - X.mean(axis=0)) / np.where(spread > 1e-9, spread, np.inf), -3, 3)


def sound_space(blocks, weights=WEIGHTS):
    """One row per track, where a short distance means a similar sound: each block counts by its weight, not by its size."""
    return np.hstack([standard([b[name] for b in blocks]) * weight / np.sqrt(np.size(blocks[0][name])) for name, weight in weights.items()])


def unit(P):
    """Positions stretched to 0..1 on each axis."""
    low, size = P.min(axis=0), np.ptp(P, axis=0)
    return np.where(size > 1e-9, (P - low) / np.where(size > 1e-9, size, 1), 0.5)


def align(P, old, known):
    """P turned, mirrored, scaled and moved onto the old positions of the known tracks; it grows past 0..1 only to be squeezed back."""
    a, b = P[known], old[known]
    ca, cb = a.mean(axis=0), b.mean(axis=0)
    u, s, vt = np.linalg.svd((a - ca).T @ (b - cb))
    P = (P - ca) @ (u @ vt) * (s.sum() / max(np.square(a - ca).sum(), 1e-12)) + cb
    low, high = np.minimum(P.min(axis=0), 0), np.maximum(P.max(axis=0), 1)
    return (P - low) / (high - low)


def principal(X):
    X = X - X.mean(axis=0)
    u, s, _ = np.linalg.svd(X, full_matrices=False)
    P = np.zeros((len(X), 2))
    P[:, :min(2, len(s))] = (u * s)[:, :2]
    return P


def neighbours(X, start=None):
    """t-SNE. From `start` it only settles: no early exaggeration, which would tear the picture apart."""
    settle = {"max_iter": 500} if start is None else {"early_exaggeration": 1.0, "max_iter": 250, "learning_rate": max(len(X) / CALM, 1.0)}
    return TSNE(perplexity=min(PERPLEXITY, (len(X) - 1) / 4), init="pca" if start is None else start.astype(np.float32),
                random_state=4, **settle).fit_transform(X)


def _beside_similar(X, old, known, nearest=3):
    """The old positions, with each new track between the known tracks that sound most like it."""
    start = old.copy()
    for i in np.flatnonzero(~known):
        d = np.linalg.norm(X[known] - X[i], axis=1)
        k = np.argsort(d)[:nearest]
        start[i] = np.average(old[known][k], axis=0, weights=1 / (d[k] + 1e-6))
    return start


def layout(X, old):
    """Positions 0 to 1 for the rows of X. `old` holds the last positions, NaN for a new track."""
    known = ~np.isnan(old[:, 0])
    if known.all():
        return old
    if len(X) <= SMALL:
        P = principal(X)
    elif 3 * known.sum() >= 2 * len(X):
        P = neighbours(X, (_beside_similar(X, old, known) - 0.5) * EXTENT)
    else:
        P = neighbours(X)
    return align(P, old, known) if known.sum() >= 3 else unit(P)


def _halves(P):
    """Which rows are in the smaller half of these positions."""
    half = KMeans(2, n_init=5, random_state=4).fit_predict(P)
    return half == np.argmin(np.bincount(half))


def _settled(P, groups):
    """Every position in the group with the nearest middle, until nothing changes."""
    ids = np.unique(groups)
    return ids[KMeans(len(ids), init=np.array([P[groups == g].mean(axis=0) for g in ids]), n_init=1).fit_predict(P)]


def regroup(P, old, free):
    """A group id for each position. `old` holds the last group ids, -1 for none. An old track keeps its group and a new one joins
    the nearest; when the library asks for more groups, the widest one splits and its larger part keeps the id.
    The smaller part gets the next `free` id."""
    wanted = int(np.clip(round((len(P) / GROUP_GROWTH) ** 0.5), 1, MAX_GROUPS))
    first_map = (old < 0).all()
    ids = [free] if first_map else np.unique(old[old >= 0])
    middles = [P.mean(axis=0)] if first_map else [P[old == g].mean(axis=0) for g in ids]
    nearest = np.array(ids)[np.argmin([np.linalg.norm(P - middle, axis=1) for middle in middles], axis=0)]
    groups = np.where(old < 0, nearest, old)
    free = max(free, groups.max() + 1)
    while len(np.unique(groups)) < wanted:
        widest = max(np.unique(groups), key=lambda g: np.square(P[groups == g] - P[groups == g].mean(axis=0)).sum())
        rows = np.flatnonzero(groups == widest)
        groups[rows[_halves(P[rows])]] = free
        free += 1
        groups = _settled(P, groups) if first_map else groups
    return groups


def ranked_words(z):
    """The words for one group's distance from all tracks, strongest first."""
    order = np.argsort(-np.abs(z), kind="stable")
    return [list(WORDS.values())[i][0 if z[i] > 0 else 1] for i in order]


def group_names(middles, taken=()):
    """{group: (name, words)}: the two strongest words, or the next pair when another group has these. middles: {group: distances}."""
    if len(middles) + len(taken) == 1:
        return {g: ("All tracks", []) for g in middles}   # there is nothing to compare with
    used, names = {frozenset(name.lower().split(", ")) for name in taken}, {}
    for g, z in sorted(middles.items(), key=lambda item: -np.sort(np.abs(item[1]))[-2:].sum()):
        words = ranked_words(z)
        pair = next(p for p in sorted(combinations(range(len(words)), 2), key=sum) if frozenset(words[i] for i in p) not in used)
        chosen = [words[i] for i in pair]
        used.add(frozenset(chosen))
        names[g] = (", ".join(chosen).capitalize(), [*chosen, *(w for w in words if w not in chosen)][:4])
    return names


def keeps_name(was, now):
    """Is this still the group the person knows? At least half of its tracks stayed, and they are at least half of it."""
    stayed = (was & now).sum()
    return 2 * stayed >= was.sum() and 2 * stayed >= now.sum()


def sound_map(ids, blocks, measures, last=None):
    """The map document. blocks: place_features per track, measures: word_features per track, last: the last map document."""
    if not ids:
        return {**(last or {}), "version": 1, "tracks": {}, "groups": []}
    last = last or {"tracks": {}, "groups": []}
    before = [last["tracks"].get(tid, (np.nan, np.nan, -1)) for tid in ids]
    P = layout(sound_space(blocks), np.array([b[:2] for b in before], float))
    old = np.array([b[2] for b in before], int)
    free = last.get("free", max((g["id"] + 1 for g in last["groups"]), default=0))
    groups = old if (old >= 0).all() else regroup(P, old, free)
    Z = standard(measures)
    kept = {g["id"]: g for g in last["groups"] if g["words"] and keeps_name(old == g["id"], groups == g["id"])}
    fresh = group_names({g: Z[groups == g].mean(axis=0) for g in map(int, np.unique(groups)) if g not in kept}, [g["name"] for g in kept.values()])
    named = {**kept, **{g: {"id": g, "name": name, "words": words} for g, (name, words) in fresh.items()}}
    return {"version": 1, "tracks": {tid: [round(float(x), 4), round(float(y), 4), int(g)] for tid, (x, y), g in zip(ids, P, groups)},
            "groups": [named[g] for g in sorted(named) if (groups == g).any()], "free": max(free, int(groups.max()) + 1)}


def _load(out_dir, path):
    doc = json.loads(path.read_text())
    final = out_dir / "final" / path.name
    sections = json.loads(final.read_text())["sections"] if final.exists() else doc["sections"]
    return path.stem, place_features(doc), word_features(doc, sections)


def write_map(out_dir):
    """Makes the map of every analysed track and returns it. Without a new track the last map stays."""
    from .analyze import write_atomic

    out_dir = Path(out_dir)
    path = out_dir / MAP_FILE
    last = json.loads(path.read_text()) if path.exists() else None
    files = [f for f in sorted(out_dir.glob("*.json")) if re.fullmatch(r"[0-9a-f]{16}\.json", f.name)]
    if last and last["tracks"].keys() == {f.stem for f in files}:
        return last
    rows = [_load(out_dir, f) for f in files]
    ids, blocks, measures = zip(*rows) if rows else ((), (), ())
    with threadpool_limits(1):   # on a busy computer, threads that wait for each other make this many times slower
        result = sound_map(ids, blocks, measures, last)
    write_atomic(path, json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    return result
