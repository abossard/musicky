"""Which analyses are old, and the job that makes them new."""

import copy
import gzip
import json
import shutil

import numpy as np
import pytest

from edm_analysis import audio, candidates, job
from edm_analysis.job import SPEED_FILE
from edm_analysis.repair import MISSING_BARS, OLD_FILE, WRONG_TEMPO, find_old, has_errors
from edm_analysis.said import said

from conftest import REAL


def _tempo(by):
    def change(doc):
        doc["grid"]["bpm"] += by
    return change


def _less_bars(seconds):
    def change(doc):
        starts = doc["bars"]["start"]
        while starts[-1] > doc["bars"]["start"][0] and doc["sound"] - starts[-1] - 4 * doc["grid"]["period"] < seconds:
            starts.pop()
    return change


def _no_level(doc):
    doc["bars"]["levels"]["kick"][3] = float("nan")


def _silence_at_the_end(doc):
    doc["peaks"]["values"] += [0] * 30 * doc["peaks"]["rate"]
    doc["track"]["duration"] += 30


@pytest.mark.parametrize("change,old", [
    (lambda doc: None, False),
    (_tempo(WRONG_TEMPO / 2), False),
    (_tempo(-1.5 * WRONG_TEMPO), True),
    (_silence_at_the_end, False),
    (_less_bars(MISSING_BARS + 1), True),
    (_no_level, True),
], ids=["a good analysis", "the tempo is nearly the same", "the tempo does not fit the beats", "silence at the end", "bars are missing", "a level is missing"])
def test_an_analysis_with_errors_is_old(real, change, old):
    doc = copy.deepcopy(next(t.doc for t in real if not has_errors(t.doc)))
    wave = np.asarray(doc["peaks"]["values"])
    doc["sound"] = np.flatnonzero(wave > 0.01 * wave.max())[-1] / doc["peaks"]["rate"]
    change(doc)
    assert has_errors(doc) == old


def test_the_job_makes_old_tracks_new_and_keeps_all_that_was_there(tmp_path, with_stems, monkeypatch, capsys):
    """Three real tracks have an old analysis. The person takes the last one out, and the file of the second one is damaged."""
    out, tracks = tmp_path / "out", with_stems[:3]
    shutil.copytree(REAL / "analysis" / "rounds", out / "rounds")
    docs = [copy.deepcopy(track.doc) for track in tracks]
    index = {}
    for track, doc in zip(tracks, docs):
        doc["grid"]["bpm"] += 0.3
        (out / f"{track.id}.json").write_text(json.dumps(doc))
        index[track.id] = {"path": str(track.copy_to(tmp_path)), "title": doc["track"]["title"]}
    (out / "index.json").write_text(json.dumps(index))
    (tmp_path / tracks[1].path.name).write_bytes(b"no music")
    monkeypatch.setattr(audio, "track_beats", lambda wav: [np.asarray(tracks[0].doc["raw"][name]) for name in ("beats", "downbeats")])   # the test does not wait for the model
    monkeypatch.setattr(candidates, "installed", lambda name: False)
    kept = [out / "rounds" / "answers.json", out / f"{tracks[1].id}.json", out / f"{tracks[2].id}.json"]
    before = [path.read_bytes() for path in kept]

    find_old(out)
    assert json.loads((out / OLD_FILE).read_text()) == [track.id for track in tracks]
    assert job.repair(out, [tracks[1].id, tracks[0].id]) == said("analysis_sentences", first=said("analysis_tracks_ready", count=1), rest=said("analysis_files_failed", count=1))

    assert json.loads((out / OLD_FILE).read_text()) == [tracks[1].id, tracks[2].id]
    assert not has_errors(json.loads((out / f"{tracks[0].id}.json").read_text()))
    [archived] = (out / "archive" / "analysis" / tracks[0].id).iterdir()
    assert json.loads(gzip.decompress(archived.read_bytes())) == docs[0]
    assert [path.read_bytes() for path in kept] == before
    assert set(json.loads((out / "map.json").read_text())["tracks"]) == set(index)
    assert json.loads((out / SPEED_FILE).read_text())["seconds"] > 0
    assert f'"analysis_log_file_failed", "values": {{"name": "{tracks[1].path.name}"' in capsys.readouterr().out
