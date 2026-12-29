from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def parse_hhmm(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def local_now(timezone: str, now: datetime | None = None) -> datetime:
    current = now or datetime.now(tz=ZoneInfo("UTC"))
    if current.tzinfo is None:
        current = current.replace(tzinfo=ZoneInfo("UTC"))
    return current.astimezone(ZoneInfo(timezone))


def business_date(timezone: str, now: datetime | None = None) -> str:
    return local_now(timezone, now).date().isoformat()


def is_open(hours: dict, timezone: str, now: datetime | None = None) -> bool:
    local = local_now(timezone, now)
    window = hours.get(WEEKDAYS[local.weekday()])
    if not window:
        return False
    minutes = local.hour * 60 + local.minute
    return parse_hhmm(window["open"]) <= minutes < parse_hhmm(window["close"])
