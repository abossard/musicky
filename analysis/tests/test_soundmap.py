"""The sound map keeps similar tracks together and stays the picture that the person knows."""

import json

import numpy as np
import pytest

from edm_analysis.soundmap import write_map

KINDS = [{"bpm": 87.0, "timbre": -40.0, "vocal": 0.8, "kick": 0.3}, {"bpm": 128.0, "timbre": 40.0, "vocal": 0.1, "kick": 0.9}]


def save(out, n, of=(0, 1), seed=0):
    """n analysed tracks of each kind; the first digit of the id says which kind."""
    rng, bars = np.random.default_rng(seed), 24
    for kind in of:
        k = KINDS[kind]
        for i in range(n):
            tid = f"{kind}{seed:07x}{i:08x}"
            noise = lambda size=bars: rng.normal(0, 0.03, size)
            levels = {name: (0.5 + noise()).tolist() for name in ("loud", "hihat", "bass", "instruments")} | {s: (k[s] + noise()).tolist() for s in ("vocal", "kick")}
            doc = {"track": {"sha256": tid * 4}, "grid": {"bpm": k["bpm"] + rng.normal()}, "sections": [{"label": "drop", "start_bar": 8, "end_bar": 16}],
                   "bars": {"levels": levels, "descriptors": {"mfcc": (k["timbre"] + rng.normal(0, 8, (bars, 13))).tolist(), "onset_rate": [1.0] * bars}}}
            (out / f"{tid}.json").write_text(json.dumps(doc))


def places(result):
    return {tid: np.array(spot) for tid, spot in result["tracks"].items()}


@pytest.mark.parametrize("n", [0, 1, 2, 5, 30])
def test_the_map_works_for_a_library_of_any_size(tmp_path, n):
    save(tmp_path, n, of=[0])
    result = write_map(tmp_path)
    assert result == json.loads((tmp_path / "map.json").read_text())
    assert result["version"] == 2 and len(result["tracks"]) == n and result["sounds"].keys() == result["tracks"].keys()
    assert all(0 <= v <= 1 for spot in result["tracks"].values() for v in spot)
    assert all(len(sound) == 41 and all(isinstance(v, int) and -127 <= v <= 127 for v in sound) for sound in result["sounds"].values())


def test_different_music_is_apart_on_the_map_and_in_the_sounds(tmp_path):
    save(tmp_path, 40)
    result = write_map(tmp_path)
    for spots in (places(result), {tid: np.array(sound) for tid, sound in result["sounds"].items()}):
        for tid, spot in spots.items():
            nearest = min((other for other in spots if other != tid), key=lambda other: np.linalg.norm(spots[other] - spot))
            assert nearest[0] == tid[0]


def test_a_new_analysis_of_a_track_changes_its_sound(tmp_path):
    save(tmp_path, 5)
    before = write_map(tmp_path)
    assert write_map(tmp_path) == before
    [first, *_] = sorted(tmp_path.glob("0*.json"))
    doc = json.loads(first.read_text())
    doc["bars"]["levels"]["vocal"] = [0.0] * 24
    first.write_text(json.dumps(doc))
    after = write_map(tmp_path)
    assert after["sounds"][first.stem] != before["sounds"][first.stem] and after["tracks"].keys() == before["tracks"].keys()


@pytest.mark.parametrize("n,added,far,older", [(40, 0, 0.0, False), (40, 0, 0.0, True), (40, 4, 0.12, False), (40, 4, 0.12, True), (3, 1, 0.5, False)])
def test_the_picture_stays_when_tracks_are_added(tmp_path, n, added, far, older):
    save(tmp_path, n)
    before = write_map(tmp_path)
    if older:   # version 1 had a group for each track and no sounds
        (tmp_path / "map.json").write_text(json.dumps({"version": 1, "tracks": {tid: [*spot, 0] for tid, spot in before["tracks"].items()}, "groups": []}))
    save(tmp_path, added, seed=1)
    after = write_map(tmp_path)
    old, new = places(before), places(after)
    assert len(new) == len(after["sounds"]) == 2 * (n + added)
    assert max(np.linalg.norm(new[tid] - old[tid]) for tid in old) <= far
