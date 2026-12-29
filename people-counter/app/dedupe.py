from __future__ import annotations

from datetime import datetime, timezone


class CrossingGuard:
    """Match a reconnect re-count to one earlier crossing. Each remembered crossing is used once."""

    def __init__(self, window_seconds: float = 12.0, radius: float = 0.045) -> None:
        self.window_seconds = window_seconds
        self.radius = radius

    def consume_duplicate(
        self,
        recent: list[dict],
        direction: str,
        foot: list[float],
        now: datetime | None = None,
    ) -> dict | None:
        current = now or datetime.now(timezone.utc)
        best: tuple[float, dict] | None = None
        for event in recent:
            if event.get("consumed") or event.get("direction") != direction:
                continue
            try:
                then = datetime.fromisoformat(str(event["at"]).replace("Z", "+00:00"))
            except (KeyError, ValueError):
                continue
            age = (current - then).total_seconds()
            if age < 0 or age > self.window_seconds:
                continue
            previous = event.get("foot") or [0, 0]
            dx = float(previous[0]) - float(foot[0])
            dy = float(previous[1]) - float(foot[1])
            distance = (dx * dx + dy * dy) ** 0.5
            if distance <= self.radius and (best is None or distance < best[0]):
                best = (distance, event)
        if best is None:
            return None
        best[1]["consumed"] = True
        return best[1]

    def is_duplicate(self, recent: list[dict], direction: str, foot: list[float], now: datetime | None = None) -> bool:
        return self.consume_duplicate(recent, direction, foot, now) is not None
