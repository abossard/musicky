import numpy as np
import pytest

from edm_analysis.grid import fit_grid, kicks_after

FRAME = 0.02  # Beat This reports times on a 50 fps frame grid


def synth_beats(bpm, start, n, phase, drop=(), extra=(), seed=0):
    rng = np.random.default_rng(seed)
    period = 60.0 / bpm
    idx = np.arange(n)
    times = start + idx * period + rng.normal(0, 0.004, n)
    times = np.round(times / FRAME) * FRAME
    keep = np.ones(n, bool)
    for a, b in drop:
        keep[a:b] = False
    beats = np.sort(np.concatenate([times[keep], np.asarray(extra, float)]))
    downbeats = times[keep & (idx % 4 == phase)]
    true_grid = start + idx * period
    return beats, downbeats, true_grid


@pytest.mark.parametrize(
    "bpm,start,phase,drop,extra",
    [
        (128.0, 0.31, 0, (), ()),
        (122.0, 1.07, 2, (), ()),
        (140.0, 0.05, 1, ((200, 260),), ()),          # breakdown without detected beats
        (174.0, 0.40, 3, ((10, 30), (500, 540)), ()),
        (126.0, 0.55, 0, (), (33.333, 77.777, 120.01)),  # spurious detections
    ],
)
def test_fit_grid_recovers_tempo_phase_and_beat_times(bpm, start, phase, drop, extra):
    beats, downbeats, true_grid = synth_beats(bpm, start, 800, phase, drop, extra)

    grid = fit_grid(beats, downbeats)

    assert grid.bpm == pytest.approx(bpm, abs=0.05)
    first_downbeat = true_grid[phase]
    assert grid.downbeats[0] == pytest.approx(first_downbeat, abs=0.01)
    assert np.max(np.abs(grid.beats - true_grid[: len(grid.beats)])) < 0.01
    assert grid.confidence > 0.8


def test_fit_grid_reports_low_confidence_for_unsteady_tempo():
    t1 = np.arange(0, 60, 60 / 120)
    t2 = t1[-1] + np.arange(1, 120) * 60 / 140
    beats = np.concatenate([t1, t2])

    grid = fit_grid(beats, beats[::4])

    assert grid.confidence < 0.6


@pytest.mark.parametrize(
    "bpm,intro_beats,offbeat_run",
    [
        (123.0, 23, None),          # intro on a different phase, then a gap (ADAPT - Dawn)
        (128.0, 40, None),
        (126.0, 0, (300, 340)),     # tracker on the off-beats for a stretch, then back
        (124.0, 16, (200, 232)),
    ],
)
def test_fit_grid_follows_the_main_grid_across_a_phase_jump(bpm, intro_beats, offbeat_run):
    beats, downbeats, true_grid = synth_beats(bpm, 12.32, 520, 0)
    period = 60.0 / bpm
    if offbeat_run:
        a, b = offbeat_run
        beats = np.concatenate([beats[:a], beats[a:b] + period / 2, beats[b:]])
    intro = 0.38 + np.arange(intro_beats) * period  # half a beat off the main grid, ends before it
    beats = np.concatenate([intro, beats])

    grid = fit_grid(beats, downbeats)

    assert grid.bpm == pytest.approx(bpm, abs=0.05)
    assert grid.beats[-1] == pytest.approx(true_grid[-1], abs=0.01)
    assert np.max(np.abs(grid.beats - true_grid[np.round((grid.beats - 12.32) / period).astype(int)])) < 0.01
    assert grid.confidence > 0.8


def test_a_beat_too_many_in_a_breakdown_does_not_change_the_tempo():
    """In a breakdown the tracker counts 26 beats where there are 25, so all later beats have the wrong number."""
    beats, downbeats, _ = synth_beats(125.0, 0.5, 700, 0, drop=((300, 325),), extra=0.5 + 0.48 * (299 + np.arange(1, 26) * 26 / 26.96))

    grid = fit_grid(beats, downbeats)

    assert grid.bpm == pytest.approx(125.0, abs=0.02)
    assert grid.confidence > 0.9


@pytest.mark.parametrize("sound,first,last", [((np.inf, -np.inf), 20.0, 219.5), ((0.0, 400.2), 0.0, 400.0), ((21.0, 200.0), 20.0, 219.5)])
def test_the_grid_covers_the_sound_where_the_tracker_hears_no_beat(sound, first, last):
    beats = 20.0 + np.arange(400) * 0.5

    grid = fit_grid(beats, beats[::4], *sound)

    assert (grid.beats[0], grid.beats[-1]) == pytest.approx((first, last), abs=0.01)
    assert grid.downbeats[0] == pytest.approx(first, abs=0.01)
    assert grid.confidence == 1.0


@pytest.mark.parametrize("later,share,expected", [(-0.013, 1.0, -0.013), (0.0, 1.0, 0.0), (0.021, 0.5, 0.021), (-0.09, 1.0, None), (0.0, 0.05, None)])
def test_the_kicks_say_how_exact_the_beats_are(later, share, expected):
    """`share` of the beats have a kick. Kicks far from the beats are not on the beats, and some kicks are not enough."""
    sr, period, first = 22050, 0.48, 1.0
    kick = np.zeros(int(200 * sr), np.float32)
    t = np.arange(int(0.2 * sr)) / sr
    hit = np.sin(2 * np.pi * 55 * t) * np.exp(-20 * t)
    for beat in np.arange(0, 400, round(1 / share)):
        start = int((first + beat * period + later) * sr)
        kick[start:start + len(hit)] = hit

    found = kicks_after(kick, sr, period, first)

    assert found == (None if expected is None else pytest.approx(expected, abs=0.003))
