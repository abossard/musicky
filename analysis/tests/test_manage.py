import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

import pytest

from edm_analysis import library, manage
from edm_analysis.manage import LOCK_FILE, Jobs
from edm_analysis.review import ReviewServer, make_handler

# Stands in for `python -m edm_analysis.cli`: says its arguments, then acts by the command it got.
STUB = """
import json, signal, sys, time
delay, args = float(sys.argv[1]), sys.argv[2:]
print("args " + json.dumps(args), flush=True)
if args[0] == "analyze":
    say = lambda **m: print(json.dumps(m), flush=True)
    say(event="start", total=2, out="x")
    for i, name in enumerate(["a.mp3", "b.mp3"]):
        say(event="track_start", index=i, total=2, path="/music/" + name)
        say(event="stage", index=i, total=2, path="/music/" + name, stage="beats")
        time.sleep(delay)
        say(event="track_done", index=i, total=2, path="/music/" + name, id="x", reused=i == 0, seconds=1.0, bpm=128.0, summary="intro drop")
    say(event="finished", total=2, done=2, failed=0, out="x")
elif args[0] == "export":
    print("export broke", flush=True)
    sys.exit(3)
elif args[0] == "confidence":
    time.sleep(60)
elif args[0] == "review":
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    time.sleep(60)
"""


def stub(delay=0.0):
    return lambda args: [sys.executable, "-c", STUB, str(delay), *args]


def wait_done(jobs, wait=10.0):
    end = time.time() + wait
    while jobs.status()["state"] == "running" and time.time() < end:
        time.sleep(0.05)
    return jobs.status()


def wait_for_log(jobs, wait=5.0):
    end = time.time() + wait
    while not jobs.status()["log"] and time.time() < end:
        time.sleep(0.05)


def said_args(status):
    return json.loads(next(line for line in status["log"] if line.startswith("args "))[5:])


@pytest.fixture
def music(tmp_path):
    for name in ("house", "techno", "techno/old"):
        (tmp_path / "music" / name).mkdir(parents=True)
    (tmp_path / "music" / "track.mp3").write_bytes(b"x")
    out = tmp_path / "out"
    out.mkdir()
    return tmp_path / "music", out


@pytest.mark.parametrize("job,force,expected", [
    ("rebuild", False, ["rebuild", "--out", "{out}"]),
    ("confidence", False, ["confidence", "--out", "{out}"]),
    ("round_new", True, ["round", "new", "--out", "{out}", "--force"]),
    ("allin1", False, ["candidates", "allin1", "--library", "--out", "{out}"]),
    ("dropdetector", True, ["candidates", "dropdetector", "--library", "--out", "{out}"]),
    ("setup", False, ["setup"]),
])
def test_a_job_runs_its_fixed_arguments_with_the_sites_output_folder(music, job, force, expected):
    _, out = music
    jobs = Jobs(out, stub(), grace=0.2)
    status, _ = jobs.start(job, force)
    assert status == 200
    if job == "confidence":
        wait_for_log(jobs)
        jobs.stop()
    done = wait_done(jobs)
    assert said_args(done) == [a.format(out=out) for a in expected]
    assert done["job"] == job and done["started"] and done["ended"]


@pytest.mark.parametrize("job", ["edmformer", "candidates", "analyze; rm -rf /", "", "library"])
def test_only_jobs_on_the_list_start(music, job):
    _, out = music
    jobs = Jobs(out, stub())
    status, payload = jobs.start(job)
    assert status == 400 and "unknown job" in payload["error"]
    assert jobs.status()["state"] == "idle" and not (out / LOCK_FILE).exists()


@pytest.mark.parametrize("job,state,code", [("rebuild", "succeeded", 0), ("export", "failed", 3)])
def test_status_and_output_are_recorded(music, job, state, code):
    _, out = music
    jobs = Jobs(out, stub())
    jobs.start(job)
    done = wait_done(jobs)
    assert (done["state"], done["exit_code"]) == (state, code)
    assert done["log"][0].startswith("args ") and (job != "export" or done["log"][-1] == "export broke")


def test_only_the_last_lines_of_output_are_kept(music):
    _, out = music
    jobs = Jobs(out, lambda args: [sys.executable, "-c", "for i in range(500): print(i)"])
    jobs.start("rebuild")
    log = wait_done(jobs)["log"]
    assert len(log) == manage.LOG_LINES and log[-1] == "499"


def test_a_second_job_waits_for_the_first(music):
    _, out = music
    jobs = Jobs(out, stub(), grace=0.2)
    assert jobs.start("confidence")[0] == 200
    status, payload = jobs.start("rebuild")
    assert status == 409 and payload["running"] == "confidence"
    jobs.stop()
    wait_done(jobs)
    assert jobs.start("rebuild")[0] == 200
    assert wait_done(jobs)["state"] == "succeeded"


@pytest.mark.parametrize("job", ["confidence", "prerender"])   # prerender's stub ignores SIGINT and SIGTERM
def test_stop_ends_the_job_and_removes_the_lock(music, job):
    _, out = music
    jobs = Jobs(out, stub(), grace=0.3)
    jobs.start(job)
    assert json.loads((out / LOCK_FILE).read_text()) == {"pid": jobs.proc.pid, "job": job}
    wait_for_log(jobs)
    assert jobs.stop()[0] == 200
    done = wait_done(jobs)
    assert done["state"] == "stopped" and not (out / LOCK_FILE).exists()
    assert jobs.stop()[0] == 409


def test_a_live_lock_of_another_process_refuses_and_a_stale_one_is_ignored(music):
    _, out = music
    (out / LOCK_FILE).write_text(json.dumps({"pid": os.getpid(), "job": "analyze"}))
    status, payload = Jobs(out, stub()).start("rebuild")
    assert status == 409 and "analyze is running in another process" in payload["error"]
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    (out / LOCK_FILE).write_text(json.dumps({"pid": gone.pid, "job": "analyze"}))
    jobs = Jobs(out, stub())
    assert jobs.start("rebuild")[0] == 200
    assert wait_done(jobs)["state"] == "succeeded" and not (out / LOCK_FILE).exists()


def test_analyze_runs_over_the_library_folders_and_reports_progress(music):
    root, out = music
    library.set_scope(out, [str(root / "house"), str(root / "tech*")])
    jobs = Jobs(out, stub())
    assert jobs.start("analyze")[0] == 200
    done = wait_done(jobs)
    assert said_args(done) == ["analyze", "--jsonl", "--out", str(out), "--", str(root / "house"), str(root / "techno")]
    assert done["progress"] == {"done": 2, "total": 2, "current": None, "stage": None}
    assert done["log"][1:] == ["2 tracks", "[1/2] unchanged  a.mp3", "[2/2] 128.00 BPM  b.mp3", "finished: 2 analysed, 0 failed"]


def test_analyze_needs_library_folders(music):
    _, out = music
    status, payload = Jobs(out, stub()).start("analyze")
    assert status == 400 and "Library folders" in payload["error"]


@pytest.mark.parametrize("answered,force,status", [(False, False, 409), (False, True, 200), (True, False, 200)])
def test_a_new_round_needs_force_while_questions_are_open(music, monkeypatch, answered, force, status):
    _, out = music
    (out / "rounds").mkdir()
    (out / "rounds" / "round-01.json").write_text(json.dumps({"round": 1, "probes": [{"id": "r01-p001"}, {"id": "r01-p002"}]}))
    if answered:
        monkeypatch.setattr(manage.rounds, "load_answers", lambda out_dir: {"r01-p001": {"answer": "yes"}, "r01-p002": {"answer": "no"}})
    jobs = Jobs(out, stub())
    result, payload = jobs.start("round_new", force)
    wait_done(jobs)
    assert result == status
    if status == 409:
        assert payload == {"error": "round 1 still has 2 unanswered questions", "needs_force": True}


@pytest.fixture
def site(music):
    root, out = music
    (out / "index.json").write_text(json.dumps({"a" * 16: {"title": "a", "path": str(root / "house" / "a.mp3")},
                                                "b" * 16: {"title": "b", "path": str(root / "techno" / "b.mp3")}}))
    jobs = Jobs(out, stub(0.3), grace=0.2)
    httpd = ReviewServer(("127.0.0.1", 0), make_handler(out, out / "ratings.json", jobs=jobs))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}", root, out, jobs
    httpd.shutdown()


def post(base, path, body):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read()) if e.headers.get_content_type() == "application/json" else None


def get_manage(base):
    with urllib.request.urlopen(base + "/api/manage") as r:
        return json.load(r)


def test_the_manage_state_has_the_output_folder_the_scope_and_the_job(site):
    base, root, out, _ = site
    library.set_scope(out, [str(root / "house")])
    state = get_manage(base)
    assert state["out_dir"] == str(out)
    assert state["library"] == {"include": [str(root / "house")], "analysed": 2, "inside": 1}
    assert state["job"]["state"] == "idle"


@pytest.mark.parametrize("include", [["{root}/house"], ["{root}/house", "{root}/tech*"], ["{root}/*/old/"], [" {root}/house "]])
def test_valid_library_folders_are_saved(site, include):
    base, root, out, _ = site
    status, payload = post(base, "/api/manage/library", {"include": [p.format(root=root) for p in include]})
    assert status == 200
    assert json.loads((out / library.SCOPE_FILE).read_text())["include"] == [p.format(root=root).strip() for p in include]
    assert payload["include"] == [p.format(root=root).strip() for p in include]


@pytest.mark.parametrize("include,error", [
    (["music/house"], "not an absolute path"),
    (["{root}/nowhere"], "no existing folder matches"),
    (["{root}/track.mp3"], "no existing folder matches"),
    (["{root}/house", "{root}/zz*"], "no existing folder matches"),
    (["", "{root}/house"], "empty"),
    ([], "list of 1 to"),
    ("{root}/house", "list of 1 to"),
    ([42], "empty"),
])
def test_invalid_library_folders_are_refused_and_change_nothing(site, include, error):
    base, root, out, _ = site
    library.set_scope(out, [str(root / "house")])
    body = [p.format(root=root) if isinstance(p, str) else p for p in include] if isinstance(include, list) else include.format(root=root)
    status, payload = post(base, "/api/manage/library", {"include": body})
    assert status == 400 and error in payload["error"]
    assert json.loads((out / library.SCOPE_FILE).read_text())["include"] == [str(root / "house")]


def test_clearing_the_library_puts_every_track_back(site):
    base, root, out, _ = site
    library.set_scope(out, [str(root / "house")])
    status, payload = post(base, "/api/manage/library", {"clear": True})
    assert status == 200 and payload == {"include": [], "analysed": 2, "inside": 2}
    assert not (out / library.SCOPE_FILE).exists()


@pytest.mark.parametrize("path,body,status", [
    ("/api/manage/jobs", {"job": "edmformer"}, 400),
    ("/api/manage/jobs", {"job": "rebuild", "argv": ["rm"]}, 400),
    ("/api/manage/jobs", {"job": "rebuild", "force": "yes"}, 400),
    ("/api/manage/jobs", ["rebuild"], 400),
    ("/api/manage/library", {"include": ["/"], "clear": True}, 400),
    ("/api/manage/stop", {}, 409),
    ("/api/manage/shell", {}, 404),
])
def test_bad_manage_requests_are_refused(site, path, body, status):
    base, _, out, jobs = site
    assert post(base, path, body)[0] == status
    assert jobs.status()["state"] == "idle" and not (out / LOCK_FILE).exists()


def test_a_job_is_started_followed_and_stopped_over_http(site):
    base, root, out, jobs = site
    library.set_scope(out, [str(root / "house")])
    assert post(base, "/api/manage/jobs", {"job": "analyze"})[0] == 200
    status, payload = post(base, "/api/manage/jobs", {"job": "rebuild"})
    assert status == 409 and payload["running"] == "analyze"
    assert get_manage(base)["job"]["state"] == "running"
    assert post(base, "/api/manage/stop", {})[0] == 200
    wait_done(jobs)
    assert get_manage(base)["job"]["state"] == "stopped"
