import json
import shutil

import numpy as np
import pytest

from edm_analysis import analyze, audio, waves
from edm_analysis.analyze import filename_tags
from edm_analysis.cli import main
from edm_analysis.identity import sound_sha
from edm_analysis.pipeline import collect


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


@pytest.mark.parametrize("inside,expected", [(True, ["a.mp3", "b.MP3", "out/c.mp3"]), (False, ["a.mp3", "b.MP3"])])
def test_the_files_of_a_folder_with_and_without_the_folders_inside_it(tmp_path, inside, expected):
    (tmp_path / "out").mkdir()
    for name in ("a.mp3", "b.MP3", "._a.mp3", "cover.jpg", "out/c.mp3"):
        (tmp_path / name).touch()
    assert [str(f.relative_to(tmp_path)) for f in collect([tmp_path], inside)] == expected


def _analysed_copy(track, folder, name, first=None):
    """A copy of a real track under a new name, and a results folder with only its analysis: (file, results folder). `first` is the file that was analysed; without it, that file is gone."""
    song, out = folder / name, folder / "library"
    shutil.copy2(track.path, song)
    (out / "final").mkdir(parents=True)
    doc = {**track.doc, "track": {**track.doc["track"], "path": str(first or folder / "gone.mp3")}}
    (out / f"{track.id}.json").write_text(json.dumps(doc))
    return song, out


def test_a_renamed_track_keeps_its_analysis_and_gets_its_new_name(tmp_path, real, monkeypatch):
    track = next(t for t in real if t.doc["analyzer"].get("descriptors"))
    song, out = _analysed_copy(track, tmp_path, "New name [120 1A].mp3")
    monkeypatch.setattr(audio, "track_beats", lambda *a: pytest.fail("beats must be reused"))

    assert main(["analyze", str(song), "--out", str(out)]) == 0

    raw, final, index = (json.loads(path.read_text()) for path in (out / f"{track.id}.json", out / "final" / f"{track.id}.json", out / "index.json"))
    assert raw["bars"] == track.doc["bars"]
    for place in (raw["track"], final["track"], index[track.id]):
        assert (place["path"], place["title"]) == (str(song.resolve()), song.stem)
    assert (raw["track"]["filename_bpm"], raw["track"]["filename_key"]) == (120.0, "1A")
    assert index[track.id]["audio"] == sound_sha(song)


def test_a_second_copy_does_not_take_the_place_of_a_file_that_is_still_there(tmp_path, real):
    track = next(t for t in real if t.doc["analyzer"].get("descriptors"))
    song, out = _analysed_copy(track, tmp_path, "Copy.mp3", first=track.path)

    assert main(["analyze", str(song), "--out", str(out)]) == 0

    assert json.loads((out / "index.json").read_text())[track.id]["path"] == str(track.path)


def test_an_older_analysis_gets_its_missing_values_from_the_mix_alone(tmp_path, real, monkeypatch):
    track = next(t for t in real if not t.doc["analyzer"].get("descriptors"))
    song, out = _analysed_copy(track, tmp_path, track.path.name)
    monkeypatch.setattr(audio, "track_beats", lambda *a: pytest.fail("beats must be reused"))
    monkeypatch.setattr(audio, "load_stems", lambda *a: pytest.fail("stems must be reused"))

    doc, reused = analyze.analyze_track(song, out)

    assert (reused, doc["analyzer"]["descriptors"]) == ("features", analyze.DESCRIPTORS_VERSION)
    assert doc["bars"]["levels"] == track.doc["bars"]["levels"]
    for key in ("onset_rate", "noise"):
        assert len(doc["bars"]["descriptors"][key]) == len(track.doc["bars"]["start"])


def test_a_new_track_gets_bars_to_its_end_and_its_curves(tmp_path, with_stems, monkeypatch):
    """The beat model hears no beat in the second half. The beats are the real ones of the first half, so the test does not wait for the model."""
    track = with_stems[0]
    song = track.copy_to(tmp_path)
    half = track.doc["track"]["duration"] / 2
    heard = lambda name: np.asarray([t for t in track.doc["raw"][name] if t < half])
    monkeypatch.setattr(audio, "track_beats", lambda wav: (heard("beats"), heard("downbeats")))

    doc, reused = analyze.analyze_track(song, tmp_path / "out")

    assert (reused, doc["analyzer"]["stems"]) == (None, "vdjstems")
    bar = 4 * doc["grid"]["period"]
    bars = len(doc["bars"]["levels"]["loud"])
    assert doc["track"]["duration"] - 12 < doc["bars"]["start"][-1] + bar <= doc["track"]["duration"] + 0.1
    assert doc["sections"][-1]["end_bar"] == bars
    assert waves.has_wave(tmp_path / "out", track.id)
