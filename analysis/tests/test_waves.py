"""The fine curves of the stems, and which tracks get them first."""

import json
import struct

import numpy as np
import pytest

from edm_analysis import audio, job, waves
from edm_analysis.features import SR
from edm_analysis.waves import STEMS, has_wave, make_wave

from test_candidates import _doc

IDS = ["a" * 16, "b" * 16, "c" * 16, "d" * 16]
SECONDS = 90


def noise(level, seconds=SECONDS):
    return np.full(int(seconds * SR), level, np.float32)


@pytest.fixture
def library(tmp_path):
    """Four analysed tracks: a and c have a stem file of VirtualDJ, d has one that stops too early, b has none."""
    index = {}
    for track_id in IDS:
        song = tmp_path / f"{track_id}.mp3"
        doc = _doc(track_id)
        doc["track"].update(sha256=track_id * 4, duration=SECONDS)
        (tmp_path / f"{track_id}.json").write_text(json.dumps(doc))
        index[track_id] = {"path": str(song), "title": track_id[0]}
        if track_id != IDS[1]:
            (tmp_path / f"{track_id}.mp3.vdjstems").write_text("stems")
    (tmp_path / "index.json").write_text(json.dumps(index))
    return tmp_path


@pytest.fixture
def asked(monkeypatch):
    """What the sound programs were asked for."""
    asked = []
    monkeypatch.setattr(audio, "_stream_titles", lambda path: ["vocal", "hihat", "bass", "instruments", "kick"])
    monkeypatch.setattr(audio, "decode", lambda path, sr, stream: noise(stream / 10, SECONDS if IDS[3] not in str(path) else 20))
    monkeypatch.setattr(audio, "separate_demucs", lambda path, sr: asked.append(path.split("/")[-1][0]) or audio.Stems({name: noise(0.1) for name in STEMS}, noise(0.1), "htdemucs"))
    return asked


def test_the_file_keeps_the_exact_rate_and_one_scale_for_all_stems(library, asked):
    assert not has_wave(library, IDS[0])
    assert make_wave(library, IDS[0], str(library / f"{IDS[0]}.mp3"))
    assert has_wave(library, IDS[0]) and not asked

    data = (library / "waves" / f"{IDS[0]}.bin").read_bytes()
    mark, version, rate, frames, later, source = struct.unpack("<3sBfIhB", data[:15])
    assert (mark, version, rate, frames, later, source) == (b"MWV", 1, 150.0, SECONDS * 150, -32768, 0)
    curves = np.frombuffer(data[16:], np.uint8).reshape(5, 2, frames)
    # vocal, instruments, bass, kick, hihat: the streams 0, 3, 2, 4, 1 of the file
    assert curves[:, :, 100].tolist() == [[level, level] for level in (0, 191, 128, 255, 64)]


def test_the_job_starts_with_the_quick_tracks_and_goes_on_after_a_stop(library, asked, monkeypatch, capsys):
    made = []
    monkeypatch.setattr(job, "make_wave", lambda out, track_id, path, separate: made.append((track_id[0], separate)) or make_wave(out, track_id, path, separate))
    make_wave(library, IDS[0], str(library / f"{IDS[0]}.mp3"))

    assert job.waves(library, []) == "3 new waveforms are ready."
    assert made == [("c", False), ("d", False), ("b", True), ("d", True)]
    assert asked == ["b", "d"]
    progress = [json.loads(line)["progress"] for line in capsys.readouterr().out.split("\n") if line]
    assert progress[0] == 0 and max(progress) < 1
    assert job.waves(library, []) == "All tracks have a waveform."


def test_one_damaged_file_does_not_stop_the_others(library, asked, monkeypatch, capsys):
    monkeypatch.setattr(waves.audio, "separate_demucs", lambda path, sr: pytest.fail("damaged"))
    monkeypatch.setattr(job, "make_wave", lambda out, track_id, *rest: 1 / 0 if track_id == IDS[1] else True)
    assert job.waves(library, []) == "3 new waveforms are ready. 1 file failed. The log shows why."
    assert "b: Musicky cannot draw this waveform." in capsys.readouterr().out
