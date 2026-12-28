from __future__ import annotations

from .geometry import box_size, foot_point, normalized_side, point_in_polygon
from .tracker import Track


class LineCounter:
    """Count a tracked person once per full crossing of the configured line."""

    def __init__(self, config: dict) -> None:
        self.config = config

    def allowed(self, box: list[float]) -> bool:
        width, height = box_size(box)
        if height < float(self.config["minBoxHeight"]) or width < float(self.config["minBoxWidth"]):
            return False
        foot = foot_point(box)
        if not point_in_polygon(foot, self.config["zone"]):
            return False
        for exclusion in self.config.get("exclusions") or []:
            if point_in_polygon(foot, exclusion):
                return False
        return True

    def update(self, tracks: list[Track]) -> list[dict]:
        events: list[dict] = []
        line = self.config["line"]
        hysteresis = float(self.config["hysteresis"])
        min_travel = float(self.config["minTravel"])
        min_side_frames = int(self.config["minSideFrames"])
        forward_side = int(self.config["forwardSide"])

        for track in tracks:
            if not self.allowed(track.box):
                continue
            foot = foot_point(track.box)
            track.history.append(foot)
            if len(track.history) > 48:
                track.history = track.history[-48:]
            side = normalized_side(foot, line, hysteresis)
            if side == 0:
                continue
            if track.stable_side is None:
                track.stable_side = side
                track.side_frames = 1
                continue
            if side == track.stable_side:
                track.side_frames += 1
                continue
            travel = _travel(track.history)
            crossed_fully = track.side_frames >= min_side_frames and travel >= min_travel and track.hits >= min_side_frames * 2
            if crossed_fully and track.last_count_side != side:
                direction = "forward" if side == forward_side else "reverse"
                events.append({
                    "trackId": track.track_id,
                    "direction": direction,
                    "foot": [round(foot[0], 4), round(foot[1], 4)],
                })
                track.last_count_side = side
            track.stable_side = side
            track.side_frames = 1
        return events


def _travel(history: list[tuple[float, float]]) -> float:
    if len(history) < 2:
        return 0.0
    start = history[0]
    end = history[-1]
    return ((end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2) ** 0.5
