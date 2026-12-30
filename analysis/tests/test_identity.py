"""A tag that a program writes changes the file, not the track: the analysis and its id stay."""

import gzip
import json

import pytest

from edm_analysis import audio, identity
from edm_analysis.features import SR, peaks
from edm_analysis.identity import audio_hash, file_sha, identify, sound_sha
from edm_analysis.pipeline import add_audio_hashes, read_index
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


def hidden(track_id=OTHER, description="Musicky", encoding=0, **content):
    text = lambda t: t.encode(("latin-1", "utf-16")[encoding]) + bytes(encoding + 1)
    return "GEOB", bytes([encoding]) + b"application/gzip\0" + text("musicky.json.gz") + text(description) + gzip.compress(json.dumps({"id": track_id, **content}).encode(), mtime=0)


@pytest.mark.parametrize("frames,found", [
    ([hidden()], OTHER),
    ([hidden(encoding=1)], OTHER),
    ([hidden(description="Serato Markers_"), hidden()], OTHER),
    ([("TIT2", b"\3Song"), hidden(track_id="../../etc/passwd")], None),
    ([("GEOB", b"\0application/gzip\0x\0Musicky\0not gzip")], None),
    ([], None),
])
@pytest.mark.parametrize("version,unsync", [(3, False), (3, True), (4, False), (4, True)])
def test_the_id_comes_from_the_hidden_frame(tmp_path, sounds, version, unsync, frames, found):
    song = tmp_path / "song.mp3"
    song.write_bytes(id3(version, [("TPE1", b"\1" + "Björk".encode("utf-16")), *frames], unsync) + sounds["song"])
    tags = read_tags(song)
    assert (tags.id, tags.artist) == (found, "Björk")


@pytest.fixture(scope="module")
def sounds(real):
    """The first seconds of two real tracks, without their tags."""
    return {"song": real[0].sound, "other": real[1].sound}


@pytest.fixture
def analysed(tmp_path, sounds):
    """An analysed song: (its file, the results folder, its sha256)."""
    song, out = tmp_path / "song.mp3", tmp_path / "out"
    song.write_bytes(id3(3, [("TIT2", b"\0Song")]) + sounds["song"])
    sha = file_sha(song)
    analyse(song, out, sha)
    return song, out, sha


def analyse(song, out, sha):
    """The parts of an analysis that name a track."""
    out.mkdir(exist_ok=True)
    wav = song.with_suffix(".wav")
    audio.decode(song, 44100, mono=False, out=wav)
    (out / f"{sha[:16]}.json").write_text(json.dumps({"track": {"sha256": sha}, "peaks": {"values": peaks(audio.decode(wav, SR), SR).tolist()}}))
    (out / "index.json").write_text(json.dumps({sha[:16]: {"path": str(song)}}))


@pytest.mark.parametrize("name,frames,sound,known", [
    ("song.mp3", [("COMM", b"\0eng\0#peak")], "song", True),   # a program wrote a comment
    ("song.mp3", [], "other", False),                             # another song has the same file name
    ("moved.mp3", [("TIT2", b"\0Song")], "song", True),
    ("moved.mp3", ["own"], "song", True),                        # Musicky wrote its frame, then the file moved
    ("moved.mp3", [("COMM", b"\0eng\0#peak")], "song", False),
    ("moved.mp3", ["own"], "other", False),                       # a new edit kept the tags
    ("song.mp3", ["own"], "other", False),                        # a new edit took the place of the file
])
def test_a_known_sound_keeps_its_analysis(analysed, sounds, name, frames, sound, known):
    song, out, sha = analysed
    song.unlink()
    song = song.with_name(name)
    song.write_bytes(id3(3, [hidden(sha[:16]) if f == "own" else f for f in frames]) + sounds[sound])
    add_audio_hashes(out)     # only a file at the path of the index with the same sound gives its hash
    assert read_index(out)[sha[:16]].get("audio") == (sound_sha(song) if known and name == "song.mp3" else None)
    assert (identify(song, out) == sha) == known


def test_a_file_from_another_computer_keeps_the_id_in_its_frame(tmp_path, sounds):
    song, edit, remix, out = tmp_path / "song.mp3", tmp_path / "edit.mp3", tmp_path / "remix.mp3", tmp_path / "out"
    song.write_bytes(id3(4, [hidden()]) + sounds["song"])
    edit.write_bytes(id3(4, [hidden()]) + sounds["other"])
    remix.write_bytes(sounds["song"])
    remix.write_bytes(id3(4, [("TIT2", b"\3Remix"), hidden(sound=audio_hash(remix))]) + sounds["song"])
    sha = identify(song, out)
    assert sha[:16] == OTHER and len(sha) == 64
    assert identify(edit, out)[:16] == identify(remix, out)[:16] == OTHER   # no analysis has a file to compare with yet
    analyse(song, out, sha)
    assert [identify(file, out) for file in (song, edit, remix)] == [sha, file_sha(edit), file_sha(remix)]


@pytest.mark.parametrize("frames,known", [
    ([("TPE1", b"\0Artist"), ("TIT2", b"\0Song"), ("COMM", b"\0eng\0#peak")], True),
    ([("TPE1", b"\0Artist"), ("TIT2", b"\0Song (Clean)")], False),
    ([("TPE1", b"\0Other"), ("TIT2", b"\0Song")], False),
    ([("TPE1", b"\0Artist"), ("TIT2", b"\0Song"), ("TPE4", b"\0Cahill")], False),
    ([("TIT2", b"\0Song")], False),                                 # the artist is only in the name of the file
])
def test_a_copy_with_the_frame_is_the_same_track_only_with_the_same_names(tmp_path, sounds, frames, known):
    song, copy, out = tmp_path / "song.mp3", tmp_path / "copy.mp3", tmp_path / "out"
    song.write_bytes(id3(3, [("TPE1", b"\0Artist"), ("TIT2", b"\0Song")]) + sounds["song"])
    sha = file_sha(song)
    analyse(song, out, sha)
    copy.write_bytes(id3(3, [*frames, hidden(sha[:16])]) + sounds["song"])
    assert identify(copy, out) == (sha if known else file_sha(copy))


@pytest.mark.parametrize("sound,known", [("song", True), ("other", False)])
def test_a_frame_with_its_sound_needs_no_waveform(analysed, sounds, tmp_path, sound, known):
    """The analysis of a file can have the waveform of an older decoder. The sound in the frame is exact."""
    song, out, sha = analysed
    doc = out / f"{sha[:16]}.json"
    doc.write_text(json.dumps({"track": {"sha256": sha}, "peaks": {"values": [0]}}))
    (tmp_path / "bare.mp3").write_bytes(sounds["song"])
    frame = hidden(sha[:16], sound=audio_hash(tmp_path / "bare.mp3"))
    song.write_bytes(id3(4, [frame]) + sounds[sound])
    assert (identify(song, out) == sha) == known
    assert (identify(song, tmp_path / "another computer")[:16] == sha[:16]) == known


def test_the_sound_does_not_change_with_the_tags(tmp_path, sounds):
    plain = lambda name, data: (tmp_path / name).write_bytes(data) and audio_hash(tmp_path / name)
    bare = plain("bare.mp3", sounds["song"])
    assert plain("tagged.mp3", id3(4, [("TIT2", b"\3Song")]) + sounds["song"] + b"TAG" + bytes(125)) == bare
    assert plain("other.mp3", sounds["other"]) != bare


def test_an_unchanged_file_is_not_read_again(analysed, monkeypatch):
    song, out, sha = analysed
    assert identify(song, out) == sha
    monkeypatch.setattr(identity, "file_sha", lambda path: pytest.fail("the file did not change"))
    assert identify(song, out) == sha
