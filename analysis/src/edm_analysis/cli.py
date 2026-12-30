"""The commands of the analysis: edm-analysis <command> --out DIR. Musicky starts `serve`; the other commands are for work on the analysis."""

import argparse
import json
import os
import shutil
import sys
import time
import traceback
from pathlib import Path

MUSICKY_HOME = Path(os.environ.get("MUSICKY_HOME") or Path.home() / "Library" / "Application Support" / "Musicky")
DEFAULT_OUT = Path(os.environ.get("MUSICKY_ANALYSIS_DIR") or MUSICKY_HOME / "edm-analysis")


def emit(jsonl, **msg):
    if jsonl:
        print(json.dumps(msg), flush=True)
    elif msg["event"] == "track_done":
        print(f"[{msg['index'] + 1}/{msg['total']}] {msg['bpm']:.2f} BPM  {msg['summary']}  {Path(msg['path']).name}", flush=True)
    elif msg["event"] == "track_error":
        print(f"[{msg['index'] + 1}/{msg['total']}] ERROR {msg['error']}  {Path(msg['path']).name}", file=sys.stderr, flush=True)


def cmd_analyze(args):
    from .analyze import analyze_track
    from .pipeline import collect, update_index

    files = collect(args.paths)[: args.limit or None]
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    emit(args.jsonl, event="start", total=len(files), out=str(out_dir))
    done = failed = 0
    for i, f in enumerate(files):
        t0 = time.time()
        emit(args.jsonl, event="track_start", index=i, total=len(files), path=str(f))
        try:
            doc, reused = analyze_track(
                f, out_dir, force=args.force,
                on_stage=lambda s, i=i, f=f: emit(args.jsonl, event="stage", index=i, total=len(files), path=str(f), stage=s))
            update_index(out_dir, doc)
            done += 1
            emit(args.jsonl, event="track_done", index=i, total=len(files), path=str(f), id=doc["track"]["sha256"][:16],
                 reused=reused, seconds=round(time.time() - t0, 1), bpm=doc["grid"]["bpm"],
                 summary=" ".join(s["label"] for s in doc["sections"]))
        except Exception as e:  # one broken file must not stop a library run
            failed += 1
            emit(args.jsonl, event="track_error", index=i, total=len(files), path=str(f), error=f"{type(e).__name__}: {e}",
                 trace=traceback.format_exc(limit=3))
    emit(args.jsonl, event="finished", total=len(files), done=done, failed=failed, out=str(out_dir))
    return 0 if failed == 0 else 1


def cmd_relabel(args):
    """Recompute sections and events from stored features (no audio), e.g. after a rules change."""
    from .pipeline import relabel, write_finals

    out_dir = Path(args.out)
    changed = relabel(out_dir, args.force)
    write_finals(out_dir)
    print(f"relabelled {changed} tracks")
    return 0


def cmd_rebuild(args):
    """Rebuild every final file from the raw outputs, without audio: rules where their version is old, fusion, confidence model, finals."""
    from .pipeline import fit_confidence, relabel, write_finals

    out_dir = Path(args.out)
    changed = relabel(out_dir, args.force)
    fit_confidence(out_dir, print)
    print(f"relabelled {changed} tracks, {write_finals(out_dir)} final files written")
    return 0


def cmd_evaluate(args):
    from .evaluate import evaluate_library
    from .vdj import DEFAULT_DB, parse_database

    out_dir = Path(args.out)
    rows, summary = evaluate_library(out_dir, parse_database(DEFAULT_DB) if DEFAULT_DB.exists() else {},
                                     out_dir / "ratings.json", out_dir / "ratings_history.json")
    if args.save:
        Path(args.save).write_text(json.dumps({"summary": summary, "tracks": rows}, indent=1))
    width = max(len(k) for k in summary["dev"])
    print(f"{'metric':<{width}}  {'dev':>14}  {'test':>14}")
    for key in summary["dev"]:
        if key == "tracks":
            print(f"{key:<{width}}  {summary['dev'][key]:>14}  {summary['test'][key]:>14}")
            continue
        cell = lambda v: "-" if v[0] is None else f"{v[0]:.3f} (n={v[1]})"
        print(f"{key:<{width}}  {cell(summary['dev'][key]):>14}  {cell(summary['test'][key]):>14}")
    return 0


def cmd_confidence(args):
    """Fit the confidence model, report it, rewrite the Library's final files."""
    from .confidence import claims_of, load_model, with_confidence
    from .final import write_final
    from .pipeline import fit_confidence

    out_dir = Path(args.out)
    docs = fit_confidence(out_dir, print)
    for doc in docs.values():
        write_final(out_dir, doc)
    model = load_model(out_dir)
    claims = claims_of({tid: with_confidence(doc, model) for tid, doc in docs.items()})
    share = lambda cs: f"{sum(c >= 95 for c in cs) / max(1, len(cs)):.0%}"
    print(f"model saved, {len(docs)} final files rewritten")
    print(f"Claims at 95% or more: {share([c for _, c in claims])} of {len(claims)}; " + ", ".join(f"{g} {share([c for k, c in claims if k == g])}" for g in ("grid", "start", "label", "exists")))
    return 0


def cmd_round(args):
    """Make the next review round, or report how the rounds went."""
    from .pipeline import library_with_confidence, next_round, open_questions
    from .rounds import all_rounds, load_answers, report

    out_dir = Path(args.out)
    if args.action == "report":
        print(json.dumps(report(all_rounds(out_dir), load_answers(out_dir), library_with_confidence(out_dir)), indent=1))
        return 0
    number, still_open = open_questions(out_dir)
    if still_open and not args.force:
        print(f"round {number} still has {still_open} unanswered questions (use --force)")
        return 1
    if args.action == "import":
        return _import_round(out_dir, args.workspace)
    rnd = next_round(out_dir, args.size)
    counts = {}
    for p in rnd["probes"]:
        counts[(p["bucket"], p["theory"])] = counts.get((p["bucket"], p["theory"]), 0) + 1
    print(f"round {rnd['round']}: {len(rnd['probes'])} questions")
    for (bucket, theory), n in sorted(counts.items()):
        print(f"  {bucket:<7} {theory:<12} {n}")
    return 0


def _import_round(out_dir, workspace):
    """A round of A/B Probes where the section edits in a QLC+ workspace differ from the Analysis."""
    from .pipeline import library_with_confidence, read_index
    from .qlc_import import import_round, workspace_edits
    from .rounds import all_rounds, load_answers, save_round

    if workspace is None:
        print("round import needs --workspace", file=sys.stderr)
        return 1
    import xml.etree.ElementTree as ET

    docs, rounds = library_with_confidence(out_dir), all_rounds(out_dir)
    by_path = {e["path"]: tid for tid, e in read_index(out_dir).items()}
    try:
        songs = workspace_edits(Path(workspace).read_text(), Path(workspace).absolute().parent)
    except (OSError, UnicodeDecodeError, ET.ParseError, ValueError) as e:
        print(f"cannot read the section edits of {workspace}: {e}", file=sys.stderr)
        return 1
    edits = []
    for song in songs:
        tid = by_path.get(song["path"])
        if tid in docs:
            edits.append((tid, song["pins"]))
        else:
            print(f"not in the Library: {song['path']}")
    rnd = import_round(len(rounds) + 1, docs, edits, previous=rounds, answers=load_answers(out_dir))
    if not rnd["probes"]:
        print(f"{len(edits)} song Shows with edits, no difference the Analysis makes a Claim about that no round asked yet: no round made")
        return 0
    save_round(out_dir, rnd)
    print(f"round {rnd['round']}: {len(rnd['probes'])} questions from the edits of {len(edits)} song Shows")
    return 0


def cmd_candidates(args):
    from .candidates import Guard, run

    guard = Guard(max_memory_gb=args.max_memory_gb, max_seconds=args.max_minutes * 60, min_free_gb=args.min_free_gb, max_load=args.max_load, force=args.force)
    return run(Path(args.out), args.name, log=lambda m: print(m, flush=True), only_asked=args.only_asked, pause=args.pause, library=args.library,
               guard=guard, max_tracks=args.max_tracks, device=args.device, retry_failed=args.retry_failed,
               keep_going=args.keep_going, max_failures_in_a_row=args.max_failures_in_a_row)


def cmd_export(args):
    from .export import export
    from .vdj import DEFAULT_DB, parse_database

    folder = export(Path(args.out), parse_database(DEFAULT_DB) if DEFAULT_DB.exists() else {})
    print(f"tables in {folder}")
    return 0


def cmd_library(args):
    """Show, set or clear the scope of the Library."""
    from .library import clear_scope, in_library, load_scope, set_scope
    from .pipeline import read_index

    out_dir = Path(args.out)
    if args.action == "set" and not args.patterns:
        print("library set needs at least one pattern", file=sys.stderr)
        return 1
    if args.action == "set":
        set_scope(out_dir, args.patterns)
    elif args.action == "clear":
        clear_scope(out_dir)
    scope = load_scope(out_dir)
    print("every analysed track is in the Library" if scope is None else "include:\n" + "\n".join(f"  {p}" for p in scope["include"]))
    index = read_index(out_dir)
    inside = sum(in_library(e["path"], scope) for e in index.values())
    print(f"{len(index)} analysed tracks: {inside} in the Library, {len(index) - inside} out")
    return 0


def _show_tracks(out_dir, prefixes):
    """Each named track as rules, fused sections and answers side by side."""
    from .compare import side_by_side
    from .confidence import load_model, with_confidence
    from .evaluate import library_docs
    from .rounds import load_answers
    from .transform import answer_rows

    model = load_model(out_dir)
    docs = {tid: with_confidence(doc, model) if model else doc for tid, doc in library_docs(out_dir, scoped=False).items()}
    rows = answer_rows(load_answers(out_dir), docs)
    for prefix in prefixes:
        found = [tid for tid in docs if tid.startswith(prefix)]
        if not found:
            print(f"no analysed track starts with {prefix}", file=sys.stderr)
            return 1
        print(side_by_side(docs[found[0]], [r for r in rows if r["track"] == found[0]]), end="\n\n")
    return 0


def cmd_compare(args):
    import pyarrow.parquet as pq

    from .compare import compare, format_table

    if args.tracks:
        return _show_tracks(Path(args.out), args.tracks)
    folder = Path(args.out) / "tables"
    if not (folder / "claims.parquet").exists():
        print("no claims table: run `edm-analysis export` first", file=sys.stderr)
        return 1
    read = lambda name: pq.read_table(folder / f"{name}.parquet").to_pylist() if (folder / f"{name}.parquet").exists() else []
    result = compare(read("claims"), read("answers"), read("bars"))
    print(json.dumps(result, indent=1) if args.json else format_table(result))
    return 0


def cmd_map(args):
    """Draw the sound map of every analysed track, starting from the last one."""
    from .soundmap import write_map

    result = write_map(Path(args.out))
    print(f"{len(result['tracks'])} tracks")
    return 0


def cmd_job(args):
    from .job import run

    return run(args.name, Path(args.out), args.arguments)


def cmd_serve(args):
    from .service import serve

    serve(Path(args.out), args.port)
    return 0


def cmd_setup(args):
    if shutil.which("ffmpeg") is None:
        print("ffmpeg was not found on PATH; install it (e.g. brew install ffmpeg)", file=sys.stderr)
        return 1
    from . import audio

    try:
        audio.load_models()
    except (audio.ModelMissing, OSError) as e:   # no network, or the server of a model does not answer
        print(f"The models cannot be downloaded. Check the internet connection, then try again. {e}", file=sys.stderr)
        return 1
    print("edm-analysis is ready: ffmpeg found, models cached")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="edm-analysis", fromfile_prefix_chars="@")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("analyze", help="analyze MP3 files or folders")
    a.add_argument("paths", nargs="+")
    a.add_argument("--out", default=str(DEFAULT_OUT))
    a.add_argument("--limit", type=int, default=0)
    a.add_argument("--force", action="store_true")
    a.add_argument("--jsonl", action="store_true", help="machine-readable progress on stdout")
    a.set_defaults(func=cmd_analyze)
    rl = sub.add_parser("relabel", help="recompute sections and events from stored features")
    rl.add_argument("--out", default=str(DEFAULT_OUT))
    rl.add_argument("--force", action="store_true")
    rl.set_defaults(func=cmd_relabel)
    rb = sub.add_parser("rebuild", help="rebuild every final file from the raw outputs: rules if outdated, fusion, confidence, final (no audio)")
    rb.add_argument("--out", default=str(DEFAULT_OUT))
    rb.add_argument("--force", action="store_true", help="recompute the rules' sections even where their version is current")
    rb.set_defaults(func=cmd_rebuild)
    e = sub.add_parser("evaluate", help="score analyses against VirtualDJ / Mixed In Key and your ratings")
    e.add_argument("--out", default=str(DEFAULT_OUT))
    e.add_argument("--save", default=None, help="write per-track scores to this JSON file")
    e.set_defaults(func=cmd_evaluate)
    c = sub.add_parser("confidence", help="fit the per-claim confidence model and rewrite the final files")
    c.add_argument("--out", default=str(DEFAULT_OUT))
    c.set_defaults(func=cmd_confidence)
    rd = sub.add_parser("round", help="make the next review round, or report on the rounds")
    rd.add_argument("action", choices=("new", "report", "import"))
    rd.add_argument("--workspace", help="import: a QLC+ workspace (.qxw) whose section edits are asked against the analysis")
    rd.add_argument("--out", default=str(DEFAULT_OUT))
    rd.add_argument("--size", type=int, default=40)
    rd.add_argument("--force", action="store_true", help="make a new round even if the current one is unfinished")
    rd.set_defaults(func=cmd_round)
    cd = sub.add_parser("candidates", help="run a pretrained Candidate over the library")
    cd.add_argument("name", choices=("allin1", "edmformer", "dropdetector"))
    cd.add_argument("--out", default=str(DEFAULT_OUT))
    cd.add_argument("--only-asked", action="store_true", help="only tracks that review rounds ask about")
    cd.add_argument("--library", action="store_true", help="only tracks inside the Library scope (every track where no scope is set)")
    cd.add_argument("--pause", type=float, default=0.0, help="seconds of rest per track, to keep the load down")
    from .candidates import Guard

    cd.add_argument("--max-tracks", type=int, default=None, help="do at most this many tracks in this call")
    cd.add_argument("--device", choices=("mps", "cpu"), default="mps", help="where EDMFormer runs")
    cd.add_argument("--max-memory-gb", type=float, default=Guard.max_memory_gb, help="kill the process group past this physical footprint")
    cd.add_argument("--max-minutes", type=float, default=Guard.max_seconds / 60, help="kill the process group of a track that runs longer")
    cd.add_argument("--min-free-gb", type=float, default=Guard.min_free_gb, help="refuse to start with less free memory (exit code 75)")
    cd.add_argument("--max-load", type=float, default=Guard.max_load, help="refuse to start above this 1-minute load average (exit code 75)")
    cd.add_argument("--force", action="store_true", help="skip the busy check")
    cd.add_argument("--keep-going", action="store_true", help="after a failed track, record it and go on (still exit code 1 at the end)")
    cd.add_argument("--max-failures-in-a-row", type=int, default=3, help="with --keep-going: stop after this many failed tracks in a row")
    cd.add_argument("--retry-failed", action="store_true", help="also try tracks recorded in failed.json")
    cd.set_defaults(func=cmd_candidates)
    ex = sub.add_parser("export", help="rebuild comparison and learning tables (Parquet) from the raw outputs")
    ex.add_argument("--out", default=str(DEFAULT_OUT))
    ex.set_defaults(func=cmd_export)
    lb = sub.add_parser("library", help="show, set or clear which tracks are in the Library")
    lb.add_argument("action", choices=("show", "set", "clear"))
    lb.add_argument("patterns", nargs="*", help="globs of files or folders to include (set)")
    lb.add_argument("--out", default=str(DEFAULT_OUT))
    lb.set_defaults(func=cmd_library)
    cp = sub.add_parser("compare", help="compare the sources with each other and with Gold, from the exported tables")
    cp.add_argument("--out", default=str(DEFAULT_OUT))
    cp.add_argument("--json", action="store_true", help="machine-readable output")
    cp.add_argument("--tracks", nargs="+", help="instead of the tables: these tracks (id prefixes) as rules, fused sections and answers side by side")
    cp.set_defaults(func=cmd_compare)
    st = sub.add_parser("setup", help="check ffmpeg and download the models, so the first analysis needs no network")
    st.set_defaults(func=cmd_setup)
    mp = sub.add_parser("map", help="draw the sound map: similar tracks near each other")
    mp.add_argument("--out", default=str(DEFAULT_OUT))
    mp.set_defaults(func=cmd_map)
    jb = sub.add_parser("job", help="run one job of Musicky here, with a line of JSON for each step; it stops when stdin closes")
    from .job import JOBS

    jb.add_argument("name", choices=sorted(JOBS))
    jb.add_argument("--out", default=str(DEFAULT_OUT))
    jb.add_argument("arguments", nargs="*", help="analyze: the folders with music; repair and wave: ids of tracks")
    jb.set_defaults(func=cmd_job)
    sv = sub.add_parser("serve", help="answer Musicky over HTTP on this computer; it stops when stdin closes")
    sv.add_argument("--out", default=str(DEFAULT_OUT))
    sv.add_argument("--port", type=int, default=0, help="0 takes a free port; the first line on stdout is {\"port\": N}")
    sv.set_defaults(func=cmd_serve)
    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
