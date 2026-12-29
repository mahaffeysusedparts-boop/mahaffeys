from __future__ import annotations

import threading
import time
from datetime import datetime, timezone

from .counter import LineCounter
from .dedupe import CrossingGuard
from .hours import business_date, is_open
from .store import CountStore
from .stream import StreamError, read_frames
from .tracker import IouTracker


class CameraPipeline:
    """One camera, isolated from the other counters. Dropouts stay local to this stream."""

    def __init__(
        self,
        counter: dict,
        shared: dict,
        detector,
        store: CountStore,
        go2rtc_url: str,
        frame_reader=read_frames,
    ) -> None:
        self.counter_config = counter
        self.shared = shared
        self.detector = detector
        self.store = store
        self.go2rtc_url = go2rtc_url
        self.frame_reader = frame_reader
        self.tracker = IouTracker(max_distance=float(counter.get("trackerMaxDistance", 0.12)))
        self.line_counter = LineCounter(counter)
        self.guard = CrossingGuard(radius=float(counter.get("duplicateRadius", 0.045)))
        recent = store.recent_crossings(counter["id"])
        self.reconnect_guard_until = time.monotonic() + self.guard.window_seconds if recent else 0.0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        self.status = "starting"
        self.last_error = ""
        self.last_frame_at = ""
        self.reconnects = 0
        self.warmup_left = 0

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name=f"counter-{self.counter_config['id']}", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def apply_config(self, counter: dict, shared: dict) -> None:
        with self._lock:
            self.counter_config = counter
            self.shared = shared
            self.line_counter = LineCounter(counter)
            self.tracker.max_distance = float(counter.get("trackerMaxDistance", 0.12))
            self.guard.radius = float(counter.get("duplicateRadius", 0.045))

    def snapshot(self) -> dict:
        date = business_date(self.shared["timezone"])
        day = self.store.day(self.counter_config["id"], date)
        downtime = int(day.get("downtimeSeconds", 0))
        open_gap = day.get("openGap")
        if open_gap:
            started = datetime.fromisoformat(open_gap["startedAt"].replace("Z", "+00:00"))
            downtime += max(0, int((datetime.now(timezone.utc) - started).total_seconds()))
        with self._lock:
            return {
                "id": self.counter_config["id"],
                "name": self.counter_config["name"],
                "stream": self.counter_config["stream"],
                "displayName": self.counter_config["displayName"],
                "status": self.status,
                "lastError": self.last_error,
                "lastFrameAt": self.last_frame_at,
                "reconnects": self.reconnects,
                "today": {
                    "date": date,
                    "forward": day["forward"],
                    "reverse": day["reverse"],
                    "downtimeSeconds": downtime,
                    "incomplete": downtime > 0 or bool(open_gap),
                    "gaps": day.get("gaps", []),
                    "openGap": open_gap,
                },
            }

    def _run(self) -> None:
        backoff = 1.0
        while not self._stop.is_set():
            shared = self.shared
            counter = self.counter_config
            date = business_date(shared["timezone"])
            if not is_open(shared["hours"], shared["timezone"]):
                self._set_status("idle", "")
                self.store.close_gap(counter["id"], date)
                self._stop.wait(5)
                continue
            try:
                self._set_status("connecting", "")
                self.tracker.reset()
                self.warmup_left = 10
                frames = 0
                max_width = None if counter.get("fullResolution") else 960
                for frame in self.frame_reader(self.go2rtc_url, counter["stream"], int(shared["fps"]), max_width=max_width):
                    if self._stop.is_set():
                        return
                    if not is_open(shared["hours"], shared["timezone"]):
                        break
                    frames += 1
                    backoff = 1.0
                    date = business_date(shared["timezone"])
                    self.store.close_gap(counter["id"], date)
                    self.last_frame_at = datetime.now(timezone.utc).isoformat()
                    self._set_status("running", "")
                    self._process(frame, date)
                if frames == 0:
                    raise StreamError("stream produced no frames")
                raise StreamError("stream ended")
            except Exception as error:
                reason = str(error) or "camera feed dropped"
                self.reconnects += 1
                self.tracker.reset()
                self.warmup_left = 10
                self.reconnect_guard_until = time.monotonic() + self.guard.window_seconds
                date = business_date(shared["timezone"])
                if is_open(shared["hours"], shared["timezone"]):
                    self.store.open_gap(counter["id"], date, reason)
                self._set_status("down", reason)
                self._stop.wait(backoff)
                backoff = min(20.0, backoff * 2)

    def _process(self, frame, date: str) -> None:
        detections = []
        if self.detector is not None:
            detections = self.detector.detect(frame, crop=self.counter_config.get("detectCrop"))
        tracks = self.tracker.update(detections)
        if self.warmup_left > 0:
            self.warmup_left -= 1
            self.line_counter.update(tracks)
            return
        events = self.line_counter.update(tracks)
        recent = self.store.recent_crossings(self.counter_config["id"])
        guarding = time.monotonic() < self.reconnect_guard_until
        for event in events:
            if guarding:
                matched = self.guard.consume_duplicate(recent, event["direction"], event["foot"])
                if matched is not None:
                    self.store.consume_crossing(self.counter_config["id"], matched)
                    continue
            self.store.add_count(self.counter_config["id"], date, event["direction"])
            remembered = {
                "direction": event["direction"],
                "foot": event["foot"],
                "at": datetime.now(timezone.utc).isoformat(),
                "consumed": False,
            }
            self.store.remember_crossing(self.counter_config["id"], remembered)
            recent.append(remembered)

    def _set_status(self, status: str, error: str) -> None:
        with self._lock:
            self.status = status
            self.last_error = error[:240]
