"""Which analysis belongs to a music file.

The id of a track is the start of the sha256 that its file had at the first analysis. A program that writes a tag changes the
sha256 but not the sound, so the id comes from the first of these that knows it: the note about an unchanged file, the hidden frame
that Musicky wrote, the sha256, and the place of the file. A new edit that kept the tags is a different track, so the frame and the
place count only for the same sound. The frame has the audio_hash of its file. An older frame and the place have no hash, so the
waveform of the analysis there must be the same. The frame also does not count while the file of the analysis is still there with a
different sound, artist, title or remixer: then these are two tracks.
"""

import hashlib
import json
import os
import tempfile
from pathlib import Path

import numpy as np

from . import audio
from .features import SR, peaks
from .tags import read_tags

NOTES_FILE = "file-notes.json"     # {path: [size, modified, sha256 of the analysis]}
SAME_WAVE = 0.005             # largest difference of two waveforms that are the same sound


def file_sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# Kilobits for each second in a layer 3 frame, by the number in its head: MPEG 1, then MPEG 2 and 2.5.
BITRATES = ((0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0), (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0))
RATES = (44100, 48000, 32000, 0)


def _frame_length(data, at):
    """The length of the layer 3 frame that starts here. 0: there is none."""
    if at + 4 > len(data) or data[at] != 0xFF or data[at + 1] & 0xE0 != 0xE0 or data[at + 1] & 0x06 != 0x02:
        return 0
    version = data[at + 1] >> 3 & 3   # 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
    bitrate = BITRATES[version != 3][data[at + 2] >> 4]
    rate = RATES[data[at + 2] >> 2 & 3]
    if version == 1 or not bitrate or not rate:
        return 0
    return (144 if version == 3 else 72) * bitrate * 1000 // (rate // {3: 1, 2: 2, 0: 4}[version]) + (data[at + 2] >> 1 & 1)


def audio_hash(path):
    """The start of sound_sha, as the hidden frame of Musicky has it."""
    return sound_sha(path)[:16]


def sound_sha(path):
    """The sound of an MP3 file without its tags: the same number as app/server/audioHash.ts."""
    data = Path(path).read_bytes()
    start, end = 0, len(data)
    if data[:3] == b"ID3" and len(data) >= 10:
        start = 10 + sum((byte & 0x7F) << shift for byte, shift in zip(data[6:10], (21, 14, 7, 0))) + (10 if data[5] & 0x10 else 0)
    while start < len(data) and not data[start]:
        start += 1
    if data[-128:-125] == b"TAG":
        end -= 128
    footer = end - 32
    if footer >= 0 and data[footer:footer + 8] == b"APETAGEX":
        size, flags = (int.from_bytes(data[footer + at:footer + at + 4], "little") for at in (12, 20))
        end -= size + (32 if flags & 0x80000000 else 0)
    length = _frame_length(data, start)
    head = data[start:start + min(length, 200)]
    if any(word in head for word in (b"Xing", b"Info", b"VBRI")):
        start += length
    return hashlib.sha256(data[start:max(start, end)]).hexdigest()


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


def _names(path):
    """What names the track of a file. Without an artist or a title in the tag, the name of the file gives it."""
    tags = read_tags(path)
    return tags.artist, tags.title, tags.remixer, None if tags.artist and tags.title else path.stem


def _is_other_track(path, out_dir, track_id):
    """Is the file of this analysis a different file that is still there, and not a copy of this one? A file in the cloud cannot show that."""
    entry = _read(out_dir / "index.json").get(track_id)
    first = Path(entry["path"]) if entry else None
    if not first or not first.exists() or first.samefile(path):
        return False
    if not first.stat().st_blocks or not os.access(first, os.R_OK):
        return True
    return _names(first) != _names(path) or audio_hash(first) != audio_hash(path)


def _find(path, out_dir):
    """(sha256, is it certain?)."""
    tags = read_tags(path)
    if tags.id and tags.sound in (None, audio_hash(path)):
        doc = _read(out_dir / f"{tags.id}.json")
        if not doc:   # a claim, until there is an analysis and its file to compare with
            return tags.id + file_sha(path)[len(tags.id):], False
        if (tags.sound or _same_sound(path, doc)) and not _is_other_track(path, out_dir, tags.id):
            return doc["track"]["sha256"], True
    sha = file_sha(path)
    if _known_sha(out_dir, sha[:16]):
        return sha, True
    here = next((tid for tid, entry in _read(out_dir / "index.json").items() if entry["path"] == str(path)), None)
    doc = _read(out_dir / f"{here}.json") if here else None
    return (doc["track"]["sha256"] if doc and _same_sound(path, doc) else sha), True


def identify(path, out_dir):
    """The sha256 that names the analysis of this file, present or still to be made: its first 16 digits are the track id."""
    from .analyze import write_atomic

    path, out_dir = Path(path), Path(out_dir)
    notes, stamp = _read(out_dir / NOTES_FILE), _stamp(path)
    note = notes.get(str(path))
    if note and note[:2] == stamp:
        return note[2]
    sha, certain = _find(path, out_dir)
    if certain:
        out_dir.mkdir(parents=True, exist_ok=True)
        write_atomic(out_dir / NOTES_FILE, json.dumps({**notes, str(path): [*stamp, sha]}, separators=(",", ":")))
    return sha
