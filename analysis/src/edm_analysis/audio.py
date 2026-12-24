"""Decoding and stems. All file and model access lives here."""

import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np

STEMS = ("kick", "hihat", "bass", "instruments", "vocal")


def decode(path, sr, mono=True, stream=None, out=None):
    """Decode with ffmpeg. Returns float32 samples, or writes a WAV when `out` is given."""
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", str(path)]
    if stream is not None:
        cmd += ["-map", f"0:a:{stream}"]
    cmd += ["-ac", "1" if mono else "2", "-ar", str(sr)]
    if out is not None:
        subprocess.run(cmd + ["-y", str(out)], check=True)
        return None
    raw = subprocess.run(cmd + ["-f", "f32le", "-"], check=True, capture_output=True).stdout
    data = np.frombuffer(raw, np.float32)
    return data if mono else data.reshape(-1, 2).T


@dataclass(frozen=True)
class Stems:
    sounds: dict             # samples for each name in STEMS
    drums: np.ndarray        # has the first moment of each kick. The kick of htdemucs is only its low part, which rises 7 to 24 ms later
    source: str              # "vdjstems" or "htdemucs"


def _vdj_stems_file(track):
    """The file that VirtualDJ keeps next to a track, or None. A file that is only in the cloud does not count, because reading it starts a download."""
    path = Path(f"{track}.vdjstems")
    return path if path.exists() and path.stat().st_blocks else None


def has_vdj_stems(track):
    return _vdj_stems_file(track) is not None


def _stream_titles(path):
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream_tags=title", "-of", "json", str(path)],
        check=True, capture_output=True, text=True).stdout
    return [s.get("tags", {}).get("title", "") for s in json.loads(probe)["streams"]]


def load_vdj_stems(track, sr, length):
    """The stems of VirtualDJ, or None: no file, a damaged one, or less than the `length` samples of the track."""
    path = _vdj_stems_file(track)
    if not path:
        return None
    try:
        streams = {title: i for i, title in enumerate(_stream_titles(path)) if title in STEMS}
        with ThreadPoolExecutor() as pool:
            sounds = dict(zip(streams, pool.map(lambda i: decode(path, sr, stream=i), streams.values())))
    except subprocess.CalledProcessError:
        return None
    complete = len(sounds) == len(STEMS) and all(len(x) >= 0.98 * length for x in sounds.values())
    return Stems(sounds, sounds["kick"], "vdjstems") if complete else None


def load_stems(track, sr, length):
    """The stems of a track with `length` samples: from VirtualDJ in some seconds, else from htdemucs in half a minute."""
    return load_vdj_stems(track, sr, length) or separate_demucs(track, sr)


_demucs = None


class ModelMissing(Exception):
    """The model is not on this computer. Only the setup downloads it."""


def demucs_model():
    """htdemucs from the cache. Without the setting, its library asks the internet for a newer one at each start. Without "hf://", it downloads a missing one from an old address."""
    global _demucs
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    from demucs.pretrained import get_model
    from huggingface_hub.errors import LocalEntryNotFoundError

    if _demucs is None:
        try:
            _demucs = get_model("hf://htdemucs").eval()
        except LocalEntryNotFoundError as e:
            raise ModelMissing from e
    return _demucs


def separate_demucs(track, sr):
    """htdemucs, with the drums split into kick and hihat bands."""
    import torch
    from demucs.apply import apply_model
    from scipy.signal import butter, resample_poly, sosfiltfilt

    rate = 44100
    x = decode(track, rate, mono=False)   # first, so a damaged file does not wait for the model
    demucs = demucs_model()
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    with torch.no_grad():
        out = apply_model(demucs.to(device), torch.from_numpy(x.copy())[None].to(device), device=device,
                          split=True, overlap=0.25, progress=False)[0].mean(dim=1).cpu().numpy()
    stems = {name: resample_poly(out[i], sr, rate).astype(np.float32) for i, name in enumerate(demucs.sources)}
    drums = stems.pop("drums")
    stems["kick"] = sosfiltfilt(butter(4, 150, "low", fs=sr, output="sos"), drums).astype(np.float32)
    stems["hihat"] = sosfiltfilt(butter(4, 6000, "high", fs=sr, output="sos"), drums).astype(np.float32)
    stems["instruments"] = stems.pop("other")
    stems["vocal"] = stems.pop("vocals")
    return Stems(stems, drums, "htdemucs")


_beat_model = None
_is_setup = False


def beat_model():
    """beat_this final0 from the cache of torch. Without the check, its library downloads a missing one."""
    global _beat_model
    import torch
    from beat_this.inference import File2Beats

    if _beat_model is None:
        if not _is_setup and not (Path(torch.hub.get_dir()) / "checkpoints" / "beat_this-final0.ckpt").exists():
            raise ModelMissing
        device = "mps" if torch.backends.mps.is_available() else "cpu"
        _beat_model = File2Beats(checkpoint_path="final0", device=device, dbn=False)
    return _beat_model


def load_models():
    """Download and cache every model the analysis uses."""
    global _is_setup
    _is_setup = True
    os.environ["HF_HUB_OFFLINE"] = "0"
    demucs_model()
    beat_model()


def track_beats(wav_path):
    beats, downbeats = beat_model()(str(wav_path))
    return np.asarray(beats), np.asarray(downbeats)
