"""The fine curves of the stems, and which tracks get them first."""

import json
import struct
import subprocess

import numpy as np
import pytest

from edm_analysis import audio, job, waves
from edm_analysis.features import SR
from edm_analysis.waves import STEMS, has_wave, make_wave
from edm_analysis.said import said


def test_the_curves_are_the_real_sound_at_an_exact_rate(tmp_path, with_stems):
    track = with_stems[0]
    song = track.copy_to(tmp_path)
    (tmp_path / f"{track.id}.json").write_text(json.dumps(track.doc))
    assert not has_wave(tmp_path, track.id)
    assert make_wave(tmp_path, track.id, str(song), separate=False) and has_wave(tmp_path, track.id)

    data = (tmp_path / "waves" / f"{track.id}.bin").read_bytes()
    mark, version, rate, frames, later, source = struct.unpack("<3sBfIhB", data[:15])
    assert (mark, version, rate, source) == (b"MWV", 1, 150.0, 0)
    assert frames / rate == pytest.approx(track.doc["track"]["duration"], abs=0.01) and abs(later) < 500
    curves = np.frombuffer(data[16:], np.uint8).reshape(5, 2, frames).astype(float)
    assert curves.max() == 255
    hop = SR // 150
    for name, (peak, rms) in zip(STEMS, curves):
        sound = np.abs(track.stems.sounds[name])
        n = min(frames, len(sound) // hop)
        assert (rms <= peak + 1).all(), name
        # The last seconds too: a wrong rate runs away from the sound.
        end = slice(n - 60 * 150, n)
        real = sound[:n * hop].reshape(n, hop).max(1)
        if real[end].std() > 0.01:
            assert np.corrcoef(peak[end], real[end])[0, 1] > 0.98, name


@pytest.fixture
def library(tmp_path, with_stems):
    """Four real tracks: the first and the third have a complete stem file, the last one has only a part of it, the second has none."""
    index = {}
    for i, track in enumerate(with_stems[:4]):
        song = track.copy_to(tmp_path, stems=i != 1)
        (tmp_path / f"{track.id}.json").write_text(json.dumps(track.doc))
        index[track.id] = {"path": str(song), "title": str(i)}
    part = tmp_path / f"{with_stems[3].path.name}.vdjstems"
    part.write_bytes(part.read_bytes()[:2_000_000])
    (tmp_path / "index.json").write_text(json.dumps(index))
    return tmp_path


@pytest.fixture
def separated(with_stems, monkeypatch):
    """The tracks that the ML model gets. The real stems of the track come back at once, so the test does not wait for the model."""
    separated = []

    def stems(path, sr):
        i, track = next((i, t) for i, t in enumerate(with_stems) if t.path.name == path.split("/")[-1])
        separated.append(i)
        return audio.Stems(track.stems.sounds, track.stems.drums, "htdemucs")

    monkeypatch.setattr(audio, "separate_demucs", stems)
    return separated


def test_the_job_starts_with_the_quick_tracks_and_goes_on_after_a_stop(library, separated, with_stems, monkeypatch, capsys):
    ids = [track.id for track in with_stems[:4]]
    made = []
    monkeypatch.setattr(job, "make_wave", lambda out, track_id, path, separate: made.append((ids.index(track_id), separate)) or make_wave(out, track_id, path, separate))
    make_wave(library, ids[0], str(library / with_stems[0].path.name))

    assert job.waves(library, []) == said("analysis_new_waveforms_ready", count=3)
    assert (sorted(made[:2]), sorted(made[2:])) == ([(2, False), (3, False)], [(1, True), (3, True)])
    assert sorted(separated) == [1, 3]
    progress = [json.loads(line)["progress"] for line in capsys.readouterr().out.split("\n") if line]
    assert progress[0] == 0 and max(progress) < 1
    assert job.waves(library, []) == said("analysis_all_waveforms")


def test_one_damaged_file_does_not_stop_the_others(library, with_stems, monkeypatch, capsys):
    monkeypatch.setattr(waves.audio, "separate_demucs", lambda path, sr: pytest.fail("damaged"))
    monkeypatch.setattr(job, "make_wave", lambda out, track_id, *rest: 1 / 0 if track_id == with_stems[1].id else True)
    assert job.waves(library, []) == said("analysis_sentences", first=said("analysis_new_waveforms_ready", count=3), rest=said("analysis_files_failed", count=1))
    assert '"analysis_log_waveform_failed", "values": {"name": "1"' in capsys.readouterr().out


@pytest.mark.parametrize("returncode,damaged", [(1, True), (-9, False)])
def test_only_a_file_that_ffmpeg_cannot_read_is_damaged(tmp_path, monkeypatch, returncode, damaged):
    def broken(*args):
        raise subprocess.CalledProcessError(returncode, "ffmpeg")
    monkeypatch.setattr(job, "make_wave", broken)
    (tmp_path / "a.mp3").touch()
    (tmp_path / "index.json").write_text(json.dumps({"a": {"path": str(tmp_path / "a.mp3")}}))
    with pytest.raises(job.JobError) as error:
        job.wave(tmp_path, ["a"])
    assert isinstance(error.value, job.DamagedFile) == damaged


@pytest.mark.parametrize("path,error,say", [
    ("gone.mp3", None, "server_file_not_found"),   # it can be there again later, so it does not count as damaged
    ("a.mp3", audio.ModelMissing, "server_analysis_not_set_up"),
])
def test_a_waveform_that_is_not_possible_now_says_why(tmp_path, monkeypatch, capsys, path, error, say):
    def broken(*args):
        raise error
    monkeypatch.setattr(job, "make_wave", broken)
    monkeypatch.setattr(job.signal, "signal", lambda *args: None)
    monkeypatch.setattr(job, "_stop_with_parent", lambda: None)
    (tmp_path / "a.mp3").touch()
    (tmp_path / "index.json").write_text(json.dumps({"a": {"path": str(tmp_path / path)}}))
    assert job.run("wave", tmp_path, ["a"]) == 1
    assert json.loads(capsys.readouterr().out.strip().split("\n")[-1])["message"]["say"] == say
