from __future__ import annotations

from dataclasses import dataclass, field

from .geometry import foot_point, iou


@dataclass
class Track:
    track_id: int
    box: list[float]
    score: float
    missed: int = 0
    hits: int = 1
    history: list[tuple[float, float]] = field(default_factory=list)
    stable_side: int | None = None
    side_frames: int = 0
    last_count_side: int | None = None


class IouTracker:
    def __init__(self, iou_threshold: float = 0.2, max_missed: int = 8, max_distance: float = 0.12) -> None:
        self.iou_threshold = iou_threshold
        self.max_distance = max_distance
        self.max_missed = max_missed
        self._next_id = 1
        self.tracks: list[Track] = []

    def reset(self) -> None:
        self.tracks = []

    def update(self, detections: list[tuple[list[float], float]]) -> list[Track]:
        unmatched_tracks = set(range(len(self.tracks)))
        unmatched_dets = set(range(len(detections)))
        pairs: list[tuple[float, int, int]] = []
        for track_index, track in enumerate(self.tracks):
            for det_index, (box, _score) in enumerate(detections):
                overlap = iou(track.box, box)
                distance = _distance(foot_point(track.box), foot_point(box))
                score = overlap if overlap >= self.iou_threshold else (0.19 - distance if distance <= self.max_distance else 0.0)
                pairs.append((score, track_index, det_index))
        pairs.sort(reverse=True)
        for score, track_index, det_index in pairs:
            if score <= 0:
                break
            if track_index not in unmatched_tracks or det_index not in unmatched_dets:
                continue
            box, det_score = detections[det_index]
            track = self.tracks[track_index]
            track.box = list(box)
            track.score = det_score
            track.missed = 0
            track.hits += 1
            unmatched_tracks.remove(track_index)
            unmatched_dets.remove(det_index)

        for track_index in unmatched_tracks:
            self.tracks[track_index].missed += 1

        for det_index in unmatched_dets:
            box, det_score = detections[det_index]
            self.tracks.append(Track(track_id=self._next_id, box=list(box), score=det_score))
            self._next_id += 1

        self.tracks = [track for track in self.tracks if track.missed <= self.max_missed]
        return [track for track in self.tracks if track.missed == 0]


def _distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5
