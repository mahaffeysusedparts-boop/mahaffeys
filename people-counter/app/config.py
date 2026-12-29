from __future__ import annotations

import json
import os
from copy import deepcopy
from pathlib import Path

from .geometry import valid_polygon

DEFAULTS_PATH = Path(__file__).resolve().parent.parent / "defaults.json"


def load_defaults() -> dict:
    return json.loads(DEFAULTS_PATH.read_text())


def data_dir() -> Path:
    return Path(os.environ.get("PEOPLE_COUNTER_DATA", "/data"))


def config_path() -> Path:
    return data_dir() / "config.json"


def load_config() -> dict:
    defaults = load_defaults()
    path = config_path()
    if not path.exists():
        return defaults
    try:
        saved = json.loads(path.read_text())
    except json.JSONDecodeError:
        return defaults
    return merge_config(defaults, saved)


def save_config(config: dict) -> dict:
    merged = merge_config(load_defaults(), config)
    path = config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(merged, indent=2))
    return merged


def merge_config(defaults: dict, incoming: dict) -> dict:
    merged = deepcopy(defaults)
    if isinstance(incoming.get("timezone"), str) and incoming["timezone"]:
        merged["timezone"] = incoming["timezone"]
    if isinstance(incoming.get("fps"), (int, float)):
        merged["fps"] = int(min(10, max(4, incoming["fps"])))
    if isinstance(incoming.get("scoreThreshold"), (int, float)):
        merged["scoreThreshold"] = float(min(0.8, max(0.2, incoming["scoreThreshold"])))
    if isinstance(incoming.get("hours"), dict):
        merged["hours"] = _merge_hours(defaults["hours"], incoming["hours"])
    incoming_counters = {item.get("id"): item for item in incoming.get("counters", []) if isinstance(item, dict)}
    merged["counters"] = [_merge_counter(counter, incoming_counters.get(counter["id"], {})) for counter in defaults["counters"]]
    return merged


def _merge_hours(defaults: dict, incoming: dict) -> dict:
    hours = deepcopy(defaults)
    for day, window in incoming.items():
        if day not in hours:
            continue
        if window is None:
            hours[day] = None
            continue
        if isinstance(window, dict) and _hhmm(window.get("open")) and _hhmm(window.get("close")):
            hours[day] = {"open": window["open"], "close": window["close"]}
    return hours


def _merge_counter(default: dict, incoming: dict) -> dict:
    merged = deepcopy(default)
    if not incoming:
        return merged
    for key in ("minBoxHeight", "minBoxWidth", "hysteresis", "minTravel", "trackerMaxDistance", "duplicateRadius"):
        if isinstance(incoming.get(key), (int, float)):
            merged[key] = float(incoming[key])
    if isinstance(incoming.get("fullResolution"), bool):
        merged["fullResolution"] = incoming["fullResolution"]
    crop = incoming.get("detectCrop")
    if isinstance(crop, dict) and all(isinstance(crop.get(key), (int, float)) for key in ("x1", "y1", "x2", "y2")):
        merged["detectCrop"] = {key: float(min(1, max(0, crop[key]))) for key in ("x1", "y1", "x2", "y2")}
    if isinstance(incoming.get("minSideFrames"), (int, float)):
        merged["minSideFrames"] = int(min(12, max(2, incoming["minSideFrames"])))
    if incoming.get("forwardSide") in (-1, 1):
        merged["forwardSide"] = int(incoming["forwardSide"])
    line = incoming.get("line")
    if isinstance(line, dict) and all(isinstance(line.get(key), (int, float)) for key in ("x1", "y1", "x2", "y2")):
        merged["line"] = {key: float(min(1, max(0, line[key]))) for key in ("x1", "y1", "x2", "y2")}
    if valid_polygon(incoming.get("zone") or []):
        merged["zone"] = incoming["zone"]
    if isinstance(incoming.get("exclusions"), list):
        merged["exclusions"] = [polygon for polygon in incoming["exclusions"] if valid_polygon(polygon)]
    return merged


def _hhmm(value: object) -> bool:
    if not isinstance(value, str) or len(value) != 5 or value[2] != ":":
        return False
    hours, minutes = value.split(":")
    return hours.isdigit() and minutes.isdigit() and 0 <= int(hours) <= 23 and 0 <= int(minutes) <= 59
