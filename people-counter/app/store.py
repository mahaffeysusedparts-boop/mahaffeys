from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path


class CountStore:
    def __init__(self, directory: str) -> None:
        self.path = Path(directory) / "counts.json"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._data = self._load()

    def snapshot(self) -> dict:
        with self._lock:
            return json.loads(json.dumps(self._data))

    def day(self, counter_id: str, date: str) -> dict:
        with self._lock:
            return json.loads(json.dumps(self._ensure_day(counter_id, date)))

    def add_count(self, counter_id: str, date: str, direction: str) -> dict:
        with self._lock:
            day = self._ensure_day(counter_id, date)
            day[direction] = int(day.get(direction, 0)) + 1
            self._save()
            return json.loads(json.dumps(day))

    def open_gap(self, counter_id: str, date: str, reason: str) -> None:
        with self._lock:
            day = self._ensure_day(counter_id, date)
            if day.get("openGap"):
                return
            day["openGap"] = {"startedAt": _now(), "reason": reason[:240]}
            self._save()

    def close_gap(self, counter_id: str, date: str) -> None:
        with self._lock:
            day = self._ensure_day(counter_id, date)
            gap = day.get("openGap")
            if not gap:
                return
            ended = _now()
            started = gap["startedAt"]
            seconds = max(0, int((_parse(ended) - _parse(started)).total_seconds()))
            day.setdefault("gaps", []).append({
                "startedAt": started,
                "endedAt": ended,
                "seconds": seconds,
                "reason": gap.get("reason") or "stream dropped",
            })
            day["downtimeSeconds"] = int(day.get("downtimeSeconds", 0)) + seconds
            day["openGap"] = None
            self._save()

    def remember_crossing(self, counter_id: str, event: dict) -> None:
        with self._lock:
            recent = self._data.setdefault("recent", {}).setdefault(counter_id, [])
            recent.append(event)
            self._data["recent"][counter_id] = recent[-40:]
            self._save()

    def recent_crossings(self, counter_id: str) -> list[dict]:
        with self._lock:
            return json.loads(json.dumps(self._data.get("recent", {}).get(counter_id, [])))

    def consume_crossing(self, counter_id: str, event: dict) -> None:
        with self._lock:
            recent = self._data.setdefault("recent", {}).setdefault(counter_id, [])
            for item in recent:
                if item.get("at") == event.get("at") and item.get("foot") == event.get("foot") and item.get("direction") == event.get("direction"):
                    item["consumed"] = True
                    break
            self._save()

    def _ensure_day(self, counter_id: str, date: str) -> dict:
        counters = self._data.setdefault("days", {}).setdefault(counter_id, {})
        if date not in counters:
            counters[date] = {
                "forward": 0,
                "reverse": 0,
                "downtimeSeconds": 0,
                "gaps": [],
                "openGap": None,
            }
        return counters[date]

    def _load(self) -> dict:
        if not self.path.exists():
            return {"days": {}, "recent": {}}
        try:
            return json.loads(self.path.read_text())
        except json.JSONDecodeError:
            return {"days": {}, "recent": {}}

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._data))
        tmp.replace(self.path)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))
