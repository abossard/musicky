"""One job at a time, in its own process: what the person sees of it, how it ends, and how a lock never blocks for ever."""

import json
import signal
import subprocess
import sys
import time

import pytest

from edm_analysis.jobs import LOCK_FILE, LOG_LINES, TRACE_LINES, JobRefused, Jobs
from edm_analysis.said import said

STUB = """
import json, signal, sys, time
say = lambda **said: print(json.dumps(said), flush=True)
name = sys.argv[1]
if name == "allin1":
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
say(message="Track 1 of 2: A - B", progress=0.5, log="first")
print("Warning: noise of a library", flush=True)
if name in ("tune", "allin1"):
    time.sleep(60)
if name == "round":
    say(message="Round 3 still has 2 open questions.")
    sys.exit(1)
if name == "dropdetector":
    for i in range(500): say(log=str(i))
say(message="2 new tracks are ready.", progress=1.0)
"""


def stub(name, out_dir, folders):
    return [sys.executable, "-c", STUB, name]


@pytest.fixture
def jobs(tmp_path):
    jobs = Jobs(tmp_path / "out", stub, grace=0.3)
    yield jobs
    jobs.close(grace=0.1)


def wait(jobs, until=lambda status: not status["running"]):
    end = time.time() + 20
    while not until(jobs.status()) and time.time() < end:
        time.sleep(0.02)
    return jobs.status()


@pytest.mark.parametrize("name,message,failed,log", [
    ("map", "2 new tracks are ready.", False, ["first"]),
    ("round", "Round 3 still has 2 open questions.", True, ["first", "Warning: noise of a library"]),
])
def test_the_person_sees_the_messages_and_the_noise_only_after_a_failure(jobs, name, message, failed, log):
    started = jobs.start(name)
    assert (started["job"], started["running"], started["progress"], started["failed"]) == (name, True, None, False)
    ended = wait(jobs)
    assert (ended["message"], ended["failed"], ended["log"]) == (message, failed, log)
    assert ended["progress"] == (0.5 if failed else 1.0)
    assert not (jobs.out_dir / LOCK_FILE).exists()


def test_the_log_keeps_only_the_last_lines(jobs):
    jobs.start("dropdetector")
    log = wait(jobs)["log"]
    assert len(log) == LOG_LINES and log[-1] == "499" and TRACE_LINES < LOG_LINES


@pytest.mark.parametrize("name", ["tune", "allin1"])   # the stub of allin1 ignores SIGINT and SIGTERM
def test_stop_ends_a_job_and_the_next_one_can_start(jobs, name):
    jobs.start(name)
    wait(jobs, lambda status: status["log"])
    with pytest.raises(JobRefused):
        jobs.start("map")
    jobs.stop()
    ended = wait(jobs)
    assert not ended["failed"] and ended["message"] == said("analysis_job_stopped")
    assert jobs.start("map")["running"] and not wait(jobs)["failed"]


@pytest.mark.parametrize("holder,refused", [("edm_analysis", True), ("another program", False), (None, False)])
def test_only_the_lock_of_a_live_analysis_holds(jobs, holder, refused):
    """A dead process holds nothing, also when the system gave its number to another program."""
    process = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)" if holder else "", str(holder)])
    if not holder:
        process.wait()
    jobs.out_dir.mkdir()
    (jobs.out_dir / LOCK_FILE).write_text(json.dumps({"pid": process.pid, "job": "analyze"}))
    try:
        if refused:
            with pytest.raises(JobRefused):
                jobs.start("map")
        else:
            jobs.start("map")
            assert not wait(jobs)["failed"]
    finally:
        process.kill()
        process.wait()


def test_a_job_does_not_outlive_the_program_that_started_it(tmp_path):
    """The real job process, stopped by its closed stdin while it waits."""
    code = "import time; from edm_analysis import job; job.JOBS['map'] = lambda out, folders: (print('ready', flush=True), time.sleep(60)); raise SystemExit(job.run('map', None, []))"
    process = subprocess.Popen([sys.executable, "-c", code], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, preexec_fn=lambda: signal.signal(signal.SIGINT, signal.SIG_IGN))
    assert process.stdout.readline() == "ready\n"
    process.stdin.close()
    assert process.wait(20) == 1
