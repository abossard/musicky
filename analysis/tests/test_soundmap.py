"""The sound map keeps similar tracks together and stays the picture that the person knows."""

import json

import numpy as np
import pytest

from edm_analysis.soundmap import WORDS, group_names, write_map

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
    return {tid: np.array(spot[:2]) for tid, spot in result["tracks"].items()}


@pytest.mark.parametrize("n", [0, 1, 2, 5, 30])
def test_the_map_works_for_a_library_of_any_size(tmp_path, n):
    save(tmp_path, n, of=[0])
    result = write_map(tmp_path)
    assert result == json.loads((tmp_path / "map.json").read_text())
    assert len(result["tracks"]) == n
    assert all(0 <= v <= 1 for x, y, _ in result["tracks"].values() for v in (x, y))
    assert {spot[2] for spot in result["tracks"].values()} == {g["id"] for g in result["groups"]}
    assert len({g["name"] for g in result["groups"]}) == len(result["groups"])


def test_different_music_is_apart_and_gets_names_that_say_how(tmp_path):
    save(tmp_path, 40)
    result = write_map(tmp_path)
    spots = places(result)
    for tid, spot in spots.items():
        nearest = min((other for other in spots if other != tid), key=lambda other: np.linalg.norm(spots[other] - spot))
        assert nearest[0] == tid[0]
    kinds = {g["id"]: {tid[0] for tid, t in result["tracks"].items() if t[2] == g["id"]} for g in result["groups"]}
    assert all(len(kind) == 1 for kind in kinds.values())
    slow = next(g for g in result["groups"] if kinds[g["id"]] == {"0"})
    assert {"slow tempo", "many vocals"} & set(slow["words"]) and len(slow["name"].split(", ")) == 2


@pytest.mark.parametrize("n,added,far", [(40, 0, 0.0), (40, 4, 0.12), (3, 1, 0.5)])
def test_the_picture_stays_when_tracks_are_added(tmp_path, n, added, far):
    save(tmp_path, n)
    before = write_map(tmp_path)
    save(tmp_path, added, seed=1)
    after = write_map(tmp_path)
    old, new = places(before), places(after)
    assert len(new) == 2 * (n + added)
    assert max(np.linalg.norm(new[tid] - old[tid]) for tid in old) <= far
    was, now = ({g["id"]: g["name"] for g in result["groups"]} for result in (before, after))
    assert was.items() <= now.items()
    assert all(after["tracks"][tid][2] in {before["tracks"][tid][2], *(now.keys() - was.keys())} for tid in old)


def test_the_only_group_gets_a_real_name_when_a_second_one_comes(tmp_path):
    save(tmp_path, 8)
    assert [g["name"] for g in write_map(tmp_path)["groups"]] == ["All tracks"]
    save(tmp_path, 15, seed=1)
    assert "All tracks" not in [g["name"] for g in write_map(tmp_path)["groups"]]


def test_a_new_group_never_gets_the_id_of_a_group_that_is_gone(tmp_path):
    save(tmp_path, 40)
    gone = {spot[2] for tid, spot in write_map(tmp_path)["tracks"].items() if tid[0] == "1"}
    for f in tmp_path.glob("1*.json"):
        f.unlink()
    save(tmp_path, 1, of=[0], seed=1)
    ids = {g["id"] for g in write_map(tmp_path)["groups"]}
    assert len(ids) == 2 and ids.isdisjoint(gone)


def test_two_groups_never_have_the_same_name():
    same = np.linspace(2, 1, len(WORDS))
    names = [name for name, _ in group_names({g: same * (1 - g / 10) for g in range(4)}, taken=["Strong kick, fast tempo"]).values()]
    assert len({frozenset(name.lower().split(", ")) for name in [*names, "Strong kick, fast tempo"]}) == 5
