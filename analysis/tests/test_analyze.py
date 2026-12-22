import json

import pytest

from edm_analysis.analyze import filename_tags


@pytest.mark.parametrize("name,expected", [
    ("Biscits - Freak  (Extended Mix) 2024 [128 B Minor].mp3", (128.0, "B Minor")),
    ("Andy C - Ghost (Extended Mix) 2022 [89 A Minor].mp3", (89.0, "A Minor")),
    ("Riverside vs Lick It (VIP Edit) 2022 [128 1A].mp3", (128.0, "1A")),
    ("Better Off Alone (Bootleg) 2015 [128 12B].mp3", (128.0, "12B")),
    ("Track [174.5 F# Major].mp3", (174.5, "F# Major")),
    ("No tags here.mp3", (None, None)),
])
def test_filename_tags(name, expected):
    assert filename_tags(name) == expected


def test_renamed_track_reuses_features_and_updates_library_paths(tmp_path, monkeypatch):
    from edm_analysis.analyze import DESCRIPTORS_VERSION, FEATURES_VERSION, STRUCTURE_VERSION
    from edm_analysis.cli import main
    from edm_analysis.final import write_final
    from edm_analysis.identity import file_sha
    from test_candidates import _doc

    monkeypatch.chdir(tmp_path)
    song = tmp_path / "New name [120 1A].mp3"
    song.write_bytes(b"unchanged track contents")
    sha = file_sha(song)
    out = tmp_path / "library"
    out.mkdir()
    doc = _doc(sha[:16])
    doc["track"]["sha256"] = sha
    doc["analyzer"].update(features=FEATURES_VERSION, descriptors=DESCRIPTORS_VERSION, structure=STRUCTURE_VERSION)
    raw = out / f"{sha[:16]}.json"
    raw.write_text(json.dumps(doc))
    final = write_final(out, doc)

    assert main(["analyze", song.name, "--out", str(out)]) == 0
    assert json.loads(raw.read_text())["bars"] == doc["bars"]
    for track in (json.loads(raw.read_text())["track"], json.loads(final.read_text())["track"],
                  json.loads((out / "index.json").read_text())[sha[:16]]):
        assert (track["path"], track["title"]) == (str(song.resolve()), song.stem)
    track = json.loads(raw.read_text())["track"]
    assert (track["filename_bpm"], track["filename_key"]) == (120.0, "1A")


def test_older_descriptors_are_added_from_the_mix_alone(tmp_path, monkeypatch):
    """Current features with older descriptors: only the mix is decoded again, beats and stems are kept."""
    import numpy as np

    from edm_analysis import analyze, audio, identity
    from test_candidates import _doc

    song = tmp_path / "song.mp3"
    song.write_bytes(b"track")
    sha = identity.file_sha(song)
    doc = _doc(sha[:16], n=8)
    doc["track"].update(sha256=sha, path=str(song.resolve()))
    doc["analyzer"].update(features=analyze.FEATURES_VERSION, structure=analyze.STRUCTURE_VERSION)
    (tmp_path / f"{sha[:16]}.json").write_text(json.dumps(doc))
    monkeypatch.setattr(audio, "decode", lambda path, sr, **kw: np.random.default_rng(0).normal(0, 0.1, 16 * sr).astype(np.float32))
    monkeypatch.setattr(audio, "track_beats", lambda *a: pytest.fail("beats must be reused"))

    out, reused = analyze.analyze_track(song, tmp_path)

    assert reused == "features"
    assert out["analyzer"]["descriptors"] == analyze.DESCRIPTORS_VERSION
    assert out["bars"]["levels"] == doc["bars"]["levels"]
    for key in ("onset_rate", "noise"):
        assert len(out["bars"]["descriptors"][key]) == 8


def test_a_new_track_gets_bars_to_its_end_and_its_curves(tmp_path, monkeypatch):
    """The tracker hears no beat in the second half of a track of 60 seconds. VirtualDJ has no stems of it."""
    import numpy as np

    from edm_analysis import analyze, audio, waves

    song = tmp_path / "song.mp3"
    song.write_bytes(b"track")
    beats = 0.2 + np.arange(60) * 0.5
    sound = lambda sr, seconds=60: np.random.default_rng(0).normal(0, 0.1, seconds * sr).astype(np.float32)
    monkeypatch.setattr(audio, "decode", lambda path, sr, **kw: sound(sr))
    monkeypatch.setattr(audio, "track_beats", lambda wav: (beats, beats[::4]))
    monkeypatch.setattr(audio, "separate_demucs", lambda path, sr: audio.Stems({name: sound(sr) for name in audio.STEMS}, sound(sr), "htdemucs"))

    doc, reused = analyze.analyze_track(song, tmp_path)

    assert (reused, doc["analyzer"]["stems"]) == (None, "htdemucs")
    assert len(doc["bars"]["levels"]["loud"]) == 29 and doc["sections"][-1]["end_bar"] == 29
    assert waves.has_wave(tmp_path, doc["track"]["sha256"][:16])
