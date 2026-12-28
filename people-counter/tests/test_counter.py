from app.counter import LineCounter
from app.dedupe import CrossingGuard
from app.geometry import normalized_side, point_in_polygon
from app.hours import is_open
from app.tracker import IouTracker

LOBBY = {
    "minBoxHeight": 0.08,
    "minBoxWidth": 0.03,
    "hysteresis": 0.025,
    "minTravel": 0.06,
    "minSideFrames": 3,
    "forwardSide": -1,
    "line": {"x1": 0.74, "y1": 0.34, "x2": 0.88, "y2": 0.8},
    "zone": [[0.52, 0.32], [0.995, 0.3], [0.995, 0.95], [0.62, 0.92], [0.5, 0.62]],
    "exclusions": [[[0.0, 0.45], [0.42, 0.42], [0.48, 0.7], [0.62, 0.78], [0.62, 1.0], [0.0, 1.0]]],
}

SCALE = {
    "minBoxHeight": 0.035,
    "minBoxWidth": 0.015,
    "hysteresis": 0.03,
    "minTravel": 0.08,
    "minSideFrames": 4,
    "forwardSide": 1,
    "line": {"x1": 0.5, "y1": 0.18, "x2": 0.5, "y2": 0.86},
    "zone": [[0.08, 0.12], [0.92, 0.12], [0.92, 0.92], [0.08, 0.92]],
    "exclusions": [],
}


def _box(cx, foot_y, height=0.18, width=0.08):
    return [cx - width / 2, foot_y - height, cx + width / 2, foot_y]


def _walk(counter, points, height=0.18):
    tracker = IouTracker()
    line = LineCounter(counter)
    events = []
    for x, y in points:
        tracks = tracker.update([(_box(x, y, height=height), 0.9)])
        events.extend(line.update(tracks))
    return events


def test_lobby_counts_walk_toward_junkyard_door_once():
    path = [(0.62, 0.55)] * 4 + [(0.70, 0.56), (0.78, 0.57), (0.86, 0.58), (0.92, 0.60)] + [(0.93, 0.60)] * 4
    events = _walk(LOBBY, path)
    assert [event["direction"] for event in events] == ["forward"]


def test_lobby_counts_return_separately():
    path = [(0.93, 0.60)] * 4 + [(0.86, 0.58), (0.78, 0.57), (0.70, 0.56), (0.62, 0.55)] + [(0.61, 0.55)] * 4
    events = _walk(LOBBY, path)
    assert [event["direction"] for event in events] == ["reverse"]


def test_staff_behind_counter_are_ignored():
    path = [(0.50, 0.95)] * 8 + [(0.55, 0.92)] * 4
    assert _walk(LOBBY, path) == []


def test_loitering_and_line_jitter_are_ignored():
    path = [(0.80, 0.58), (0.805, 0.58), (0.798, 0.581), (0.802, 0.579)] * 8
    assert _walk(LOBBY, path) == []


def test_scale_counts_each_direction_and_ignores_standing():
    left_to_right = [(0.32, 0.55)] * 5 + [(0.40, 0.55), (0.48, 0.55), (0.56, 0.55), (0.66, 0.55)] + [(0.68, 0.55)] * 5
    right_to_left = [(0.68, 0.55)] * 5 + [(0.60, 0.55), (0.52, 0.55), (0.44, 0.55), (0.34, 0.55)] + [(0.32, 0.55)] * 5
    standing = [(0.50, 0.55), (0.505, 0.55), (0.497, 0.551), (0.501, 0.549)] * 10
    assert [event["direction"] for event in _walk(SCALE, left_to_right, height=0.08)] == ["reverse"]
    assert [event["direction"] for event in _walk(SCALE, right_to_left, height=0.08)] == ["forward"]
    assert _walk(SCALE, standing, height=0.08) == []


def test_small_scale_person_is_kept_when_lobby_minimum_would_drop_them():
    path = [(0.32, 0.55)] * 5 + [(0.42, 0.55), (0.52, 0.55), (0.62, 0.55), (0.70, 0.55)] + [(0.72, 0.55)] * 5
    assert _walk(SCALE, path, height=0.05)
    assert _walk({**LOBBY, "minBoxHeight": 0.08}, path, height=0.05) == []


def test_reconnect_does_not_count_a_person_already_across_the_line():
    tracker = IouTracker()
    line = LineCounter(LOBBY)
    for _ in range(4):
        line.update(tracker.update([(_box(0.92, 0.60), 0.9)]))
    tracker.reset()
    events = []
    for _ in range(6):
        events.extend(line.update(tracker.update([(_box(0.93, 0.60), 0.9)])))
    assert events == []


def test_duplicate_guard_matches_recent_crossing_after_reconnect():
    guard = CrossingGuard()
    recent = [{"direction": "forward", "foot": [0.90, 0.60], "at": "2026-12-28T15:00:00+00:00"}]
    from datetime import datetime, timezone
    now = datetime(2026, 12, 28, 15, 0, 6, tzinfo=timezone.utc)
    assert guard.is_duplicate(recent, "forward", [0.91, 0.61], now)
    assert not guard.is_duplicate(recent, "reverse", [0.91, 0.61], now)


def test_business_hours_and_sunday_closed():
    hours = {
        "mon": {"open": "09:00", "close": "17:00"},
        "tue": {"open": "09:00", "close": "17:00"},
        "wed": {"open": "09:00", "close": "17:00"},
        "thu": {"open": "09:00", "close": "17:00"},
        "fri": {"open": "08:30", "close": "16:30"},
        "sat": {"open": "08:00", "close": "14:30"},
        "sun": None,
    }
    from datetime import datetime
    from zoneinfo import ZoneInfo
    eastern = ZoneInfo("America/New_York")
    assert is_open(hours, "America/New_York", datetime(2026, 12, 28, 10, 0, tzinfo=eastern))
    assert not is_open(hours, "America/New_York", datetime(2026, 12, 28, 8, 0, tzinfo=eastern))
    assert is_open(hours, "America/New_York", datetime(2026, 12, 26, 8, 15, tzinfo=eastern))
    assert not is_open(hours, "America/New_York", datetime(2026, 12, 27, 12, 0, tzinfo=eastern))


def test_zone_and_line_geometry():
    assert point_in_polygon((0.8, 0.6), LOBBY["zone"])
    assert not point_in_polygon((0.2, 0.6), LOBBY["zone"])
    assert normalized_side((0.92, 0.60), LOBBY["line"], 0.025) == LOBBY["forwardSide"]
