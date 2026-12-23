"""Analyses with errors, made by an older version of the analysis. The file old.json names them until they are analyzed again.

The server of Musicky reads this file with the library, so the person sees the old tracks at once.
"""

import json
import sys
from pathlib import Path

import numpy as np

from .analyze import write_atomic
from .features import SILENCE
from .grid import fit_grid

OLD_FILE = "old.json"        # the ids of the old tracks
WRONG_TEMPO = 0.02           # BPM between the stored grid and the grid that fits its own beats
MISSING_BARS = 10.0          # seconds of sound after the last bar


def has_errors(doc):
    """Is something wrong in this raw analysis that a new one does right? A new analysis has levels in all bars, bars to the last sound, and the grid that fits its beats."""
    grid, starts, wave = doc["grid"], doc["bars"]["start"], np.asarray(doc["peaks"]["values"], float)
    if any(np.isnan(np.asarray(levels, float)).any() for levels in doc["bars"]["levels"].values()):
        return True
    heard = np.flatnonzero(wave > SILENCE * wave.max(initial=0))
    if len(heard) and heard[-1] / doc["peaks"]["rate"] - (starts[-1] + grid["beats_per_bar"] * grid["period"]) > MISSING_BARS:
        return True
    return abs(fit_grid(doc["raw"]["beats"], doc["raw"]["downbeats"]).bpm - grid["bpm"]) > WRONG_TEMPO


def find_old(out_dir):
    """Looks at all analyses one time and writes their list. This takes some seconds for 1,000 tracks. A damaged analysis is not in it."""
    from .pipeline import read_index

    old = []
    for track_id in read_index(out_dir):
        try:
            if has_errors(json.loads((Path(out_dir) / f"{track_id}.json").read_text())):
                old.append(track_id)
        except Exception as e:
            print(f"{track_id}: the analysis cannot be read. {type(e).__name__}: {e}", file=sys.stderr, flush=True)
    write_atomic(Path(out_dir) / OLD_FILE, json.dumps(old))


def no_longer_old(out_dir, track_id):
    """Takes a track out of the list, because it has a new analysis now."""
    path = Path(out_dir) / OLD_FILE
    old = json.loads(path.read_text()) if path.exists() else []
    if track_id in old:
        write_atomic(path, json.dumps([other for other in old if other != track_id]))
