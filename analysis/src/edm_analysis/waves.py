"""Fine curves of the five stems for the waveform of Musicky: <out>/waves/<track id>.bin

A file of version 1, little-endian. A change of this layout needs a new version here and in app/core/wave.ts.
   0  3 bytes  "MWV", then the version as one byte
   4  float32  values for each second, exact
   8  uint32   values for each curve
  12  int16    how much later than the beats of the analysis the kicks are, in 0.1 ms; -32768: not measured
  14  uint8    where the stems come from: a place in SOURCES
  15  uint8    0
  16  uint8    two curves for each stem, in the order of STEMS: the peaks, then the RMS
All curves of a track have one scale: 255 is the loudest stem.
"""

import json
import os
import struct
from pathlib import Path

import numpy as np

from . import audio
from .features import SR
from .grid import kicks_after

VERSION = 1
STEMS = ("vocal", "instruments", "bass", "kick", "hihat")
SOURCES = ("vdjstems", "htdemucs")
HOP = 147                           # samples for each value: SR / HOP is exactly 150, so the curve cannot run away from the sound
HEAD = struct.Struct("<3sBfIhBx")
NOT_MEASURED = -32768
LOUDEST = 99.8                      # percentile of the peaks that is 255, so one click does not make the rest small


def _path(out_dir, track_id):
    return Path(out_dir) / "waves" / f"{track_id}.bin"


def has_wave(out_dir, track_id):
    """Is there a curve of this version?"""
    try:
        with open(_path(out_dir, track_id), "rb") as f:
            return HEAD.unpack(f.read(HEAD.size))[:2] == (b"MWV", VERSION)
    except (OSError, struct.error):
        return False


def _curves(samples, frames):
    """(peaks, RMS) of a stem. A stem can be some samples shorter than its track."""
    x = np.zeros(frames * HOP, np.float32)
    x[: min(len(samples), len(x))] = samples[: len(x)]
    x = x.reshape(frames, HOP)
    return np.abs(x).max(axis=1), np.sqrt(np.mean(np.square(x), axis=1))


def write_wave(out_dir, doc, stems):
    """Writes the curves of the stems of one analysed track."""
    frames = int(np.ceil(doc["track"]["duration"] * SR / HOP))
    curves = [curve for name in STEMS for curve in _curves(stems.sounds[name], frames)]
    top = max(np.percentile(peak, LOUDEST) for peak in curves[::2]) or 1.0
    later = kicks_after(stems.drums, SR, doc["grid"]["period"], doc["grid"]["first_downbeat"])
    head = HEAD.pack(b"MWV", VERSION, SR / HOP, frames, NOT_MEASURED if later is None else round(later * 10000), SOURCES.index(stems.source))
    path = _path(out_dir, doc["track"]["sha256"][:16])
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    part.write_bytes(head + b"".join(np.round(np.clip(c / top, 0, 1) * 255).astype(np.uint8).tobytes() for c in curves))
    part.replace(path)


def make_wave(out_dir, track_id, path, separate=True):
    """Makes the curves of a track that has an analysis. Without `separate`, only from a complete stem file of VirtualDJ. Did it make them?"""
    doc = json.loads((Path(out_dir) / f"{track_id}.json").read_text())
    length = round(doc["track"]["duration"] * SR)
    stems = (audio.load_stems if separate else audio.load_vdj_stems)(path, SR, length)
    if stems:
        write_wave(out_dir, doc, stems)
    return stems is not None
