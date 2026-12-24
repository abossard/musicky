"""The service as the server of Musicky uses it: a process of its own, over HTTP."""

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request

import pytest

from edm_analysis import rounds
from edm_analysis.jobs import LOCK_FILE
from edm_analysis.said import said

from test_candidates import _doc

TID = "cdcdcdcdcdcdcdcd"
ROUND = {"round": 1, "created": "2026-11-05T10:00:00", "theories": [{"id": "t1", "text": "Drops are late"}], "probes": [
    {"id": "r01-p001", "track": TID, "title": "song", "theory": "t1", "bucket": "unsure", "question": "yesno", "prompt": "Does the drop start at the marker?",
     "claim": {"kind": "drop", "bar": 16, "time": 32.0, "confidence": 41}, "plays": [{"id": "main", "start": 24.0, "end": 40.0, "mark": 32.0}], "before": 20},
    {"id": "r01-p002", "track": TID, "title": "song", "theory": "t1", "bucket": "unsure", "question": "ab", "prompt": "Which one has the accent on bar 1?",
     "claim": {"kind": "grid", "bar": 0, "time": 6.0, "confidence": 41},
     "plays": [{"id": "a", "start": 4.0, "end": 10.0, "mark": 6.0, "click_shift": 0}, {"id": "b", "start": 4.0, "end": 10.0, "mark": 6.0, "click_shift": 1}]}]}


@pytest.fixture(scope="module")
def service(tmp_path_factory):
    out = tmp_path_factory.mktemp("out")
    doc = _doc(TID)
    (out / f"{TID}.json").write_text(json.dumps(doc))
    (out / "index.json").write_text(json.dumps({TID: {"path": doc["track"]["path"], "title": "song"}}))
    rounds.save_round(out, ROUND)
    process = subprocess.Popen([sys.executable, "-m", "edm_analysis.cli", "serve", "--out", str(out)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    base = f"http://127.0.0.1:{json.loads(process.stdout.readline())['port']}"

    def ask(path, body=None, **headers):
        request = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
        try:
            with urllib.request.urlopen(request) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)
    yield ask, out
    process.stdin.close()
    assert process.wait(20) == 0   # it stops when Musicky is gone


def test_a_question_is_asked_answered_and_counted(service):
    ask, out = service
    status, page = ask("/round")
    first, second = page["probes"]
    assert (status, page["round"], first["answer"]) == (200, 1, None)
    assert {k: first[k] for k in ("kind", "bar", "confidence", "before", "tap")} == {"kind": "drop", "bar": 16, "confidence": 41, "before": 20, "tap": True}
    assert [play["click_shift"] for play in second["plays"]] == [0, 1]
    assert ask("/report")[1]["answers"] == 0

    assert ask("/answers/r01-p001", {"answer": "bar:18"}) == (200, None)
    assert ask("/round")[1]["probes"][0]["answer"] == "bar:18"
    report = ask("/report")[1]
    assert (report["answers"], report["tracks"], report["rounds"][0]["answered"]) == (1, 1, 1)


@pytest.mark.parametrize("path,body,headers,status", [
    ("/answers/r01-p001", {"answer": "maybe"}, {}, 400),
    ("/answers/r01-p001", {"answer": "bar:20"}, {}, 400),
    ("/answers/r09-p001", {"answer": "yes"}, {}, 404),
    ("/answers/r01-p001", {}, {}, 400),
    ("/answers/r01-p001", {"answer": "yes"}, {"Content-Type": "text/plain"}, 415),
    ("/round", None, {"Host": "example.com"}, 403),
    ("/job", {"job": "analyze", "folders": ["/no/such/folder"]}, {}, 400),
    ("/job", {"job": "rm"}, {}, 409),
    ("/wave", {"id": "0000000000000000"}, {}, 404),
    ("/wave", {"id": TID}, {}, 500),   # its file is not there now
    ("/nothing", None, {}, 404),
])
def test_a_wrong_request_changes_nothing_and_says_why(service, path, body, headers, status):
    ask, out = service
    before = ask("/round")
    code, error = ask(path, body, **headers)
    assert code == status and error["message"]["say"]
    assert ask("/round") == before and ask("/job")[1]["job"] is None


@pytest.mark.parametrize("job,folder,failed,message", [
    ("analyze", True, True, said("analysis_no_mp3s")),
    ("round", False, True, said("analysis_round_open", round=1, count=1)),
    ("map", False, False, said("analysis_map_ready", count=1)),
])
def test_a_job_runs_to_its_end(service, tmp_path, job, folder, failed, message):
    ask, out = service
    assert ask("/job", {"job": job, "folders": [str(tmp_path)] if folder else []})[1]["running"]
    end = time.time() + 60
    while ask("/job")[1]["running"] and time.time() < end:
        time.sleep(0.05)
    status = ask("/job")[1]
    assert (status["job"], status["failed"], status["message"]) == (job, failed, message)
    assert not (out / LOCK_FILE).exists()
