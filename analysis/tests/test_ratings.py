import pytest

from edm_analysis.ratings import gold_from_rating, merge_gold

RATED = {
    "grid": {"beats": "ok", "downbeat": "wrong", "shift_beats": 1, "offset_ms": 0},
    "events": [{"kind": "vocal_in", "bar": 30, "verdict": "ok", "offset_bars": 0},
               {"kind": "vocal_out", "bar": 50, "verdict": "wrong", "offset_bars": 0},
               {"kind": "drop", "bar": 70, "verdict": "ok", "offset_bars": 0}],
    "missed": [{"kind": "beat", "bar": 2, "time": 4.01}, {"kind": "scene", "bar": 44, "time": 82.5}],
    "sections": [
        {"label": "intro", "start_bar": 0, "end_bar": 16, "verdict": "ok", "correct_label": None, "true_start_bar": None},
        {"label": "buildup", "start_bar": 16, "end_bar": 24, "verdict": None, "correct_label": None, "true_start_bar": 20},
        {"label": "drop", "start_bar": 24, "end_bar": 40, "verdict": "ok", "correct_label": None, "true_start_bar": None},
        {"label": "drop", "start_bar": 40, "end_bar": 56, "verdict": "wrong", "correct_label": "breakdown", "true_start_bar": None},
        {"label": "buildup", "start_bar": 48, "end_bar": 56, "verdict": "ok", "correct_label": None, "true_start_bar": None, "added": True},
        {"label": "outro", "start_bar": 56, "end_bar": 64, "verdict": None, "correct_label": None, "true_start_bar": None},
    ],
    "overall": 3,
}


def test_gold_from_rating_ties_structure_events_to_section_starts():
    g = gold_from_rating(RATED)

    # intro ok, buildup boundary moved to 20 (start confirmed by the drag), drop ok, drop->breakdown, added buildup split at 48
    assert g["sections"] == [{"start_bar": 0, "end_bar": 20, "label": "intro"},
                             {"start_bar": 20, "end_bar": 24, "label": "buildup"},  # dragging a start confirms it
                             {"start_bar": 24, "end_bar": 40, "label": "drop"},
                             {"start_bar": 40, "end_bar": 48, "label": "breakdown"},
                             {"start_bar": 48, "end_bar": 56, "label": "buildup"}]
    assert g["boundaries"] == [20, 24, 40, 48]
    assert g["events"] == [{"kind": "buildup", "bar": 20, "present": True},
                           {"kind": "drop", "bar": 24, "present": True},
                           {"kind": "vocal_in", "bar": 30, "present": True},
                           {"kind": "breakdown", "bar": 40, "present": True},
                           {"kind": "drop", "bar": 40, "present": False},
                           {"kind": "scene", "bar": 44, "present": True},
                           {"kind": "buildup", "bar": 48, "present": True},
                           {"kind": "vocal_out", "bar": 50, "present": False},
                           {"kind": "drop", "bar": 70, "present": True}]
    assert g["grid"] == {"beats": "ok", "downbeat": "wrong", "shift_beats": 1, "offset_ms": 0}
    assert g["beat_marks"] == [4.01]


@pytest.mark.parametrize("older,newer,expected_events,expected_sections", [
    pytest.param(
        {"events": [{"kind": "drop", "bar": 24, "present": True}], "sections": [{"start_bar": 0, "end_bar": 16, "label": "intro"}]},
        {"events": [{"kind": "drop", "bar": 24, "present": False}], "sections": [{"start_bar": 8, "end_bar": 24, "label": "buildup"}]},
        [{"kind": "drop", "bar": 24, "present": False}],
        [{"start_bar": 8, "end_bar": 24, "label": "buildup"}],
        id="newer-wins-on-overlap"),
    pytest.param(
        {"events": [{"kind": "drop", "bar": 24, "present": True}], "sections": [{"start_bar": 0, "end_bar": 16, "label": "intro"}]},
        {"events": [{"kind": "buildup", "bar": 16, "present": True}], "sections": [{"start_bar": 16, "end_bar": 24, "label": "buildup"}]},
        [{"kind": "buildup", "bar": 16, "present": True}, {"kind": "drop", "bar": 24, "present": True}],
        [{"start_bar": 0, "end_bar": 16, "label": "intro"}, {"start_bar": 16, "end_bar": 24, "label": "buildup"}],
        id="disjoint-judgements-add-up"),
])
def test_merge_gold(older, newer, expected_events, expected_sections):
    merged = merge_gold([older, newer])

    assert merged["events"] == expected_events
    assert merged["sections"] == expected_sections
