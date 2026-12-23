"""The analysis as a small HTTP service for the server of Musicky, on this computer only.

GET /round, POST /answers/<probe> {"answer"}, GET /report, GET /job, POST /job {"job", "folders", "tracks"}, POST /job/stop,
POST /old, which looks for old analyses with errors and writes their list, and POST /wave {"id"}, which answers when the curves of this one track are ready, also while a job runs. Every body is JSON; an error is {"message": text for the person, as data of said.py}. The first line on stdout is {"port": N}. The service stops when its stdin closes.
"""

import json
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import rounds
from .job import DAMAGED
from .jobs import JobRefused, Jobs, run_now
from .pipeline import read_index
from .repair import find_old
from .report import LibraryReport
from .said import said
from .waves import make_wave

HERE = ("127.0.0.1", "localhost")
MAX_BODY = 1024 * 1024


class Refused(Exception):
    def __init__(self, status, message):
        """`message` is the text for the person."""
        super().__init__(message)
        self.status, self.message = status, message


def present_round(out_dir):
    """The public round, or None. Each probe also names its Claim, so the page can show the bars around it, and the first bar that is no answer."""
    rnd = rounds.current_round(out_dir)
    if rnd is None:
        return None
    page = rounds.public_round(rnd, rounds.load_answers(out_dir))
    claims = [{**{k: raw["claim"].get(k) for k in ("kind", "bar", "confidence")}, **({"before": raw["before"]} if "before" in raw else {})} for raw in rnd["probes"]]
    return {**page, "probes": [{**probe, **claim} for probe, claim in zip(page["probes"], claims)]}


def _field(body, name, kind, default=None):
    value = body.get(name, default) if isinstance(body, dict) else None
    if not isinstance(value, kind):
        raise Refused(400, said("server_bad_request"))
    return value


def make_handler(out_dir, jobs, report):
    def answer(probe, body):
        status, error = rounds.record_answer(out_dir, probe, _field(body, "answer", str))
        if error:
            raise Refused(status, said("analysis_answer_not_saved", reason=error))

    def start(body):
        folders = _field(body, "folders", list, [])
        missing = [str(f) for f in folders if not (isinstance(f, str) and Path(f).is_dir())]
        if missing:
            raise Refused(400, said("server_folder_not_found", name=missing[0]))
        try:
            return jobs.start(_field(body, "job", str), [*folders, *_field(body, "tracks", list, [])])
        except JobRefused as e:
            raise Refused(409, e.args[0]) from e

    def wave(body):
        track_id = _field(body, "id", str)
        track = read_index(out_dir).get(track_id)
        if not track:
            raise Refused(404, said("server_track_unknown"))
        if make_wave(out_dir, track_id, track["path"], separate=False):
            return
        code, message = run_now("wave", out_dir, [track_id])   # in its own process, because the model needs much memory
        if code:
            raise Refused(422 if code == DAMAGED else 500, message)

    reads = {"/round": lambda: present_round(out_dir), "/report": report.get, "/job": jobs.status}
    writes = {"/job": start, "/job/stop": lambda body: jobs.stop(), "/wave": wave, "/old": lambda body: find_old(out_dir)}

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):
            pass

        def _send(self, status, data):
            body = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _body(self):
            if self.headers.get_content_type() != "application/json":   # a web page cannot send this type without a question to us first
                raise Refused(415, said("server_bad_request"))
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                raise Refused(413, said("server_bad_request"))
            try:
                return json.loads(self.rfile.read(length) or b"{}")
            except ValueError as e:
                raise Refused(400, said("server_bad_request")) from e

        def _answer(self, find):
            try:
                if (self.headers.get("Host") or "").rsplit(":", 1)[0] not in HERE:
                    raise Refused(403, said("server_local_only"))
                self._send(200, find())
            except Refused as e:
                self.close_connection = True   # the body may still wait unread
                self._send(e.status, {"message": e.message})
            except Exception:
                traceback.print_exc()
                self._send(500, {"message": said("analysis_error")})

        def do_GET(self):
            def find():
                if self.path not in reads:
                    raise Refused(404, said("server_not_found"))
                return reads[self.path]()
            self._answer(find)

        def do_POST(self):
            def find():
                body = self._body()
                if self.path.startswith("/answers/"):
                    return answer(self.path.removeprefix("/answers/"), body)
                if self.path not in writes:
                    raise Refused(404, said("server_not_found"))
                return writes[self.path](body)
            self._answer(find)

    return Handler


def serve(out_dir, port=0):
    jobs, report = Jobs(out_dir), LibraryReport(out_dir)
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(out_dir, jobs, report))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(json.dumps({"port": server.server_address[1]}), flush=True)
    threading.Thread(target=report.refresh, daemon=True).start()   # so the first report comes fast
    sys.stdin.buffer.read()
    jobs.close()
