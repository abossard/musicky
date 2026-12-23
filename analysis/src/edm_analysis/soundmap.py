"""The sound map: <out>/map.json puts tracks that sound similar near each other, and it has the measured sound of each track.

{"version": 2, "tracks": {id: [x, y]}, "sounds": {id: [41 whole numbers]}}, with x and y from 0 to 1.
The numbers of a sound, in this order: 12 for the tone of the loud bars, 12 for the tone of the quiet bars, 12 for the change
of the tone from bar to bar, and the stem levels of kick, bass, hihat, vocal and instruments. Each number is a whole number
from -127 to 127. All have the same scale, so the distance between two sounds says how different they are. Tempo is not in it.
A new map starts from the last one, so the picture that the person knows stays: old tracks move a little.
docs/decisions/sound-map.md says why the features and the layout are these.
"""

import json
import re
from pathlib import Path

import numpy as np
from sklearn.manifold import TSNE
from threadpoolctl import threadpool_limits

MAP_FILE = "map.json"
VERSION = 2
STEMS = ("kick", "bass", "hihat", "vocal", "instruments")
WEIGHTS = {"tempo": 3.0, "timbre_loud": 2.0, "timbre_quiet": 1.0, "timbre_change": 1.0, "stems": 1.5}
SOUND_WEIGHTS = {name: weight for name, weight in WEIGHTS.items() if name != "tempo"}
SOUND_SCALE = 127 / (3 * 1.5 / 5 ** 0.5)   # the largest number that a sound can have: 3 deviations of a stem level
PERPLEXITY = 28
SMALL = 8              # tracks: a neighbour layout needs more than this
EXTENT = 110           # the usual width of a t-SNE layout, to start again from positions between 0 and 1
CALM = 50              # tracks for each unit of the learning rate when a layout settles: one tenth of the usual rate moves the old tracks less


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


def sound_map(ids, blocks, last=None):
    """The map document. blocks: place_features per track, last: the last map document, also of an older version."""
    if not ids:
        return {"version": VERSION, "tracks": {}, "sounds": {}}
    before = (last or {}).get("tracks", {})
    P = layout(sound_space(blocks), np.array([before.get(tid, (np.nan, np.nan))[:2] for tid in ids], float))
    sounds = np.round(sound_space(blocks, SOUND_WEIGHTS) * SOUND_SCALE).astype(int)
    return {"version": VERSION, "tracks": {tid: [round(float(x), 4), round(float(y), 4)] for tid, (x, y) in zip(ids, P)},
            "sounds": dict(zip(ids, sounds.tolist()))}


def write_map(out_dir):
    """Makes the map of every analysed track and returns it. Without a new analysis the last map stays."""
    from .analyze import write_atomic

    out_dir = Path(out_dir)
    path = out_dir / MAP_FILE
    last = json.loads(path.read_text()) if path.exists() else None
    files = [f for f in sorted(out_dir.glob("*.json")) if re.fullmatch(r"[0-9a-f]{16}\.json", f.name)]
    if last and last["version"] == VERSION and last["tracks"].keys() == {f.stem for f in files} and not any(f.stat().st_mtime_ns > path.stat().st_mtime_ns for f in files):
        return last
    ids = [f.stem for f in files]
    blocks = [place_features(json.loads(f.read_text())) for f in files]
    with threadpool_limits(1):   # on a busy computer, threads that wait for each other make this many times slower
        result = sound_map(ids, blocks, last)
    write_atomic(path, json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    return result
