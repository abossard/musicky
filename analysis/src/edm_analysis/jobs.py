"""Starts, follows and stops the jobs of job.py: one at a time, each in its own process group at the lowest priority.

A lock file in the results folder keeps a second program out while a job runs. The review site of QLC+ uses the same file.
"""

import json
import os
import signal
import subprocess
import sys
import threading
import time
from collections import deque
from pathlib import Path

from .job import JOBS
from .said import said

LOCK_FILE = ".job.lock"
LOG_LINES = 200
TRACE_LINES = 30        # of the output of the programs, added to the log when a job fails
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM, signal.SIGKILL)
GRACE = 4.0
IDLE = {"job": None, "running": False, "progress": None, "message": "", "failed": False}


class JobRefused(Exception):
    """The job did not start. The argument is the text for the person."""


def job_command(name, out_dir, arguments):
    """The arguments are folders for `analyze`, and ids of tracks for `repair` and `wave`."""
    return [sys.executable, "-m", "edm_analysis.cli", "job", name, "--out", str(out_dir), "--", *arguments]


def run_now(name, out_dir, arguments, command=job_command):
    """Runs a short job beside all others and waits for its end. Returns (its exit code, its last message)."""
    message = said("analysis_error")
    with subprocess.Popen(command(name, out_dir, arguments), stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, errors="replace") as process:
        for line in process.stdout:
            try:
                message = json.loads(line).get("message", message)
            except ValueError:
                pass
    return process.returncode, message


def _is_ours(pid):
    """Is this a running process of the analysis? The system gives the number of a dead process to a new one."""
    shown = subprocess.run(["ps", "-p", str(pid), "-o", "command="], capture_output=True, text=True, check=False).stdout
    return "edm_analysis" in shown or "edm-analysis" in shown


def lock_holder(out_dir):
    """{"pid", "job"} of the job that runs on this folder, or None: no lock, an unreadable one, or one of a dead process."""
    try:
        held = json.loads((Path(out_dir) / LOCK_FILE).read_text())
        return held if isinstance(held["pid"], int) and _is_ours(held["pid"]) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


class Jobs:
    """`command` turns a job into the argv to run (tests give a stub)."""

    def __init__(self, out_dir, command=job_command, grace=GRACE):
        self.out_dir, self.command, self.grace = Path(out_dir), command, grace
        self.guard, self.proc, self.stopping = threading.Lock(), None, False
        self.state, self.log, self.trace = dict(IDLE), deque(maxlen=LOG_LINES), deque(maxlen=TRACE_LINES)

    def status(self):
        with self.guard:
            return {**self.state, "log": list(self.log)}

    def start(self, name, arguments=()):
        """Starts a job and returns the status, or raises JobRefused."""
        if name not in JOBS:
            raise JobRefused(said("analysis_unknown_job", name=name))
        with self.guard:
            if self.proc or lock_holder(self.out_dir):
                raise JobRefused(said("analysis_job_running"))
            self.out_dir.mkdir(parents=True, exist_ok=True)
            self.proc = subprocess.Popen(["nice", "-n", "19", *self.command(name, self.out_dir, arguments)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         stderr=subprocess.STDOUT, text=True, errors="replace", start_new_session=True, env={**os.environ, "PYTHONUNBUFFERED": "1"})
            (self.out_dir / LOCK_FILE).write_text(json.dumps({"pid": self.proc.pid, "job": name}))
            self.stopping = False
            self.log.clear()
            self.trace.clear()
            self.state = {**IDLE, "job": name, "running": True, "message": said("analysis_job_starting")}
            threading.Thread(target=self._follow, args=(self.proc,), daemon=True).start()
        return self.status()

    def _follow(self, proc):
        for line in filter(None, map(str.strip, proc.stdout)):
            self._hear(line)
        code = proc.wait()
        proc.stdin.close()
        with self.guard:
            (self.out_dir / LOCK_FILE).unlink(missing_ok=True)
            ended = {"message": said("analysis_job_stopped")} if self.stopping else {"failed": code != 0}
            self.state = {**self.state, "running": False, **ended}
            self.log.extend(self.trace if self.state["failed"] else ())
            self.proc = None

    def _hear(self, line):
        """A line of JSON changes the status. Any other line comes from a program or a library: the person needs it only after a failure."""
        try:
            news = dict(json.loads(line))
        except (ValueError, TypeError):
            print(line, file=sys.stderr, flush=True)
            self.trace.append(line)
            return
        with self.guard:
            self.state |= {key: news[key] for key in ("message", "progress") if key in news}
            if news.get("log"):
                self.log.append(news["log"])

    def stop(self):
        """Asks the job to end, more firmly after each `grace` seconds. Without a job this does nothing."""
        with self.guard:
            proc, self.stopping = self.proc, True
        if proc:
            threading.Thread(target=self._end, args=(proc, self.grace), daemon=True).start()
        return self.status()

    def close(self, grace=1.0):
        """Ends the job now, because this process ends too."""
        proc = self.proc
        if proc:
            self.stopping = True
            self._end(proc, grace)

    @staticmethod
    def _end(proc, grace):
        for sig in STOP_SIGNALS:
            if proc.poll() is not None:
                return
            try:
                os.killpg(proc.pid, sig)
            except (ProcessLookupError, PermissionError):
                return
            end = time.monotonic() + grace
            while time.monotonic() < end and proc.poll() is None:
                time.sleep(0.05)
