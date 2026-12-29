from __future__ import annotations

import threading

import cv2
import numpy as np
import onnxruntime as ort


class PersonDetector:
    """YOLOX-Tiny person detector. Apache-2.0 weights; class 0 only, no identity."""

    def __init__(self, model_path: str, score_threshold: float = 0.4, threads: int = 2) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = max(1, threads)
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(model_path, sess_options=options, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        shape = self.session.get_inputs()[0].shape
        self.input_size = int(shape[2] or 416)
        self.score_threshold = score_threshold
        self._lock = threading.Lock()

    def detect(self, frame: np.ndarray, crop: dict | None = None) -> list[tuple[list[float], float]]:
        height, width = frame.shape[:2]
        offset_x = 0
        offset_y = 0
        detect_frame = frame
        if crop:
            x1 = int(max(0, min(width - 1, float(crop["x1"]) * width)))
            y1 = int(max(0, min(height - 1, float(crop["y1"]) * height)))
            x2 = int(max(x1 + 1, min(width, float(crop["x2"]) * width)))
            y2 = int(max(y1 + 1, min(height, float(crop["y2"]) * height)))
            detect_frame = frame[y1:y2, x1:x2]
            offset_x, offset_y = x1, y1
        boxes = self._detect_pixels(detect_frame)
        detections: list[tuple[list[float], float]] = []
        for (x1, y1, x2, y2), score in boxes:
            detections.append(([
                float(np.clip((x1 + offset_x) / width, 0, 1)),
                float(np.clip((y1 + offset_y) / height, 0, 1)),
                float(np.clip((x2 + offset_x) / width, 0, 1)),
                float(np.clip((y2 + offset_y) / height, 0, 1)),
            ], score))
        return detections

    def _detect_pixels(self, frame: np.ndarray) -> list[tuple[list[float], float]]:
        height, width = frame.shape[:2]
        tensor, ratio = _letterbox(frame, self.input_size)
        with self._lock:
            raw = self.session.run(None, {self.input_name: tensor})[0]
        decoded = _decode(raw, self.input_size)[0]
        boxes = decoded[:, :4]
        scores = decoded[:, 4] * decoded[:, 5]
        xyxy = np.stack([
            boxes[:, 0] - boxes[:, 2] / 2.0,
            boxes[:, 1] - boxes[:, 3] / 2.0,
            boxes[:, 0] + boxes[:, 2] / 2.0,
            boxes[:, 1] + boxes[:, 3] / 2.0,
        ], axis=1) / ratio
        keep = scores >= self.score_threshold
        xyxy, scores = xyxy[keep], scores[keep]
        selected = _nms(xyxy, scores, 0.45)
        detections: list[tuple[list[float], float]] = []
        for index in selected:
            x1, y1, x2, y2 = xyxy[index]
            detections.append(([
                float(np.clip(x1, 0, width)),
                float(np.clip(y1, 0, height)),
                float(np.clip(x2, 0, width)),
                float(np.clip(y2, 0, height)),
            ], float(scores[index])))
        return detections


def _letterbox(frame: np.ndarray, size: int) -> tuple[np.ndarray, float]:
    height, width = frame.shape[:2]
    ratio = min(size / height, size / width)
    new_h, new_w = int(height * ratio), int(width * ratio)
    resized = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
    canvas = np.full((size, size, 3), 114, dtype=np.float32)
    canvas[:new_h, :new_w] = resized
    tensor = canvas.transpose(2, 0, 1)[None].astype(np.float32)
    return tensor, ratio


def _decode(outputs: np.ndarray, size: int) -> np.ndarray:
    grids = []
    strides = []
    for stride in (8, 16, 32):
        cells = size // stride
        xv, yv = np.meshgrid(np.arange(cells), np.arange(cells))
        grid = np.stack((xv, yv), 2).reshape(1, -1, 2)
        grids.append(grid)
        strides.append(np.full((*grid.shape[:2], 1), stride))
    grid = np.concatenate(grids, 1)
    expanded = np.concatenate(strides, 1)
    decoded = outputs.copy()
    decoded[..., :2] = (decoded[..., :2] + grid) * expanded
    decoded[..., 2:4] = np.exp(decoded[..., 2:4]) * expanded
    return decoded


def _nms(boxes: np.ndarray, scores: np.ndarray, threshold: float) -> list[int]:
    if len(boxes) == 0:
        return []
    x1, y1, x2, y2 = boxes.T
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep: list[int] = []
    while order.size > 0:
        index = int(order[0])
        keep.append(index)
        xx1 = np.maximum(x1[index], x1[order[1:]])
        yy1 = np.maximum(y1[index], y1[order[1:]])
        xx2 = np.minimum(x2[index], x2[order[1:]])
        yy2 = np.minimum(y2[index], y2[order[1:]])
        width = np.maximum(0.0, xx2 - xx1 + 1)
        height = np.maximum(0.0, yy2 - yy1 + 1)
        inter = width * height
        overlap = inter / (areas[index] + areas[order[1:]] - inter)
        order = order[np.where(overlap <= threshold)[0] + 1]
    return keep
