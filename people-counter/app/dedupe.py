from __future__ import annotations

from datetime import datetime, timezone


class CrossingGuard:
    """Drop a crossing that matches one counted just before a reconnect or tracker reset."""

    def __init__(self, window_seconds: float = 12.0, radius: float = 0.14) -> None:
        self.window_seconds = window_seconds
        self.radius = radius

    def is_duplicate(self, recent: list[dict], direction: str, foot: list[float], now: datetime | None = None) -> bool:
        current = now or datetime.now(timezone.utc)
        for event in reversed(recent):
            if event.get("direction") != direction:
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
            if (dx * dx + dy * dy) ** 0.5 <= self.radius:
                return True
        return False
