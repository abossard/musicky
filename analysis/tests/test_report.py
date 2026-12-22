"""The report reads the Analysis as QLC+ gets it, and reads a track again only when one of its inputs changed."""

import json

import pytest

from edm_analysis import candidates, confidence, library, rounds
from edm_analysis.fusion import FUSION_VERSION
from edm_analysis.report import LibraryReport

from test_candidates import _doc

A, B, C = "aaaaaaaaaaaaaaa1", "bbbbbbbbbbbbbbb2", "ccccccccccccccc3"
PATHS = {A: "/music/in/a.mp3", B: "/music/in/sub/b.mp3", C: "/music/out/c.mp3"}
ANSWERS = {"r01-p001": {"round": 1, "track": C, "answer": "yes", "claim": {"kind": "drop", "bar": 16, "time": 32.0, "confidence": 40}}}


@pytest.fixture
def out(tmp_path):
    for tid, path in PATHS.items():
        doc = _doc(tid)
        doc["track"]["path"] = path
        (tmp_path / f"{tid}.json").write_text(json.dumps(doc))
    (tmp_path / "rounds").mkdir()
    (tmp_path / "rounds" / "answers.json").write_text(json.dumps(ANSWERS))
    return tmp_path


@pytest.fixture
def docs_of(monkeypatch):
    """The analyses that rounds.report gets from one LibraryReport.get()."""
    def docs_of(report):
        seen = []
        monkeypatch.setattr(rounds, "report", lambda all_rounds, answers, docs: seen.append(docs) or {})
        report.get()
        return seen[0]
    return docs_of


def change_analysis(out):
    path = out / f"{A}.json"
    path.write_text(path.read_text() + " ")


def change_candidate(out):
    (out / "candidates" / "dropdetector").mkdir(parents=True)
    (out / "candidates" / "dropdetector" / f"{A}.json").write_text(json.dumps({"drops": [{"time": 36.0, "confidence": 0.9}]}))


def change_model(out):
    (out / confidence.MODEL_FILE).write_text(json.dumps({"groups": {}}))


@pytest.mark.parametrize("change,again", [(None, set()), (change_analysis, {A}), (change_candidate, {A}), (change_model, {A, B, C})])
def test_a_track_is_read_again_only_when_an_input_changed(out, docs_of, change, again):
    report = LibraryReport(out)
    before = docs_of(report)
    if change:
        change(out)
    after = docs_of(report)
    assert {tid for tid in after if after[tid] is not before[tid]} == again
    fused = candidates.fused(out, json.loads((out / f"{A}.json").read_text()))
    assert [(s["label"], s["start_bar"]) for s in after[A]["sections"]] == [(s["label"], s["start_bar"]) for s in fused["sections"]]
    assert after[A]["analyzer"]["fusion"] == FUSION_VERSION
    assert [s.get("confidence") for s in after[A]["sections"] if s["start_bar"]] == [50 if change is change_model else None]


@pytest.mark.parametrize("include,inside", [(None, {A, B, C}), (["/music/in"], {A, B}), (["/music/out/*"], {C}), (["/music/in/a.mp3"], {A})])
def test_the_coverage_is_over_the_library_but_every_answer_counts(out, docs_of, include, inside):
    if include:
        library.set_scope(out, include)
    assert set(docs_of(LibraryReport(out))) == inside
    assert {k: LibraryReport(out).get()[k] for k in ("answers", "tracks")} == {"answers": 1, "tracks": 1}


def test_a_track_that_cannot_be_fused_is_left_out(out, docs_of):
    (out / "candidates" / "dropdetector").mkdir(parents=True)
    (out / "candidates" / "dropdetector" / f"{A}.json").write_text("{not json")
    assert set(docs_of(LibraryReport(out))) == {B, C}
