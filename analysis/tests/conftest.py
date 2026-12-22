"""Real music for all tests that need sound. app/test/fixtures/real-library.ts collects it; the repo holds no music."""

import json
import shutil
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

import numpy as np
import pytest

from edm_analysis import audio
from edm_analysis.features import SR

REAL = Path(__file__).parents[2] / ".work" / "fixtures" / "real"


@dataclass(frozen=True)
class RealTrack:
    path: Path
    doc: dict          # its real analysis

    @property
    def id(self):
        return self.doc["track"]["sha256"][:16]

    @property
    def sections(self):
        return json.loads((REAL / "analysis" / "final" / f"{self.id}.json").read_text())["sections"]

    def _decoded(self, name, decode):
        """The samples from the cache. Decoding all stems of a track on a busy computer takes longer than the test."""
        file = REAL / "decoded" / f"{self.id}-{name}.npy"
        if not file.exists():
            file.parent.mkdir(exist_ok=True)
            np.save(file, decode())
        return np.load(file)

    @cached_property
    def mix(self):
        return self._decoded("mix", lambda: audio.decode(self.path, SR))

    @cached_property
    def stems(self):
        read = lambda name: self._decoded(name, lambda: self._stem_file.sounds[name])
        return audio.Stems({name: read(name) for name in audio.STEMS}, read("kick"), "vdjstems")

    @cached_property
    def _stem_file(self):
        return audio.load_vdj_stems(self.path, SR, len(self.mix))

    @cached_property
    def sound(self):
        """The MP3 without its tag. 600 KB, about 15 seconds."""
        data = self.path.read_bytes()
        size = sum((b & 0x7F) << shift for b, shift in zip(data[6:10], (21, 14, 7, 0)))
        return data[size + 10:][:600_000]

    def bars(self, label):
        """The bars of all sections with this label."""
        last = len(self.doc["bars"]["start"])
        return [bar for s in self.sections if s["label"] == label for bar in range(s["start_bar"], min(s["end_bar"], last))]

    def copy_to(self, folder, stems=True):
        """A writable copy of the file, with its stem file."""
        for file in [self.path, Path(f"{self.path}.vdjstems")][:1 + stems]:
            if file.exists():
                shutil.copy2(file, folder)
        return Path(folder) / self.path.name


@pytest.fixture(scope="session")
def real():
    """The real tracks, the shortest first."""
    if not (REAL / "ready").exists():
        pytest.skip("There is no real music here. Run a browser test one time: it collects the real tracks.")
    index = json.loads((REAL / "analysis" / "index.json").read_text())
    tracks = [RealTrack(Path(entry["path"]), json.loads((REAL / "analysis" / f"{track_id}.json").read_text())) for track_id, entry in index.items()]
    return sorted(tracks, key=lambda t: t.doc["track"]["duration"])


@pytest.fixture(scope="session")
def with_stems(real):
    """Real tracks with a complete stem file of VirtualDJ, a drop and a breakdown."""
    return [t for t in real if t.doc["analyzer"]["stems"] == "vdjstems" and t.bars("drop") and t.bars("breakdown")]


def mean(values, bars):
    return float(np.mean([values[bar] for bar in bars if bar < len(values)]))
