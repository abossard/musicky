"""The pipeline's commands as jobs for the review site: a fixed list, one at a time, each in its own process group
at nice 19, with its status and the tail of its output kept in memory and a lock file in the output folder while
it runs. Also the Library scope as the Manage page edits it."""

import glob
import json
import os
import signal
import subprocess
import sys
import threading
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

from . import rounds
from .library import clear_scope, in_library, load_scope, set_scope

LOCK_FILE = ".job.lock"
LOG_LINES = 200
MAX_PATTERNS = 50
# SIGINT first: the CLI's finally blocks run and end a Candidate's own process group, which no group signal reaches
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM, signal.SIGKILL)
GRACE = 4.0
JOBS = {   # EDMFormer is left out on purpose: one run took 20+ GB and brought the Mac down
    "analyze": ["analyze", "--jsonl"],
    "rebuild": ["rebuild"],
    "confidence": ["confidence"],
    "export": ["export"],
    "round_new": ["round", "new"],
    "prerender": ["review", "--prerender"],
    "allin1": ["candidates", "allin1", "--library"],
    "dropdetector": ["candidates", "dropdetector", "--library"],
    "setup": ["setup"],
}
FORCEABLE = {"round_new"}
NO_OUT = {"setup"}   # setup has no --out: it only checks ffmpeg and caches the models


def cli_command(args):
    return [sys.executable, "-m", "edm_analysis.cli", *args]


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _index(out_dir):
    path = Path(out_dir) / "index.json"
    return json.loads(path.read_text()) if path.exists() else {}


def library_state(out_dir):
    """The scope as given and how many analysed tracks lie inside it."""
    scope, index = load_scope(out_dir), _index(out_dir)
    return {"include": scope["include"] if scope else [], "analysed": len(index),
            "inside": sum("path" not in t or in_library(t["path"], scope) for t in index.values())}


def folders_of(pattern):
    return sorted(p for p in glob.glob(pattern) if os.path.isdir(p))


def check_patterns(include):
    """None when every entry is an absolute path or glob that matches at least one existing folder, else the reason."""
    if not isinstance(include, list) or not 0 < len(include) <= MAX_PATTERNS:
        return f"include must be a list of 1 to {MAX_PATTERNS} folders"
    for p in include:
        if not isinstance(p, str) or not p:
            return "a folder entry is empty"
        if not os.path.isabs(p):
            return f"not an absolute path: {p}"
        if not folders_of(p):
            return f"no existing folder matches: {p}"
    return None


def save_library(out_dir, body):
    """(status, payload) for a posted {"include": [...]} or {"clear": true}."""
    if isinstance(body, dict) and body == {"clear": True}:
        clear_scope(out_dir)
        return 200, library_state(out_dir)
    if not isinstance(body, dict) or set(body) != {"include"}:
        return 400, {"error": 'send {"include": [...]} or {"clear": true}'}
    include = [p.strip() if isinstance(p, str) else p for p in body["include"]] if isinstance(body["include"], list) else body["include"]
    error = check_patterns(include)
    if error:
        return 400, {"error": error}
    set_scope(out_dir, include)
    return 200, library_state(out_dir)


def scope_folders(out_dir):
    scope = load_scope(out_dir)
    return sorted({f for p in (scope["include"] if scope else []) for f in folders_of(p)})


def open_questions(out_dir):
    """(round number, unanswered questions of the latest round); `round new` refuses while there are some."""
    done = rounds.all_rounds(out_dir)
    if not done:
        return None, 0
    answers = rounds.load_answers(out_dir)
    return done[-1]["round"], sum(p["id"] not in answers for p in done[-1]["probes"])


def _alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def lock_holder(out_dir):
    """{"pid", "job"} of a live lock, else None: no lock, an unreadable one, or one whose process is gone."""
    try:
        held = json.loads((Path(out_dir) / LOCK_FILE).read_text())
        return held if isinstance(held.get("pid"), int) and _alive(held["pid"]) else None
    except (OSError, ValueError, AttributeError):
        return None


def progress_line(msg, progress):
    """Folds one `analyze --jsonl` message into `progress` and returns its log line (None for a stage)."""
    event, name = msg.get("event"), Path(msg.get("path", "")).name
    if "total" in msg:
        progress["total"] = msg["total"]
    if event == "track_start":
        progress["current"] = name
    elif event == "stage":
        progress["stage"] = msg.get("stage")
        return None
    elif event in ("track_done", "track_error"):
        progress["done"] = msg["index"] + 1
        progress["stage"] = None
        n = f"[{msg['index'] + 1}/{msg['total']}]"
        if event == "track_error":
            return f"{n} ERROR {msg.get('error')}  {name}"
        return f"{n} unchanged  {name}" if msg.get("reused") else f"{n} {msg.get('bpm', 0):.2f} BPM  {name}"
    elif event == "finished":
        progress["current"] = None
        return f"finished: {msg.get('done')} analysed, {msg.get('failed')} failed"
    return f"{msg.get('total')} tracks" if event == "start" else None


class Jobs:
    """One job at a time. `command` turns the CLI arguments into the argv to run (tests pass a stub)."""

    def __init__(self, out_dir, command=cli_command, grace=GRACE):
        self.out_dir, self.command, self.grace = Path(out_dir), command, grace
        self.lock, self.proc, self.stopping = threading.Lock(), None, False
        self.state = {"job": None, "state": "idle", "exit_code": None, "started": None, "ended": None, "progress": None}
        self.log = deque(maxlen=LOG_LINES)

    def running(self):
        return self.proc is not None and self.state["state"] == "running"

    def status(self):
        with self.lock:
            return {**self.state, "progress": dict(self.state["progress"]) if self.state["progress"] else None, "log": list(self.log)}

    def start(self, name, force=False):
        """(status, payload): 200 and the status, 400 for a job not in the list, 409 while something runs."""
        if name not in JOBS:
            return 400, {"error": f"unknown job: {name}"}
        with self.lock:
            if self.running():
                return 409, {"error": f"{self.state['job']} is running", "running": self.state["job"]}
            held = lock_holder(self.out_dir)
            if held:
                return 409, {"error": f"{held.get('job')} is running in another process (pid {held['pid']})", "running": held.get("job")}
            if name == "round_new" and not force:
                rnd, n = open_questions(self.out_dir)
                if n:
                    return 409, {"error": f"round {rnd} still has {n} unanswered questions", "needs_force": True}
            args = [*JOBS[name], *([] if name in NO_OUT else ["--out", str(self.out_dir)]), *(["--force"] if force and name in FORCEABLE else [])]
            if name == "analyze":
                folders = scope_folders(self.out_dir)
                if not folders:
                    return 400, {"error": "set the Library folders first: analysis runs over them"}
                args += ["--", *folders]
            error = self._launch(name, args)
            if error:
                return 409, {"error": error}
        return 200, self.status()

    def _launch(self, name, args):
        lock = self.out_dir / LOCK_FILE
        lock.unlink(missing_ok=True)   # stale: lock_holder found no live process
        try:
            fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        except FileExistsError:
            return "another process just started a job"
        with os.fdopen(fd, "w") as f:
            json.dump({"pid": os.getpid(), "job": name}, f)
        try:
            proc = subprocess.Popen(["nice", "-n", "19", *self.command(args)], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, text=True, errors="replace", start_new_session=True,
                                    env={**os.environ, "PYTHONUNBUFFERED": "1"})
        except OSError as e:
            lock.unlink(missing_ok=True)
            return f"could not start {name}: {e}"
        tmp = lock.with_name(f"{LOCK_FILE}.tmp")
        tmp.write_text(json.dumps({"pid": proc.pid, "job": name}))
        os.replace(tmp, lock)
        self.proc, self.stopping = proc, False
        self.log.clear()
        self.state = {"job": name, "state": "running", "exit_code": None, "started": _now(), "ended": None,
                      "progress": {"done": 0, "total": None, "current": None, "stage": None} if name == "analyze" else None}
        threading.Thread(target=self._follow, args=(proc,), daemon=True).start()
        return None

    def _follow(self, proc):
        for line in proc.stdout:
            self._line(line.rstrip("\n"))
        code = proc.wait()
        with self.lock:
            self.state.update(state="stopped" if self.stopping else "succeeded" if code == 0 else "failed", exit_code=code, ended=_now())
            self.proc = None
            try:
                if json.loads((self.out_dir / LOCK_FILE).read_text()).get("pid") == proc.pid:
                    (self.out_dir / LOCK_FILE).unlink()
            except (OSError, ValueError, AttributeError):
                pass

    def _line(self, line):
        with self.lock:
            progress = self.state["progress"]
            if progress is not None and line.startswith("{"):
                try:
                    line = progress_line(json.loads(line), progress)
                except (ValueError, KeyError, TypeError):
                    pass
            if line is not None:
                self.log.append(line)

    def stop(self):
        """(status, payload); the process group gets SIGINT, then SIGTERM, then SIGKILL, `grace` seconds apart."""
        with self.lock:
            if not self.running():
                return 409, {"error": "no job is running"}
            self.stopping, proc = True, self.proc
        threading.Thread(target=self._signal, args=(proc,), daemon=True).start()
        return 200, self.status()

    def _signal(self, proc):
        for sig in STOP_SIGNALS:
            if proc.poll() is not None:
                return
            try:
                os.killpg(proc.pid, sig)
            except (ProcessLookupError, PermissionError):
                return
            end = time.monotonic() + self.grace
            while time.monotonic() < end and proc.poll() is None:
                time.sleep(0.05)
