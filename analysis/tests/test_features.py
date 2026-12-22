"""The measured values of each bar, on real tracks."""

import numpy as np
import pytest
from scipy.signal import butter, sosfilt

from conftest import mean
from edm_analysis.features import SR, bar_descriptors, bar_levels, mix_descriptors, sound_span


def test_the_levels_are_those_of_the_real_analysis(with_stems):
    for track in with_stems[:2]:
        starts = np.asarray(track.doc["bars"]["start"])
        levels = bar_levels(track.mix, track.stems.sounds, np.append(starts, 2 * starts[-1] - starts[-2]), SR)
        for name, stored in track.doc["bars"]["levels"].items():
            assert np.abs(np.asarray(levels[name][1:-1]) - np.asarray(stored[1:-1])).mean() < 0.02, name


def test_a_drop_has_more_kick_and_bass_than_a_breakdown(with_stems):
    """The labels are from the analysis, so single tracks can be wrong. Nearly all must be right."""
    right = {name: [mean(t.doc["bars"]["levels"][name], t.bars("drop")) > mean(t.doc["bars"]["levels"][name], t.bars("breakdown")) for t in with_stems] for name in ("kick", "bass", "loud")}
    assert all(np.mean(tracks) >= 0.8 for tracks in right.values()), {name: np.mean(tracks) for name, tracks in right.items()}


@pytest.fixture(scope="module")
def opened(with_stems):
    """8 bars of a real drop, first behind a low-pass filter, then open, as a DJ opens the filter: (sound, bar starts, seconds of a beat)."""
    track = with_stems[0]
    first, period = track.bars("drop")[0], track.doc["grid"]["period"]
    start = track.doc["bars"]["start"][first]
    drop = track.mix[int(start * SR):int((start + 32 * period) * SR)]
    dark = sosfilt(butter(4, 300, "low", fs=SR, output="sos"), drop).astype(np.float32)
    return np.concatenate([dark, drop]), np.arange(17) * 4 * period


def test_an_open_filter_is_brighter_and_has_more_noise(opened):
    mix, starts = opened
    d = bar_descriptors(mix, {"hihat": mix, "instruments": mix}, starts, SR)
    assert np.asarray(d["mfcc"]).shape == (16, 13)
    for key in ("centroid", "inst_centroid", "onset", "hihat_onset", "noise"):
        assert len(d[key]) == 16 and all(0.0 <= v <= 1.0 for v in d[key]), key
    for key in ("centroid", "inst_centroid", "noise"):
        assert np.mean(d[key][8:]) > np.mean(d[key][:8]) + 0.2, key


def test_the_kick_starts_more_often_in_a_drop_than_in_a_breakdown(with_stems):
    for track in with_stems[:3]:
        starts = np.asarray(track.doc["bars"]["start"])
        rate = mix_descriptors(track.stems.sounds["kick"], np.append(starts, 2 * starts[-1] - starts[-2]), SR)["onset_rate"]
        drop, breakdown = mean(rate, track.bars("drop")), mean(rate, track.bars("breakdown"))
        assert 1 < drop < 5 and drop > breakdown + 0.1, (track.id, drop, breakdown)


def test_a_first_beat_some_ms_before_the_file_gives_levels(with_stems):
    track = with_stems[0]
    bar = 4 * track.doc["grid"]["period"]
    mix, starts = track.mix[:int(4 * bar * SR)], np.arange(5) * bar - 0.004
    levels, descriptors = bar_levels(mix, {"bass": mix}, starts, SR), bar_descriptors(mix, {}, starts, SR)
    assert all(np.isfinite(values).all() and len(values) == 4 for values in (*levels.values(), *descriptors.values()))


def test_the_sound_has_no_silence_around_it(with_stems):
    track = with_stems[0]
    start = track.doc["bars"]["start"][track.bars("drop")[0]]
    drop = track.mix[int(start * SR):int((start + 8) * SR)]
    assert sound_span(np.concatenate([np.zeros(SR), drop, drop[:SR] * 0.001]), SR) == pytest.approx((1.0, 9.0), abs=0.15)
