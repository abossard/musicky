import numpy as np
import pytest

from edm_analysis.features import bar_descriptors, bar_levels, sound_span

SR = 22050


def tone(freq, seconds, amp=0.5):
    t = np.arange(int(seconds * SR)) / SR
    return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)


@pytest.mark.parametrize("low,high", [(200.0, 4000.0), (100.0, 2000.0)])
def test_bar_descriptors_track_brightness_and_shape(low, high):
    bar = 2.0
    mix = np.concatenate([tone(low, 4 * bar), tone(high, 4 * bar)])
    stems = {"hihat": np.zeros_like(mix), "instruments": mix.copy()}
    starts = np.arange(9) * bar

    d = bar_descriptors(mix, stems, starts, SR)

    assert np.asarray(d["mfcc"]).shape == (8, 13)
    for key in ("centroid", "inst_centroid", "onset", "hihat_onset"):
        assert len(d[key]) == 8 and all(0.0 <= v <= 1.0 for v in d[key])
    assert np.mean(d["centroid"][4:]) > np.mean(d["centroid"][:4]) + 0.3


def test_bar_descriptors_onset_rises_with_a_snare_roll():
    bar = 2.0
    clicks = np.zeros(int(8 * bar * SR), np.float32)
    for k in range(8):  # notes per bar double every bar: 1, 2, 4, ... like a roll
        n = 2 ** min(k, 5)
        for j in range(n):
            a = int((k * bar + j * bar / n) * SR)
            clicks[a:a + 200] = np.random.default_rng(k * 100 + j).normal(0, 0.5, 200)
    starts = np.arange(9) * bar

    d = bar_descriptors(clicks, {"hihat": clicks, "instruments": np.zeros_like(clicks)}, starts, SR)

    assert d["hihat_onset"][6] > d["hihat_onset"][0]


def clicks_per_bar(counts, bar=2.0):
    """Short noise bursts, counts[k] of them evenly spaced in bar k."""
    x = np.zeros(int(len(counts) * bar * SR), np.float32)
    for k, n in enumerate(counts):
        for j in range(n):
            a = int((k * bar + j * bar / n) * SR)
            x[a:a + 200] = np.random.default_rng(k * 100 + j).normal(0, 0.5, 200)
    return x


@pytest.mark.parametrize("per_bar,per_beat", [(4, 1.0), (8, 2.0), (16, 4.0)])
def test_mix_descriptors_count_onsets_per_beat(per_bar, per_beat):
    from edm_analysis.features import mix_descriptors

    d = mix_descriptors(clicks_per_bar([per_bar] * 4), np.arange(5) * 2.0, SR)

    assert d["onset_rate"][1:3] == pytest.approx([per_beat, per_beat], abs=0.25)


def test_mix_descriptors_noise_rises_with_a_white_noise_riser():
    from edm_analysis.features import mix_descriptors

    noise = np.random.default_rng(1).normal(0, 0.3, int(4 * 2.0 * SR)).astype(np.float32)
    mix = np.concatenate([tone(440.0, 4 * 2.0), noise])

    d = mix_descriptors(mix, np.arange(9) * 2.0, SR)

    assert len(d["noise"]) == 8 and all(0.0 <= v <= 1.0 for v in d["noise"])
    assert np.mean(d["noise"][4:]) > np.mean(d["noise"][:4]) + 0.5


def test_a_first_beat_some_ms_before_the_file_gives_levels():
    mix = tone(200.0, 8.0)
    starts = np.arange(5) * 2.0 - 0.004

    levels = bar_levels(mix, {"bass": mix}, starts, SR)
    descriptors = bar_descriptors(mix, {}, starts, SR)

    assert all(np.isfinite(values).all() and len(values) == 4 for values in (*levels.values(), *descriptors.values()))


def test_the_sound_has_no_silence_around_it():
    mix = np.concatenate([np.zeros(SR), tone(200.0, 3.0), tone(200.0, 1.0, amp=0.001)])
    assert sound_span(mix, SR) == pytest.approx((1.0, 4.0), abs=0.01)
