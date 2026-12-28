from __future__ import annotations

from typing import Iterable, Sequence


Point = tuple[float, float]


def as_point(value: Sequence[float]) -> Point:
    return float(value[0]), float(value[1])


def point_in_polygon(point: Point, polygon: Sequence[Sequence[float]]) -> bool:
    if len(polygon) < 3:
        return False
    x, y = point
    inside = False
    j = len(polygon) - 1
    for i, vertex in enumerate(polygon):
        xi, yi = as_point(vertex)
        xj, yj = as_point(polygon[j])
        intersects = ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi)
        if intersects:
            inside = not inside
        j = i
    return inside


def signed_side(point: Point, line: dict) -> float:
    x1, y1 = float(line["x1"]), float(line["y1"])
    x2, y2 = float(line["x2"]), float(line["y2"])
    return (x2 - x1) * (point[1] - y1) - (y2 - y1) * (point[0] - x1)


def line_length(line: dict) -> float:
    dx = float(line["x2"]) - float(line["x1"])
    dy = float(line["y2"]) - float(line["y1"])
    return max((dx * dx + dy * dy) ** 0.5, 1e-9)


def normalized_side(point: Point, line: dict, hysteresis: float) -> int:
    distance = signed_side(point, line) / line_length(line)
    if abs(distance) < hysteresis:
        return 0
    return 1 if distance > 0 else -1


def foot_point(box: Sequence[float]) -> Point:
    x1, y1, x2, y2 = (float(v) for v in box)
    return (x1 + x2) / 2.0, y2


def box_size(box: Sequence[float]) -> tuple[float, float]:
    x1, y1, x2, y2 = (float(v) for v in box)
    return max(0.0, x2 - x1), max(0.0, y2 - y1)


def iou(a: Sequence[float], b: Sequence[float]) -> float:
    ax1, ay1, ax2, ay2 = (float(v) for v in a)
    bx1, by1, bx2, by2 = (float(v) for v in b)
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def clamp01(value: float) -> float:
    return min(1.0, max(0.0, float(value)))


def valid_polygon(polygon: Iterable[Sequence[float]]) -> bool:
    points = list(polygon)
    if len(points) < 3:
        return False
    return all(len(point) >= 2 and 0 <= float(point[0]) <= 1 and 0 <= float(point[1]) <= 1 for point in points)
