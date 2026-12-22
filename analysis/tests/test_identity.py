"""A tag that a program writes changes the file, not the track: the analysis and its id stay."""

import gzip
import json
import subprocess

import pytest

from edm_analysis import audio, identity
from edm_analysis.features import SR, peaks
from edm_analysis.identity import file_sha, identify
from edm_analysis.tags import read_tags

OTHER = "0123456789abcdef"


def id3(version, frames, unsync=False):
    """A tag with padding. frames: [(id, content)]."""
    safe = lambda n: bytes(n >> shift & 0x7F for shift in (21, 14, 7, 0))
    escape = lambda data: data.replace(b"\xff", b"\xff\x00") if unsync else data
    size = safe if version == 4 else lambda n: n.to_bytes(4)
    body = b"".join(name.encode() + size(len(data)) + b"\0\0" + data for name, content in frames for data in [escape(content) if version == 4 else content]) + bytes(50)
    body = escape(body) if version == 3 else body
    return b"ID3" + bytes([version, 0, 0x80 if unsync else 0]) + safe(len(body)) + body


def hidden(track_id=OTHER, description="Musicky", encoding=0):
    text = lambda t: t.encode(("latin-1", "utf-16")[encoding]) + bytes(encoding + 1)
    return "GEOB", bytes([encoding]) + b"application/gzip\0" + text("musicky.json.gz") + text(description) + gzip.compress(json.dumps({"id": track_id}).encode(), mtime=0)


@pytest.mark.parametrize("frames,found", [
    ([hidden()], OTHER),
    ([hidden(encoding=1)], OTHER),
    ([hidden(description="Serato Markers_"), hidden()], OTHER),
    ([("TIT2", b"\3Song"), hidden(track_id="../../etc/passwd")], None),
    ([("GEOB", b"\0application/gzip\0x\0Musicky\0not gzip")], None),
    ([], None),
])
@pytest.mark.parametrize("version,unsync", [(3, False), (3, True), (4, False), (4, True)])
def test_the_id_comes_from_the_hidden_frame(tmp_path, version, unsync, frames, found):
    song = tmp_path / "song.mp3"
    song.write_bytes(id3(version, [("TPE1", b"\1" + "Björk".encode("utf-16")), *frames], unsync) + b"\xff\xfbaudio")
    tags = read_tags(song)
    assert (tags.id, tags.artist) == (found, "Björk")


@pytest.fixture(scope="module")
def tones(tmp_path_factory):
    """Two songs of the same length: {frequency: MP3 bytes without a tag}."""
    folder, out = tmp_path_factory.mktemp("tones"), {}
    for hz, beat in ((220, 1), (330, 2)):
        path = folder / f"{hz}.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"sine=frequency={hz}:beep_factor={beat}:duration=5", "-id3v2_version", "0", "-write_xing", "0", str(path)], check=True)
        out[hz] = path.read_bytes()
    return out


@pytest.fixture
def analysed(tmp_path, tones):
    """An analysed song: (its file, the results folder, its sha256)."""
    song, out = tmp_path / "song.mp3", tmp_path / "out"
    song.write_bytes(id3(3, [("TIT2", b"\0Song")]) + tones[220])
    out.mkdir()
    sha, wav = file_sha(song), tmp_path / "song.wav"
    audio.decode(song, 44100, mono=False, out=wav)
    (out / f"{sha[:16]}.json").write_text(json.dumps({"track": {"sha256": sha}, "peaks": {"values": peaks(audio.decode(wav, SR), SR).tolist()}}))
    (out / "index.json").write_text(json.dumps({sha[:16]: {"path": str(song)}}))
    return song, out, sha


@pytest.mark.parametrize("name,frames,hz,known", [
    ("song.mp3", [("COMM", b"\0eng\0#peak")], 220, True),   # a program wrote a comment
    ("song.mp3", [], 330, False),                             # another song has the same file name
    ("moved.mp3", [("TIT2", b"\0Song")], 220, True),
    ("moved.mp3", ["own"], 220, True),                        # Musicky wrote its frame, then the file moved
    ("moved.mp3", [("COMM", b"\0eng\0#peak")], 220, False),
])
def test_a_known_sound_keeps_its_analysis(analysed, tones, name, frames, hz, known):
    song, out, sha = analysed
    song.unlink()
    song = song.with_name(name)
    song.write_bytes(id3(3, [hidden(sha[:16]) if f == "own" else f for f in frames]) + tones[hz])
    assert (identify(song, out) == sha) == known


def test_a_file_from_another_computer_keeps_the_id_in_its_frame(tmp_path, tones):
    song = tmp_path / "song.mp3"
    song.write_bytes(id3(4, [hidden()]) + tones[220])
    sha = identify(song, tmp_path / "out")
    assert sha[:16] == OTHER and len(sha) == 64


def test_an_unchanged_file_is_not_read_again(analysed, monkeypatch):
    song, out, sha = analysed
    assert identify(song, out) == sha
    monkeypatch.setattr(identity, "file_sha", lambda path: pytest.fail("the file did not change"))
    assert identify(song, out) == sha
