"""Which analysis belongs to a music file.

The id of a track is the start of the sha256 that its file had at the first analysis. A program that writes a tag changes the
sha256 but not the sound, so the id comes from the first of these that knows it: the note about an unchanged file, the hidden frame
that Musicky wrote, the sha256, and the place of the file when the analysis there has the same waveform.
"""

import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np

from . import audio
from .features import SR, peaks
from .tags import read_tags

NOTES_FILE = "files.json"     # {path: [size, modified, sha256 of the analysis]}
SAME_WAVE = 0.005             # largest difference of two waveforms that are the same sound


def file_sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _read(path):
    return json.loads(path.read_text()) if path.exists() else {}


def _stamp(path):
    st = path.stat()
    return [st.st_size, st.st_mtime_ns]


def _known_sha(out_dir, track_id):
    """The full sha256 in the analysis with this id, or None without an analysis."""
    doc = _read(out_dir / f"{track_id}.json")
    return doc["track"]["sha256"] if doc else None


def _same_sound(path, doc):
    """Does the file have the waveform of the analysis? Decoded in the same two steps, so an equal sound gives equal numbers."""
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "track.wav"
        audio.decode(path, 44100, mono=False, out=wav)
        wave = peaks(audio.decode(wav, SR), SR)
    stored = np.asarray(doc["peaks"]["values"])
    return len(wave) == len(stored) and np.abs(wave - stored).max(initial=0) < SAME_WAVE


def _find(path, out_dir):
    hidden = read_tags(path).id
    if hidden:
        return _known_sha(out_dir, hidden) or hidden + file_sha(path)[len(hidden):]
    sha = file_sha(path)
    if _known_sha(out_dir, sha[:16]):
        return sha
    here = next((tid for tid, entry in _read(out_dir / "index.json").items() if entry["path"] == str(path)), None)
    doc = _read(out_dir / f"{here}.json") if here else None
    return doc["track"]["sha256"] if doc and _same_sound(path, doc) else sha


def identify(path, out_dir):
    """The sha256 that names the analysis of this file, present or still to be made: its first 16 digits are the track id."""
    from .analyze import write_atomic

    path, out_dir = Path(path), Path(out_dir)
    notes, stamp = _read(out_dir / NOTES_FILE), _stamp(path)
    note = notes.get(str(path))
    if note and note[:2] == stamp:
        return note[2]
    sha = _find(path, out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    write_atomic(out_dir / NOTES_FILE, json.dumps({**notes, str(path): [*stamp, sha]}, separators=(",", ":")))
    return sha
