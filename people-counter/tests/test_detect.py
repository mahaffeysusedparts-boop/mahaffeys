import os
from pathlib import Path

import cv2
import pytest

MODEL = os.environ.get("PEOPLE_COUNTER_MODEL", "/tmp/people-counter-assets/yolox_tiny.onnx")
CLIP = Path("/tmp/people-counter-assets/people-detection.mp4")
LOBBY = Path("/home/ubuntu/.cursor/projects/agent-repos-mahaffeys/assets/i-lobby.jpg")
HSHED = Path("/home/ubuntu/.cursor/projects/agent-repos-mahaffeys/assets/h-shed-2.jpg")


@pytest.mark.skipif(not Path(MODEL).exists(), reason="YOLOX model is not downloaded")
def test_detects_people_on_public_sample_clip():
    from app.detector import PersonDetector

    detector = PersonDetector(MODEL, score_threshold=0.35)
    capture = cv2.VideoCapture(str(CLIP))
    found = 0
    frames = 0
    while frames < 40:
        ok, frame = capture.read()
        if not ok:
            break
        frames += 1
        found = max(found, len(detector.detect(frame)))
    capture.release()
    assert frames > 10
    assert found >= 1


@pytest.mark.skipif(not Path(MODEL).exists() or not LOBBY.exists(), reason="lobby frame or model missing")
def test_lobby_staff_detection_is_outside_default_zone():
    from app.detector import PersonDetector
    from app.geometry import foot_point, point_in_polygon
    import json

    defaults = json.loads(Path(__file__).resolve().parents[1].joinpath("defaults.json").read_text())
    lobby = next(counter for counter in defaults["counters"] if counter["id"] == "lobby")
    detector = PersonDetector(MODEL, score_threshold=0.4)
    frame = cv2.imread(str(LOBBY))
    detections = detector.detect(frame)
    assert detections
    countable = []
    for box, _score in detections:
        foot = foot_point(box)
        if point_in_polygon(foot, lobby["zone"]) and not any(point_in_polygon(foot, exclusion) for exclusion in lobby["exclusions"]):
            countable.append(box)
    assert countable == []


@pytest.mark.skipif(not Path(MODEL).exists() or not HSHED.exists(), reason="H-Shed frame or model missing")
def test_hshed_crop_detects_person_on_scale_deck():
    from app.detector import PersonDetector
    from app.geometry import foot_point, point_in_polygon
    import json

    defaults = json.loads(Path(__file__).resolve().parents[1].joinpath("defaults.json").read_text())
    scale = next(counter for counter in defaults["counters"] if counter["id"] == "scale")
    detector = PersonDetector(MODEL, score_threshold=0.3)
    frame = cv2.imread(str(HSHED))
    full = detector.detect(frame)
    cropped = detector.detect(frame, crop=scale["detectCrop"])
    on_deck = []
    for box, score in cropped:
        foot = foot_point(box)
        if point_in_polygon(foot, scale["zone"]):
            on_deck.append((box, score))
    assert on_deck, f"crop detector missed the person; full-frame found {len(full)}"
    box, _score = on_deck[0]
    height = box[3] - box[1]
    assert 0.02 <= height <= 0.08
