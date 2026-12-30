"""Operations over a whole results folder. The commands (cli.py) and the jobs of Musicky (job.py) are made of these."""

import json
import re
import subprocess
from pathlib import Path

from . import vdj
from .analyze import STRUCTURE_VERSION, with_structure, write_atomic
from .archive import preserve, preserve_analysis
from .candidates import NAMES, load
from .confidence import (MIN_GOLD, MODEL_FILE, REVIEWER_ERROR, UNKNOWN, bands, calibration, fit, gold_rows, held_out, load_model, silver_rows,
                         silver_without_gold, with_confidence)
from .evaluate import library_docs, split_of
from .final import write_final
from .identity import identify, sound_sha
from .rounds import ROUND_SIZE, all_rounds, load_answers, make_round, save_round
from .transform import candidate_drop_bars, claims_candidate


def collect(paths, inside=True):
    """The MP3 files of these paths. `inside`: also the ones in the folders inside a folder."""
    files = []
    for p in map(Path, paths):
        if p.is_dir():
            files += sorted(f for f in (p.rglob("*") if inside else p.iterdir()) if f.suffix.lower() == ".mp3" and not f.name.startswith("._"))
        elif p.suffix.lower() == ".mp3":
            files.append(p)
    return files


def read_index(out_dir):
    path = Path(out_dir) / "index.json"
    return json.loads(path.read_text()) if path.exists() else {}


def audio_of(out_dir, tid, path):
    """The audio hash of the file of this analysis: the same number as song.audio in the corrections. None when the file is not on this
    Mac, because to read it starts a download, or when it has a different sound now."""
    path = Path(path)
    if not path.exists() or not path.stat().st_blocks or identify(path, out_dir)[:16] != tid:
        return None
    return sound_sha(path)


def add_audio_hashes(out_dir):
    """The audio hash for each entry of the index that has none yet."""
    index, found = read_index(out_dir), {}
    for tid, entry in index.items():
        if "audio" not in entry:
            try:
                if audio := audio_of(out_dir, tid, entry["path"]):
                    found[tid] = {**entry, "audio": audio}
            except (OSError, subprocess.CalledProcessError):  # a file that cannot be read does not stop the others
                pass
    if found:
        write_atomic(Path(out_dir) / "index.json", json.dumps({**index, **found}, indent=1))


def update_index(out_dir, doc):
    """One entry for each file: a program finds a track by its path or its audio hash. An older analysis of the same file loses its entry."""
    index, t = read_index(out_dir), doc["track"]
    tid = t["sha256"][:16]
    entry = {"title": t["title"], "path": t["path"], "bpm": doc["grid"]["bpm"],
             "filename_bpm": t["filename_bpm"], "duration": t["duration"],
             "sections": [s["label"] for s in doc["sections"]],
             "drops": sum(e["kind"] == "drop" for e in doc["events"])}
    if audio := index.get(tid, {}).get("audio") or audio_of(out_dir, tid, t["path"]):
        entry["audio"] = audio
    if index.get(tid) == entry:
        return
    others = {i: e for i, e in index.items() if i == tid or e.get("path") != t["path"]}
    write_atomic(Path(out_dir) / "index.json", json.dumps({**others, tid: entry}, indent=1))


def raw_docs(out_dir):
    """(path, document) of every raw rule analysis."""
    for f in sorted(Path(out_dir).glob("*.json")):
        if re.fullmatch(r"[0-9a-f]{16}\.json", f.name):
            yield f, json.loads(f.read_text())


def relabel(out_dir, force):
    """Recompute the rules' sections and events from stored features where their version is old (or force); returns how many."""
    changed = 0
    for f, doc in raw_docs(out_dir):
        if doc["analyzer"].get("structure") != STRUCTURE_VERSION or force:
            doc = with_structure(doc)
            preserve_analysis(f, out_dir)
            write_atomic(f, json.dumps(doc, separators=(",", ":")))
            update_index(out_dir, doc)
            changed += 1
    return changed


def write_finals(out_dir):
    n = 0
    for _, doc in raw_docs(out_dir):
        write_final(out_dir, doc)
        n += 1
    return n


def virtualdj_songs():
    return vdj.parse_database(vdj.DEFAULT_DB) if vdj.DEFAULT_DB.exists() else {}


def _bands_text(rows):
    return "  ".join(f"{b['band']}: {b['exact']:.2f} (n {b['n']}, {b['corrected']:.2f} if reviewer errs {REVIEWER_ERROR:.0%})" for b in rows if b["n"]) or "no judged Claims"


def fit_confidence(out_dir, say):
    """Fit the confidence model (Gold where a group has enough, else Silver) and save it; say() reports each group's calibration. Returns the Library's analyses."""
    docs, analysed = library_docs(out_dir), library_docs(out_dir, scoped=False)
    songs = virtualdj_songs()
    silver = {tid: silver_rows(doc, songs.get(doc["track"]["path"])) for tid, doc in docs.items()}
    by_track = {}
    for pid, a in load_answers(out_dir).items():
        by_track.setdefault(a["track"], {})[pid] = a
    gold = {tid: gold_rows(answers, analysed) for tid, answers in by_track.items() if tid in analysed}   # answers outside the Library stay Gold
    part = lambda rows, split: [r for tid, rs in rows.items() if split in (None, split_of(tid)) for r in rs]
    model = {**fit(part(silver_without_gold(silver, gold), None), part(gold, None)), "analyzer": sorted({d["analyzer"]["version"] for d in docs.values()})}
    dev = fit(part(silver_without_gold(silver, {t: g for t, g in gold.items() if split_of(t) == "dev"}), "dev"), part(gold, "dev"))
    for group in ("grid", "start", "label", "exists"):
        m = model["groups"].get(group)
        say(f"{group}: " + (f"fitted on {m['source']} ({m['n']} rows, {m['gold']} Gold answers; Gold alone from {MIN_GOLD})" if m
                     else f"no model ({sum(r[0] == group for rows in gold.values() for r in rows)} Gold answers, no Silver): confidence is {UNKNOWN}"))
        say("  on Gold, each track held out: " + _bands_text(bands(held_out(silver, gold, group))))
        if m and m["source"] != "gold":
            say("  on Silver, test half held out: " + _bands_text(calibration(dev, [r for r in part(silver, "test") if r[0] == group])))
    previous = load_model(out_dir)
    if previous and previous != model:
        preserve(out_dir / MODEL_FILE, out_dir / "archive" / "models", f"fitted-{previous['fitted']}")
    write_atomic(out_dir / MODEL_FILE, json.dumps(model, indent=1))
    return docs


def library_with_confidence(out_dir):
    model = load_model(out_dir)
    return {tid: with_confidence(d, model) for tid, d in library_docs(out_dir).items()}


def _candidate_bars(out_dir, docs, bars_of):
    """{track id: {Candidate: bars on our grid}} for the tracks a Candidate has output for."""
    out = {}
    for tid, doc in docs.items():
        loaded = {name: load(out_dir, name, tid) for name in NAMES}
        bars = {name: bars_of(tid, doc, name, l) for name, l in loaded.items() if l is not None}
        if bars:
            out[tid] = bars
    return out


def candidate_drops(out_dir, docs):
    return _candidate_bars(out_dir, docs, candidate_drop_bars)


def _candidate_breakdowns(out_dir, docs):
    return _candidate_bars(out_dir, docs, lambda tid, doc, name, loaded: sorted(
        {c["bar"] for c in claims_candidate(tid, doc, name, loaded) if c["kind"] == "breakdown"}))


def open_questions(out_dir):
    """(number of the latest round or None, its unanswered questions)."""
    rounds, answers = all_rounds(out_dir), load_answers(out_dir)
    return (rounds[-1]["round"], sum(p["id"] not in answers for p in rounds[-1]["probes"])) if rounds else (None, 0)


def next_round(out_dir, size=ROUND_SIZE):
    """Makes and saves the next review round from the Library as it is now."""
    docs, rounds = library_with_confidence(out_dir), all_rounds(out_dir)
    rnd = make_round(len(rounds) + 1, docs, virtualdj_songs(), load_answers(out_dir), rounds, size=size, candidate_drops=candidate_drops(out_dir, docs),
                     candidate_breakdowns=_candidate_breakdowns(out_dir, docs))
    save_round(out_dir, rnd)
    return rnd
