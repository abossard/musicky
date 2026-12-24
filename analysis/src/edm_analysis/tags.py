"""What the analysis reads from the ID3 tag of an MP3 file (version 2.3 and 2.4). It never writes to a music file."""

import gzip
import json
import re
import zlib
from dataclasses import dataclass

TRACK_ID = re.compile(r"[0-9a-f]{16}")
TEXT = ("latin-1", "utf-16", "utf-16-be", "utf-8")   # by the first byte of a frame


@dataclass(frozen=True)
class Tags:
    id: str | None = None        # the track id that Musicky wrote into its hidden frame
    artist: str | None = None
    title: str | None = None
    genre: str | None = None
    sound: str | None = None     # in the hidden frame: the audio_hash of the file that Musicky wrote it for
    remixer: str | None = None


def _plain(b):
    return int.from_bytes(b[:4])


def _safe(b):
    return b[0] << 21 | b[1] << 14 | b[2] << 7 | b[3]


def _undo_unsync(data):
    return data.replace(b"\xff\x00", b"\xff")


def _split(data, size):
    """([(id, flags, content)], did the frames fill the tag to its padding)."""
    at, frames = 0, []
    while at + 10 <= len(data) and re.fullmatch(rb"[A-Z][A-Z0-9]{3}", data[at:at + 4]):
        end = at + 10 + size(data[at + 4:at + 8])
        if end > len(data):
            break
        frames.append((data[at:at + 4].decode(), data[at + 9], data[at + 10:end]))
        at = end
    return frames, not data[at:].strip(b"\0")


def _content(version, unsync, flags, data):
    """The bytes of a frame without its extra fields, or None when they are compressed or encrypted."""
    if version == 3:
        return None if flags & 0xC0 else data[1 if flags & 0x20 else 0:]
    if flags & 0x0C:
        return None
    data = data[(1 if flags & 0x40 else 0) + (4 if flags & 0x01 else 0):]
    return _undo_unsync(data) if unsync or flags & 0x02 else data


def _frames(path):
    with open(path, "rb") as f:
        head = f.read(10)
        if len(head) < 10 or head[:3] != b"ID3" or head[3] not in (3, 4):
            return []
        data = f.read(_safe(head[6:]))
    version, unsync, extended = head[3], bool(head[5] & 0x80), bool(head[5] & 0x40)
    if version == 3 and unsync:
        data = _undo_unsync(data)
    if extended and len(data) >= 4:
        data = data[4 + _plain(data) if version == 3 else _safe(data):]
    frames, clean = _split(data, _plain if version == 3 else _safe)
    if version == 4 and not clean:   # old iTunes versions wrote plain sizes
        plain, plain_clean = _split(data, _plain)
        frames = plain if plain_clean else frames
    return [(name, content) for name, flags, body in frames if (content := _content(version, unsync, flags, body))]


def _text(content):
    if content[0] >= len(TEXT):
        return None
    return content[1:].decode(TEXT[content[0]], "replace").strip("\0\ufeff ").replace("\0", ", ") or None


def _split_text(encoding, data):
    """(text, rest) at the first end mark, which is 2 bytes long in UTF-16."""
    step = 2 if encoding in (1, 2) else 1
    end = next((at for at in range(0, len(data) - step + 1, step) if not any(data[at:at + step])), len(data))
    return data[:end], data[end + step:]


def _hidden(content):
    """(id, sound) from a GEOB frame with the description "Musicky", or None for another object."""
    encoding = content[0]
    _mime, rest = _split_text(0, content[1:])
    _filename, rest = _split_text(encoding, rest)
    description, data = _split_text(encoding, rest)
    if _text(bytes([encoding]) + description) != "Musicky":
        return None
    try:
        found = json.loads(gzip.decompress(data))
        track_id, sound = found.get("id"), found.get("sound")
    except (OSError, EOFError, ValueError, AttributeError, zlib.error):
        return None
    if not (isinstance(track_id, str) and TRACK_ID.fullmatch(track_id)):
        return None
    return track_id, sound if isinstance(sound, str) else None


def read_tags(path):
    """The tags of one file. A file without a tag, or with a damaged one, gives empty Tags."""
    frames = _frames(path)
    text = {name: _text(content) for name, content in reversed(frames) if name in ("TPE1", "TIT2", "TCON", "TPE4")}
    track_id, sound = next((i for name, content in frames if name == "GEOB" and (i := _hidden(content))), (None, None))
    return Tags(track_id, text.get("TPE1"), text.get("TIT2"), text.get("TCON"), sound, text.get("TPE4"))
