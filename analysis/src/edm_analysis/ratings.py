"""Turn the ratings of whole tracks (ratings.json, from before the Review rounds) into Gold (pure calculations)."""

GRID_MARKS = ("beat", "downbeat")  # reviewer taps that check the grid, not structure events
SECTION_EVENTS = ("drop", "buildup", "breakdown")  # these events are the start of their section


def _effective_sections(rating):
    rows = []
    for s in rating.get("sections", []):
        start = s.get("true_start_bar")
        rows.append({**s, "start": s["start_bar"] if start is None else start,
                     "judged": bool(s.get("verdict") or s.get("added") or (start is not None and start != s["start_bar"]))})
    rows.sort(key=lambda r: r["start"])
    for i, r in enumerate(rows):
        r["end"] = rows[i + 1]["start"] if i + 1 < len(rows) else r["end_bar"]
    return rows


def gold_from_rating(rating):
    """What the reviewer asserted, independent of the analyzer version that was rated.

    Structure events (drop, buildup, breakdown) are the starts of judged sections;
    a relabelled section also says its old label was not there.
    """
    events = {}

    def put(kind, bar, present, strong=False):
        if strong or (kind, bar) not in events:
            events[(kind, bar)] = present

    sections, boundaries = [], []
    for r in _effective_sections(rating):
        if not r["judged"]:
            continue
        label = r.get("correct_label") or r["label"]
        sections.append({"start_bar": r["start"], "end_bar": r["end"], "label": label})
        if r["start"] > 0:
            boundaries.append(r["start"])
        if label in SECTION_EVENTS:
            put(label, r["start"], True, strong=True)
        if r.get("correct_label") and r["label"] in SECTION_EVENTS and r["label"] != label:
            put(r["label"], r["start_bar"], False, strong=True)
    for e in rating.get("events", []):
        if e.get("verdict") == "ok":
            put(e["kind"], e["bar"], True)
        elif e.get("verdict") == "off":
            put(e["kind"], e["bar"] + int(e.get("offset_bars", 0)), True)
        elif e.get("verdict") == "wrong":
            put(e["kind"], e["bar"], False)
    for m in rating.get("missed", []):
        if m["kind"] not in GRID_MARKS:
            put(m["kind"], m["bar"], True)
    return {
        "sections": sections,
        "boundaries": sorted(set(boundaries)),
        "events": [{"kind": k, "bar": b, "present": p} for (k, b), p in sorted(events.items(), key=lambda x: (x[0][1], x[0][0]))],
        "grid": rating.get("grid", {}),
        "beat_marks": sorted(m["time"] for m in rating.get("missed", []) if m["kind"] in GRID_MARKS and "time" in m),
    }


def merge_gold(golds):
    """Combine gold from oldest to newest; a newer judgement replaces older ones it overlaps."""
    events, sections = {}, []
    for g in golds:
        for e in g.get("events", []):
            events[(e["kind"], e["bar"])] = e["present"]
        new = g.get("sections", [])
        keep = [s for s in sections if not any(s["start_bar"] < n["end_bar"] and n["start_bar"] < s["end_bar"] for n in new)]
        sections = sorted(keep + new, key=lambda s: s["start_bar"])
    return {"events": [{"kind": k, "bar": b, "present": p} for (k, b), p in sorted(events.items(), key=lambda x: (x[0][1], x[0][0]))],
            "sections": sections}
