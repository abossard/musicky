import os
import subprocess
import sys
from pathlib import Path

import pytest

from edm_analysis import audio, cli


@pytest.mark.parametrize("ffmpeg,code,loaded", [
    ("/opt/homebrew/bin/ffmpeg", 0, True),
    (None, 1, False),
])
def test_setup_checks_ffmpeg_and_caches_models(monkeypatch, capsys, ffmpeg, code, loaded):
    calls = []
    monkeypatch.setattr(cli.shutil, "which", lambda name: ffmpeg if name == "ffmpeg" else None)
    monkeypatch.setattr(audio, "load_models", lambda: calls.append("models"))

    assert cli.main(["setup"]) == code
    assert calls == (["models"] if loaded else [])
    if not loaded:
        assert "ffmpeg" in capsys.readouterr().err


LOAD = """
import socket
asked = []
real = socket.getaddrinfo
socket.getaddrinfo = lambda host, *a, **k: (asked.append(host), real(host, *a, **k))[1]
from edm_analysis import audio
try:
    audio.demucs_model()
    print("loaded", asked)
except audio.ModelMissing:
    print("missing", asked)
"""


@pytest.mark.parametrize("cached", [True, False])
def test_only_the_setup_asks_the_internet_for_a_model(tmp_path, cached):
    models = Path.home() / ".cache" / "huggingface" / "hub"
    if cached and not list(models.glob("models--*HTDemucs")):
        pytest.skip("the setup did not run on this computer")
    env = {k: v for k, v in os.environ.items() if k != "HF_HUB_OFFLINE"} | {"HF_HUB_CACHE": str(models if cached else tmp_path)}
    result = subprocess.run([sys.executable, "-c", LOAD], env=env, capture_output=True, text=True, check=False)
    assert result.stdout.split("\n")[0] == ("loaded []" if cached else "missing []"), result.stderr
