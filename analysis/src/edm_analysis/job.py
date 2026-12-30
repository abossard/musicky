"""The jobs of Musicky, each run in its own process by jobs.py.

A job tells how it goes with one line of JSON on stdout: {"message": what the person reads, as data of said.py, "progress": 0 to 1 or null, "log": a detail};
every key is optional. The exit code is 1 when the job failed. A job stops when its stdin closes, so it never outlives Musicky.
"""

import json
import os
import shutil
import signal
import subprocess
import threading
import time
import traceback
from pathlib import Path

from . import audio, candidates, pipeline
from .candidates import EXIT_BUSY, Guard
from .confidence import load_model
from .said import said
from .tags import read_tags
from .waves import has_wave, make_wave

# where a track is in its analysis when a stage starts: the stems take most of the time
STAGES = {"hash": 0.0, "decode": 0.0, "beats": 0.05, "stems": 0.15, "descriptors": 0.2, "levels": 0.9, "structure": 0.98}
DETECTOR_AT, FINAL_AT, MAP_AT = 0.8, 0.94, 0.96     # where the steps of `analyze` start
# a job has the lowest priority, so other work goes on: a busy processor does not stop it, but too little memory does
GUARD = Guard(max_load=float("inf"))
SPEED_FILE = "speed.json"   # {"seconds": for one track}, as the last job on this computer needed them. The person sees the time before the next one starts


DAMAGED = 3   # the exit code after a DamagedFile


class JobError(Exception):
    """The job cannot be done. The argument tells the person why and what to do."""


class DamagedFile(JobError):
    """No program can read this file, so a second try does not help."""


def tell(**news):
    if news.get("progress"):
        news["progress"] = round(news["progress"], 3)
    print("\n" + json.dumps(news, ensure_ascii=False), flush=True)   # on a line of its own, also after a progress bar without an end


def _reason(error):
    if isinstance(error, subprocess.CalledProcessError):   # ffmpeg
        return said("analysis_damaged_file")
    if isinstance(error, audio.ModelMissing):
        return said("server_analysis_not_set_up")
    if isinstance(error, FileNotFoundError):
        return said("server_file_not_found")
    return f"{type(error).__name__}: {error}"


def _name(path):
    tags = read_tags(path)
    return f"{tags.artist} - {tags.title}" if tags.artist and tags.title else Path(path).stem


def _split_known(files, out_dir):
    """(ids of the files that have an analysis, files that need one)."""
    from .analyze import reuse

    known, new = set(), []
    for i, f in enumerate(files):
        if i % 20 == 0:
            tell(message=said("analysis_looking_for_new", done=i, total=len(files)), progress=None)
        try:
            doc = reuse(f, out_dir)
        except Exception as e:   # the analysis tells what is wrong with the file
            tell(log=said("analysis_log_file", name=f.name, reason=_reason(e)))
            doc = None
        if doc:
            pipeline.update_index(out_dir, doc)
            known.add(doc["track"]["sha256"][:16])
        else:
            new.append(f)
    return known, new


def _remember_speed(out_dir, started, tracks):
    from .analyze import write_atomic

    write_atomic(out_dir / SPEED_FILE, json.dumps({"seconds": round((time.monotonic() - started) / tracks, 1)}))


def _analyze_files(files, out_dir, started, force=False):
    """(ids of the new analyses, names of the files that failed). One broken file does not stop the others. `started`: when the work on these files began."""
    from .analyze import analyze_track
    from .repair import no_longer_old

    ready, failed = set(), []
    for i, f in enumerate(files):
        try:
            name = _name(f)
            stage = lambda s, i=i: tell(progress=DETECTOR_AT * (i + STAGES[s]) / len(files))
            tell(message=said("analysis_track_progress", number=i + 1, total=len(files), name=name), progress=DETECTOR_AT * i / len(files))
            doc, _ = analyze_track(f, out_dir, force=force, on_stage=stage)
            pipeline.update_index(out_dir, doc)
            ready.add(doc["track"]["sha256"][:16])
            no_longer_old(out_dir, doc["track"]["sha256"][:16])
            _remember_speed(out_dir, started, len(ready))
            tell(log=said("analysis_log_track_done", name=name, bpm=round(doc["grid"]["bpm"], 1), count=len(doc["sections"])))
        except Exception as e:
            failed.append(f.name)
            tell(log=said("analysis_log_file_failed", name=f.name, reason=_reason(e)))
    return ready, failed


def _tool(name):
    """The name of a Candidate on the screen. "allin1" is the name of a program."""
    return said("analysis_drop_detector") if name == "dropdetector" else name


def _run_candidate(name, out_dir, start, **which):
    """Runs one Candidate over the tracks without a result. Returns what the person has to know when some still have none, or None."""
    code = candidates.run(out_dir, name, log=lambda line: tell(log=line), guard=GUARD, keep_going=True, **which,
                          on_progress=lambda done, total: tell(message=said("analysis_tool_progress", tool=_tool(name), done=done, total=total), progress=start + (FINAL_AT - start) * done / total))
    if code == EXIT_BUSY:
        return said("analysis_tool_low_memory", tool=_tool(name))
    if code and {f["reason"] for f in candidates.load_failed(candidates.raw_dir(out_dir, name)).values()} == {"memory"}:
        return said("analysis_tool_too_large", tool=_tool(name), limit=GUARD.max_memory_gb)
    return said("analysis_tool_incomplete", tool=_tool(name)) if code else None


def _has_confidence(out_dir):
    return bool((load_model(out_dir) or {}).get("groups"))


def _write_results(out_dir, ids):
    """The final files of these tracks: rules, Candidates and confidence together. A library that had too little to learn from learns now."""
    from .final import write_final

    if not _has_confidence(out_dir):
        pipeline.fit_confidence(out_dir, lambda line: None)
        if _has_confidence(out_dir):
            pipeline.write_finals(out_dir)
            return
    for tid in ids:
        write_final(out_dir, json.loads((out_dir / f"{tid}.json").read_text()))


def _draw_map(out_dir):
    from .soundmap import write_map

    return write_map(out_dir)


def _need_ffmpeg():
    if shutil.which("ffmpeg") is None:
        raise JobError(said("analysis_no_ffmpeg"))


def _complete(out_dir, ready, started):
    """What all new analyses get together: the drops with a second look, the results and their place on the sound map. Returns what the person has to know, or None."""
    note, heard = None, candidates.results(out_dir, "dropdetector")
    if candidates.installed("dropdetector"):
        note = _run_candidate("dropdetector", out_dir, DETECTOR_AT, tracks=ready)
        if ready:
            _remember_speed(out_dir, started, len(ready))
    tell(message=said("analysis_saving_results"), progress=FINAL_AT)
    _write_results(out_dir, ready | (candidates.results(out_dir, "dropdetector") - heard))
    tell(message=said("analysis_drawing_map"), progress=MAP_AT)
    _draw_map(out_dir)
    return note


def _sentences(*parts):
    """The sentences that there are, as one text. None when there is none."""
    text = None
    for part in reversed([part for part in parts if part]):
        text = said("analysis_sentences", first=part, rest=text) if text else part
    return text


def _report(ready, say, failed, note):
    return _sentences(said(say, count=len(ready)) if ready else None, said("analysis_files_failed", count=len(failed)) if failed else None, note)


def analyze(out_dir, folders):
    """The new files in exactly these folders, without the folders inside them: the server knows which ones the person took out."""
    _need_ffmpeg()
    files = pipeline.collect(folders, inside=False)
    if not files:
        raise JobError(said("analysis_no_mp3s"))
    out_dir.mkdir(parents=True, exist_ok=True)
    known, new = _split_known(files, out_dir)
    started = time.monotonic()
    ready, failed = _analyze_files(new, out_dir, started)
    pipeline.add_audio_hashes(out_dir)   # also for the tracks of other folders
    if failed and not ready | known:
        raise JobError(said("analysis_all_failed"))
    return _report(ready, "analysis_new_tracks_ready", failed, _complete(out_dir, ready, started)) or said("analysis_no_new_tracks")


def repair(out_dir, track_ids):
    """New analyses of tracks that have one. The archive keeps each old one, and a track that is ready is not old any more, so a stopped job goes on later."""
    _need_ffmpeg()
    index = pipeline.read_index(out_dir)
    files = [Path(index[track_id]["path"]) for track_id in track_ids if track_id in index]
    started = time.monotonic()
    ready, failed = _analyze_files(files, out_dir, started, force=True)
    if not ready:
        raise JobError(said("analysis_all_failed") if failed else said("analysis_tracks_unknown"))
    return _report(ready, "analysis_tracks_ready", failed, _complete(out_dir, ready, started))


def draw_map(out_dir, folders):
    tell(message=said("analysis_drawing_map"))
    return said("analysis_map_ready", count=len(_draw_map(out_dir)["tracks"]))


def _library_candidate(name):
    def work(out_dir, folders):
        if not candidates.installed(name):
            raise JobError(said("analysis_tool_missing", tool=_tool(name)))
        note = _run_candidate(name, out_dir, 0.0, library=True, retry_failed=True)
        tell(message=said("analysis_saving_results"), progress=FINAL_AT)
        pipeline.write_finals(out_dir)
        if note:
            raise JobError(note)
        index = pipeline.read_index(out_dir)
        return said("analysis_tool_results", tool=_tool(name), done=len(candidates.results(out_dir, name) & index.keys()), total=len(index))
    return work


SEPARATE_COST = 5    # times the work of a track that has a stem file of VirtualDJ


def waves(out_dir, folders):
    """The curves that are missing. First the tracks with stems of VirtualDJ, because they are ready in seconds."""
    _need_ffmpeg()
    index = pipeline.read_index(out_dir)
    missing = [track_id for track_id in index if not has_wave(out_dir, track_id)]
    quick = [track_id for track_id in missing if audio.has_vdj_stems(index[track_id]["path"])]
    slow = [track_id for track_id in missing if track_id not in set(quick)]
    made, failed, done = 0, 0, 0
    while quick or slow:
        separate = not quick
        track_id = (quick or slow).pop(0)
        left = len(quick) + len(slow) + 1
        tell(message=said("analysis_separating_stems" if separate else "analysis_drawing_waveforms", count=left), progress=done / (done + len(quick) + SEPARATE_COST * len(slow) + 1))
        done += SEPARATE_COST if separate else 1
        try:
            if has_wave(out_dir, track_id) or make_wave(out_dir, track_id, index[track_id]["path"], separate):   # the track in the deck can be ready already
                made += 1
            else:
                slow.append(track_id)
        except Exception as e:
            failed += 1
            tell(log=said("analysis_log_waveform_failed", name=index[track_id]["title"], reason=_reason(e)))
    ready = said("analysis_new_waveforms_ready", count=made) if made else None
    return _sentences(ready, said("analysis_files_failed", count=failed) if failed else None) or said("analysis_all_waveforms")


def wave(out_dir, track_ids):
    """The curves of one track, now. Its argument is the id of the track."""
    _need_ffmpeg()
    [track_id] = track_ids
    path = pipeline.read_index(out_dir)[track_id]["path"]
    if not os.access(path, os.R_OK):   # away or locked now, but not damaged
        raise JobError(said("server_file_not_found"))
    try:
        make_wave(out_dir, track_id, path)
    except subprocess.CalledProcessError as e:
        # A program that the system ended has a negative code. That is not a fault of the file.
        raise (DamagedFile if e.returncode > 0 else JobError)(said("analysis_waveform_failed", reason=_reason(e))) from e
    return said("analysis_waveform_ready")


def tune(out_dir, folders):
    tell(message=said("analysis_learning"))
    pipeline.fit_confidence(out_dir, lambda line: tell(log=line))
    tell(message=said("analysis_saving_results"), progress=0.6)
    return said("analysis_answers_applied", count=pipeline.write_finals(out_dir))


def next_round(out_dir, folders):
    number, still_open = pipeline.open_questions(out_dir)
    if still_open:
        raise JobError(said("analysis_round_open", round=number, count=still_open))
    tell(message=said("analysis_selecting_questions"))
    made = pipeline.next_round(out_dir)
    return said("analysis_round_ready", round=made["round"], count=len(made["probes"]))


JOBS = {"analyze": analyze, "repair": repair, "waves": waves, "wave": wave, "map": draw_map, "dropdetector": _library_candidate("dropdetector"),
        "allin1": _library_candidate("allin1"), "tune": tune, "round": next_round}


def _stop_with_parent():
    """Stops this process like Ctrl+C when the process that started it is gone."""
    while os.read(0, 4096):   # not sys.stdin: a thread that waits in it makes the exit of Python fail
        pass
    os.kill(os.getpid(), signal.SIGINT)


def run(name, out_dir, arguments):
    for sig in (signal.SIGINT, signal.SIGTERM):   # both leave through the finally blocks, which end the programs that the job started
        signal.signal(sig, signal.default_int_handler)
    threading.Thread(target=_stop_with_parent, daemon=True).start()
    try:
        tell(message=JOBS[name](out_dir, arguments), progress=1.0)
        return 0
    except KeyboardInterrupt:
        return 1
    except JobError as e:
        tell(message=e.args[0])
        return DAMAGED if isinstance(e, DamagedFile) else 1
    except audio.ModelMissing as e:
        tell(message=_reason(e))
    except Exception:
        traceback.print_exc()
        tell(message=said("analysis_job_failed"))
    return 1
