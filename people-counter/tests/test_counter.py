import json
from pathlib import Path

from app.counter import LineCounter
from app.dedupe import CrossingGuard
from app.geometry import normalized_side, point_in_polygon
from app.hours import is_open
from app.tracker import IouTracker

DEFAULTS = json.loads(Path(__file__).resolve().parents[1].joinpath("defaults.json").read_text())
LOBBY = next(counter for counter in DEFAULTS["counters"] if counter["id"] == "lobby")

SCALE = next(counter for counter in DEFAULTS["counters"] if counter["id"] == "scale")


def _box(cx, foot_y, height=0.18, width=0.08):
    return [cx - width / 2, foot_y - height, cx + width / 2, foot_y]


def _walk(counter, points, height=0.18, width=0.08):
    tracker = IouTracker(max_distance=float(counter.get("trackerMaxDistance", 0.12)))
    line = LineCounter(counter)
    events = []
    for x, y in points:
        tracks = tracker.update([(_box(x, y, height=height, width=width), 0.9)])
        events.extend(line.update(tracks))
    return events


def _lobby_doorway_path():
    # Customer floor past the tires and the near end of the counter, then the doorway threshold.
    approach = [(0.58, 0.60)] * 4
    walk = [(0.62, 0.62), (0.66, 0.65), (0.69, 0.68), (0.72, 0.70), (0.75, 0.715), (0.765, 0.72)]
    doorway = [(0.765, 0.72)] * 4
    return approach + walk + doorway


def test_lobby_counts_walk_toward_junkyard_door_once():
    events = _walk(LOBBY, _lobby_doorway_path())
    assert [event["direction"] for event in events] == ["forward"]


def test_lobby_counts_return_separately():
    events = _walk(LOBBY, list(reversed(_lobby_doorway_path())))
    assert [event["direction"] for event in events] == ["reverse"]


def test_lobby_doorway_path_stays_on_the_customer_floor_in_front_of_the_door():
    path = _lobby_doorway_path()
    assert path[0][0] < LOBBY["line"]["x1"]
    assert path[-1][0] <= 0.77
    assert path[-1][1] >= 0.71
    for point in path:
        assert point_in_polygon(point, LOBBY["zone"])
        assert not any(point_in_polygon(point, exclusion) for exclusion in LOBBY["exclusions"])
    assert normalized_side(path[-1], LOBBY["line"], LOBBY["hysteresis"]) == LOBBY["forwardSide"]


def test_staff_behind_counter_are_ignored():
    path = [(0.50, 0.95)] * 8 + [(0.55, 0.92)] * 4
    assert _walk(LOBBY, path) == []


def test_loitering_and_line_jitter_are_ignored():
    path = [(0.71, 0.71), (0.712, 0.71), (0.708, 0.711), (0.711, 0.709)] * 8
    assert _walk(LOBBY, path) == []


def _scale_deck_path():
    # Walk along the raised deck from the far ramp toward the camera.
    far = [(0.52, 0.24)] * 4
    walk = [(0.52, 0.26), (0.52, 0.28), (0.52, 0.30), (0.52, 0.32), (0.52, 0.34)]
    near = [(0.52, 0.36)] * 4
    return far + walk + near


def test_scale_counts_each_direction_and_ignores_standing():
    toward_camera = _scale_deck_path()
    away_from_camera = list(reversed(toward_camera))
    standing = [(0.52, 0.30), (0.521, 0.300), (0.519, 0.301), (0.520, 0.299)] * 10
    assert [event["direction"] for event in _walk(SCALE, toward_camera, height=0.045, width=0.016)] == ["forward"]
    assert [event["direction"] for event in _walk(SCALE, away_from_camera, height=0.045, width=0.016)] == ["reverse"]
    assert _walk(SCALE, standing, height=0.045, width=0.016) == []
    for point in toward_camera:
        assert point_in_polygon(point, SCALE["zone"])


def test_small_scale_person_is_kept_when_lobby_minimum_would_drop_them():
    path = _scale_deck_path()
    assert _walk(SCALE, path, height=0.045, width=0.016)
    assert _walk({**LOBBY, "minBoxHeight": 0.08}, path, height=0.045, width=0.016) == []


def test_reconnect_does_not_count_a_person_already_across_the_line():
    tracker = IouTracker()
    line = LineCounter(LOBBY)
    for _ in range(4):
        line.update(tracker.update([(_box(0.765, 0.72), 0.9)]))
    tracker.reset()
    events = []
    for _ in range(6):
        events.extend(line.update(tracker.update([(_box(0.765, 0.72), 0.9)])))
    assert events == []


def test_duplicate_guard_matches_recent_crossing_after_reconnect():
    guard = CrossingGuard(radius=LOBBY["duplicateRadius"])
    recent = [{"direction": "forward", "foot": [0.76, 0.72], "at": "2026-12-28T15:00:00+00:00", "consumed": False}]
    from datetime import datetime, timezone
    now = datetime(2026, 12, 28, 15, 0, 6, tzinfo=timezone.utc)
    assert guard.is_duplicate(recent, "forward", [0.765, 0.72], now)
    assert recent[0]["consumed"] is True
    assert not guard.is_duplicate(recent, "forward", [0.766, 0.721], now)
    recent = [{"direction": "forward", "foot": [0.76, 0.72], "at": "2026-12-28T15:00:00+00:00", "consumed": False}]
    assert not guard.is_duplicate(recent, "reverse", [0.765, 0.72], now)


def _shift_path(path, dx):
    return [(x + dx, y) for x, y in path]


def _walk_group(counter, paths, height=0.18, width=0.08):
    tracker = IouTracker(max_distance=float(counter.get("trackerMaxDistance", 0.12)))
    line = LineCounter(counter)
    events = []
    frames = max(len(path) for path in paths)
    for index in range(frames):
        detections = []
        for path in paths:
            x, y = path[min(index, len(path) - 1)]
            detections.append((_box(x, y, height=height, width=width), 0.9))
        events.extend(line.update(tracker.update(detections)))
    return events


def test_lobby_counts_two_and_three_people_crossing_together():
    pair = [_lobby_doorway_path(), _shift_path(_lobby_doorway_path(), 0.03)]
    trio = pair + [_shift_path(_lobby_doorway_path(), -0.03)]
    assert [event["direction"] for event in _walk_group(LOBBY, pair)].count("forward") == 2
    assert [event["direction"] for event in _walk_group(LOBBY, trio)].count("forward") == 3


def test_scale_counts_two_and_three_people_crossing_together():
    pair = [_scale_deck_path(), _shift_path(_scale_deck_path(), 0.03)]
    trio = pair + [_shift_path(_scale_deck_path(), -0.03)]
    assert [event["direction"] for event in _walk_group(SCALE, pair, height=0.045, width=0.016)].count("forward") == 2
    assert [event["direction"] for event in _walk_group(SCALE, trio, height=0.045, width=0.016)].count("forward") == 3


def test_people_following_a_few_seconds_apart_are_counted_separately():
    first = _lobby_doorway_path()
    second = [(0.58, 0.60)] * 18 + _lobby_doorway_path()
    events = _walk_group(LOBBY, [first, second])
    assert [event["direction"] for event in events].count("forward") == 2
    scale_first = _scale_deck_path()
    scale_second = [(0.52, 0.24)] * 18 + _scale_deck_path()
    scale_events = _walk_group(SCALE, [scale_first, scale_second], height=0.045, width=0.016)
    assert [event["direction"] for event in scale_events].count("forward") == 2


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
    assert point_in_polygon((0.70, 0.68), LOBBY["zone"])
    assert not point_in_polygon((0.2, 0.6), LOBBY["zone"])
    assert not point_in_polygon((0.88, 0.80), LOBBY["zone"])
    assert normalized_side((0.765, 0.72), LOBBY["line"], LOBBY["hysteresis"]) == LOBBY["forwardSide"]
