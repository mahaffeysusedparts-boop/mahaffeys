import time
from datetime import datetime, timezone

import numpy as np

from app.pipeline import CameraPipeline
from app.store import CountStore


class FakeDetector:
    def __init__(self, boxes):
        self.boxes = boxes
        self.calls = 0

    def detect(self, _frame, crop=None):
        index = min(self.calls, len(self.boxes) - 1)
        self.calls += 1
        box = self.boxes[index]
        return [] if box is None else [(box, 0.9)]


def _box(cx, foot_y):
    return [cx - 0.04, foot_y - 0.18, cx + 0.04, foot_y]


def test_dropout_records_gap_and_does_not_double_count(tmp_path):
    store = CountStore(str(tmp_path))
    frames = {"n": 0}

    def reader(_url, _stream, _fps, stall_seconds=8.0, **_kwargs):
        frames["n"] += 1
        if frames["n"] == 1:
            for _ in range(18):
                yield np.zeros((48, 64, 3), dtype=np.uint8)
            raise RuntimeError("Stream died mid-stream, fetching fresh token to recover")
        for _ in range(18):
            yield np.zeros((48, 64, 3), dtype=np.uint8)
        time.sleep(0.05)
        while True:
            time.sleep(0.05)
            yield np.zeros((48, 64, 3), dtype=np.uint8)

    walk = [_box(0.58, 0.60)] * 12 + [_box(0.64, 0.64), _box(0.70, 0.68), _box(0.75, 0.715)] + [_box(0.765, 0.72)] * 20
    detector = FakeDetector(walk + walk)
    counter = {
        "id": "lobby",
        "name": "Lobby junkyard door",
        "stream": "i-lobby",
        "displayName": "I-Lobby",
        "forwardLabel": "Into junkyard",
        "reverseLabel": "Back from junkyard",
        "forwardSide": -1,
        "minBoxHeight": 0.08,
        "minBoxWidth": 0.03,
        "hysteresis": 0.025,
        "minTravel": 0.06,
        "minSideFrames": 3,
        "line": {"x1": 0.68, "y1": 0.64, "x2": 0.74, "y2": 0.78},
        "zone": [[0.52, 0.50], [0.67, 0.46], [0.78, 0.56], [0.785, 0.74], [0.75, 0.81], [0.63, 0.83], [0.52, 0.70]],
        "exclusions": [],
    }
    shared = {
        "timezone": "America/New_York",
        "fps": 6,
        "hours": {day: {"open": "00:00", "close": "23:59"} for day in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")},
    }
    pipeline = CameraPipeline(counter, shared, detector, store, "http://go2rtc:1984", frame_reader=reader)
    pipeline.start()
    deadline = time.time() + 4
    while time.time() < deadline and pipeline.reconnects < 1:
        time.sleep(0.05)
    time.sleep(0.4)
    pipeline.stop()
    snap = pipeline.snapshot()
    day = store.day("lobby", snap["today"]["date"])
    assert pipeline.reconnects >= 1
    assert day["forward"] <= 1
    assert day["gaps"] or day.get("openGap") or snap["today"]["incomplete"]


def test_one_camera_failure_does_not_stop_the_other(tmp_path):
    store = CountStore(str(tmp_path))

    def reader(_url, stream, _fps, stall_seconds=8.0, **_kwargs):
        if stream == "h-shed":
            raise RuntimeError("Camera has not yet dialed in")
        while True:
            yield np.zeros((48, 64, 3), dtype=np.uint8)

    shared = {
        "timezone": "UTC",
        "fps": 6,
        "hours": {day: {"open": "00:00", "close": "23:59"} for day in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")},
    }
    lobby = {
        "id": "lobby", "name": "Lobby", "stream": "i-lobby", "displayName": "I-Lobby",
        "forwardSide": -1, "minBoxHeight": 0.08, "minBoxWidth": 0.03, "hysteresis": 0.025,
        "minTravel": 0.06, "minSideFrames": 3,
        "line": {"x1": 0.68, "y1": 0.64, "x2": 0.74, "y2": 0.78},
        "zone": [[0.52, 0.50], [0.67, 0.46], [0.78, 0.56], [0.785, 0.74], [0.75, 0.81], [0.63, 0.83], [0.52, 0.70]],
        "exclusions": [],
    }
    scale = {**lobby, "id": "scale", "name": "Scale", "stream": "h-shed", "displayName": "H-Shed"}
    detector = FakeDetector([None])
    lobby_pipe = CameraPipeline(lobby, shared, detector, store, "http://go2rtc:1984", frame_reader=reader)
    scale_pipe = CameraPipeline(scale, shared, detector, store, "http://go2rtc:1984", frame_reader=reader)
    lobby_pipe.start()
    scale_pipe.start()
    deadline = time.time() + 3
    while time.time() < deadline and (lobby_pipe.status != "running" or scale_pipe.status != "down"):
        time.sleep(0.05)
    lobby_pipe.stop()
    scale_pipe.stop()
    assert lobby_pipe.status == "running"
    assert scale_pipe.status == "down"
    assert "dialed in" in scale_pipe.last_error
    scale_day = store.day("scale", scale_pipe.snapshot()["today"]["date"])
    assert scale_day.get("openGap") or scale_day.get("gaps")
