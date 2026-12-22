"""Per-bar levels and waveform peaks from decoded audio (pure calculations)."""

import numpy as np

SR = 22050              # samples per second of the mix and the stems
STEM_RANGE_DB = 36.0   # stem level 0..1 spans this many dB below the mix's loud bars
MIX_RANGE_DB = 24.0
SILENCE = 0.01         # share of the loudest moment: 40 dB below it


def _rms_db(x):
    return 10 * np.log10(np.mean(np.square(x, dtype=np.float64)) + 1e-12)


def bar_levels(mix, stems, bar_starts, sr):
    """0..1 level per bar for the mix ("loud") and each stem, relative to the mix's loud bars."""
    edges = np.maximum(np.round(np.asarray(bar_starts) * sr).astype(int), 0)   # the first beat can be some ms before the file
    spans = [(a, b) for a, b in zip(edges[:-1], edges[1:]) if b > a]
    mix_db = np.array([_rms_db(mix[a:b]) for a, b in spans])
    ref = np.percentile(mix_db, 95)
    levels = {"loud": np.clip(1 + (mix_db - ref) / MIX_RANGE_DB, 0, 1)}
    for name, x in stems.items():
        db = np.array([_rms_db(x[a:b]) for a, b in spans])
        levels[name] = np.clip(1 + (db - ref) / STEM_RANGE_DB, 0, 1)
    return levels


def peaks(mix, sr, rate=20):
    hop = sr // rate
    n = len(mix) // hop
    frames = np.abs(mix[: n * hop]).reshape(n, hop)
    return np.round(frames.max(axis=1), 3)


def sound_span(mix, sr):
    """(start, end) of the sound in seconds, without the silence around it."""
    heard = np.flatnonzero(np.abs(mix) > SILENCE * np.abs(mix).max(initial=0))
    return (heard[0] / sr, heard[-1] / sr) if len(heard) else (0.0, 0.0)


HOP = 512


def _per_bar(frames, bar_starts, sr):
    """Mean of a frame-rate feature (last axis) within each bar."""
    edges = np.maximum(np.round(np.asarray(bar_starts) * sr / HOP).astype(int), 0)
    n = frames.shape[-1]
    return np.stack([frames[..., min(a, n - 1):max(min(b, n), min(a, n - 1) + 1)].mean(axis=-1)
                     for a, b in zip(edges[:-1], edges[1:])], axis=-1)


def _scale(x):
    """0..1 within the track (5th to 95th percentile), so tracks with different mastering compare."""
    lo, hi = np.percentile(x, [5, 95])
    return np.clip((x - lo) / (hi - lo + 1e-9), 0, 1)


NOISE_HZ = 4000.0      # white-noise risers and sweeps live above this
BEATS_PER_BAR = 4


def mix_descriptors(mix, bar_starts, sr):
    """Per bar, from the mix alone: onsets per beat ("onset_rate"; a snare roll doubles it) and how much noise sits above NOISE_HZ ("noise":
    that band's spectral flatness times its share of the energy, 0..1 within the track; a white-noise riser raises both, an empty band is
    flat but carries no energy)."""
    import librosa

    starts = np.asarray(bar_starts, float)
    onsets = librosa.onset.onset_detect(y=mix, sr=sr, hop_length=HOP, units="time")
    rate = np.histogram(onsets, bins=starts)[0] / BEATS_PER_BAR
    spec = np.abs(librosa.stft(mix, hop_length=HOP))
    high = spec[librosa.fft_frequencies(sr=sr) >= NOISE_HZ]
    share = np.square(high).sum(axis=0) / (np.square(spec).sum(axis=0) + 1e-12)
    noise = _per_bar(librosa.feature.spectral_flatness(S=high)[0] * share, starts, sr)
    return {"onset_rate": np.round(rate, 2).tolist(), "noise": np.round(_scale(noise), 3).tolist()}


def bar_descriptors(mix, stems, bar_starts, sr):
    """Timbre (MFCC), brightness (spectral centroid) and onset density per bar.

    These carry what stem levels miss: risers and filter sweeps raise brightness,
    snare rolls raise onset density, and a change of sound changes the MFCCs.
    """
    import librosa

    mfcc = _per_bar(librosa.feature.mfcc(y=mix, sr=sr, n_mfcc=13, hop_length=HOP), bar_starts, sr).T
    centroid = _per_bar(np.log1p(librosa.feature.spectral_centroid(y=mix, sr=sr, hop_length=HOP)[0]), bar_starts, sr)
    inst = stems.get("instruments", mix)
    inst_centroid = _per_bar(np.log1p(librosa.feature.spectral_centroid(y=inst, sr=sr, hop_length=HOP)[0]), bar_starts, sr)
    onset = _per_bar(librosa.onset.onset_strength(y=mix, sr=sr, hop_length=HOP), bar_starts, sr)
    hihat_onset = _per_bar(librosa.onset.onset_strength(y=stems.get("hihat", mix), sr=sr, hop_length=HOP), bar_starts, sr)
    return {
        "mfcc": np.round(mfcc, 2).tolist(),
        "centroid": np.round(_scale(centroid), 3).tolist(),
        "inst_centroid": np.round(_scale(inst_centroid), 3).tolist(),
        "onset": np.round(_scale(onset), 3).tolist(),
        "hihat_onset": np.round(_scale(hihat_onset), 3).tolist(),
        **mix_descriptors(mix, bar_starts, sr),
    }
