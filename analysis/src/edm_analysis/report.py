"""How accurate the Analysis is on all Gold, kept ready between questions."""

import json
import re
import threading
from pathlib import Path

from . import candidates, confidence, rounds
from .confidence import load_model, with_confidence
from .library import SCOPE_FILE, in_library, load_scope

TRACK_FILE = re.compile(r"[0-9a-f]{16}")


def _stamp(path):
    try:
        st = Path(path).stat()
        return st.st_mtime_ns, st.st_size
    except OSError:
        return None


def _shown(out_dir, doc, model):
    """The Analysis as QLC+ gets it: the rules fused with the Candidates' output, with the confidence model's numbers."""
    fused = candidates.fused(out_dir, doc)
    return with_confidence(fused, model) if model else fused


def _slim(doc):
    """An analysis without the large arrays rounds.report never reads."""
    return {**{k: v for k, v in doc.items() if k not in ("peaks", "raw", "beats")},
            "bars": {k: v for k, v in doc.get("bars", {}).items() if k != "descriptors"}}


class LibraryReport:
    """rounds.report over the Analysis of every track in the Library. A document is made again only when an input changed:
    its analysis file, a Candidate's file, the confidence model or the Library scope."""

    def __init__(self, out_dir):
        self.out_dir, self.docs, self.lock = Path(out_dir), {}, threading.Lock()

    def refresh(self):
        with self.lock:
            files = {p.stem: p for p in self.out_dir.glob("*.json") if TRACK_FILE.fullmatch(p.stem)}
            shared = [_stamp(self.out_dir / confidence.MODEL_FILE), _stamp(self.out_dir / SCOPE_FILE)]
            model, scope = load_model(self.out_dir), load_scope(self.out_dir)
            for tid, p in files.items():
                stamp = [_stamp(p), *shared, *(_stamp(self.out_dir / "candidates" / name / p.name) for name in candidates.NAMES)]
                if tid in self.docs and self.docs[tid][0] == stamp:
                    continue
                try:
                    doc = json.loads(p.read_text())
                    slim = _slim(_shown(self.out_dir, doc, model)) if "sections" in doc and in_library(doc["track"]["path"], scope) else None
                    self.docs[tid] = (stamp, slim)
                except (OSError, ValueError, KeyError):
                    pass   # being rewritten right now, or not an analysis that can be fused: the cached copy, if any, serves
            for tid in set(self.docs) - set(files):
                del self.docs[tid]
            return {tid: doc for tid, (_, doc) in self.docs.items() if doc is not None}

    def get(self):
        """rounds.report with the number of answers and of tracks that have one. Every answer counts; the coverage is measured
        over the tracks inside the scope."""
        answers = rounds.load_answers(self.out_dir)
        return {**rounds.report(rounds.all_rounds(self.out_dir), answers, self.refresh()),
                "answers": len(answers), "tracks": len({a["track"] for a in answers.values()})}
