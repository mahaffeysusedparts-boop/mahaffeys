from __future__ import annotations

import subprocess
import time
from collections.abc import Iterator

import cv2
import numpy as np

SOI = b"\xff\xd8"
EOI = b"\xff\xd9"
MAX_FRAME_BYTES = 8 * 1024 * 1024


class StreamError(RuntimeError):
    pass


def read_frames(go2rtc_url: str, stream: str, fps: int, stall_seconds: float = 8.0, max_width: int | None = 960) -> Iterator[np.ndarray]:
    """Read a continuous go2rtc feed. MPEG-TS via ffmpeg is the primary path for H.264 Alarm.com video."""
    base = go2rtc_url.rstrip("/")
    errors: list[str] = []
    for opener in (_ffmpeg_ts_frames, _ffmpeg_mp4_frames, _mjpeg_frames):
        try:
            yielded = False
            for frame in opener(base, stream, fps, stall_seconds, max_width):
                yielded = True
                yield frame
            if yielded:
                return
        except StreamError as error:
            errors.append(str(error))
    raise StreamError("; ".join(errors) or f"{stream} produced no frames")


def _ffmpeg_ts_frames(base: str, stream: str, fps: int, stall_seconds: float, max_width: int | None = 960) -> Iterator[np.ndarray]:
    url = f"{base}/api/stream.ts?src={stream}"
    yield from _ffmpeg_frames(url, fps, stall_seconds, "mpegts", max_width)


def _ffmpeg_mp4_frames(base: str, stream: str, fps: int, stall_seconds: float, max_width: int | None = 960) -> Iterator[np.ndarray]:
    url = f"{base}/api/stream.mp4?src={stream}"
    yield from _ffmpeg_frames(url, fps, stall_seconds, "mp4", max_width)


def _ffmpeg_frames(url: str, fps: int, stall_seconds: float, label: str, max_width: int | None = 960) -> Iterator[np.ndarray]:
    scale = f"fps={fps}" if not max_width else f"fps={fps},scale={max_width}:-2"
    command = [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
        "-fflags", "nobuffer+discardcorrupt", "-flags", "low_delay",
        "-rw_timeout", "8000000",
        "-i", url,
        "-an", "-vf", scale,
        "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
    ]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert process.stdout is not None
    pending = b""
    last_frame = time.monotonic()
    frames = 0
    try:
        while True:
            if time.monotonic() - last_frame > stall_seconds:
                raise StreamError(f"{label} stalled for {stall_seconds:.0f}s")
            chunk = process.stdout.read(4096)
            if not chunk:
                detail = ""
                if process.stderr is not None:
                    detail = process.stderr.read().decode("utf-8", "replace").strip()[:240]
                raise StreamError(detail or f"{label} ended")
            pending += chunk
            if len(pending) > MAX_FRAME_BYTES * 2:
                raise StreamError(f"{label} frame exceeded the size limit")
            while True:
                start = pending.find(SOI)
                if start < 0:
                    pending = pending[-1:]
                    break
                if start:
                    pending = pending[start:]
                end = pending.find(EOI, 2)
                if end < 0:
                    break
                jpeg = pending[: end + 2]
                pending = pending[end + 2 :]
                frame = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
                if frame is None:
                    continue
                frames += 1
                last_frame = time.monotonic()
                yield frame
    finally:
        _stop(process)
        if frames == 0:
            raise StreamError(f"{label} produced no frames")


def _mjpeg_frames(base: str, stream: str, fps: int, stall_seconds: float, max_width: int | None = 960) -> Iterator[np.ndarray]:
    import urllib.request

    url = f"{base}/api/stream.mjpeg?src={stream}"
    request = urllib.request.Request(url, headers={"Accept": "multipart/x-mixed-replace"})
    try:
        response = urllib.request.urlopen(request, timeout=8)
    except Exception as error:
        raise StreamError(f"mjpeg open failed: {error}") from error
    pending = b""
    last_frame = time.monotonic()
    min_interval = 1.0 / max(fps, 1)
    last_yield = 0.0
    frames = 0
    try:
        while True:
            if time.monotonic() - last_frame > stall_seconds:
                raise StreamError("mjpeg stalled")
            chunk = response.read(4096)
            if not chunk:
                raise StreamError("mjpeg ended")
            pending += chunk
            while True:
                start = pending.find(SOI)
                if start < 0:
                    pending = pending[-1:]
                    break
                if start:
                    pending = pending[start:]
                end = pending.find(EOI, 2)
                if end < 0:
                    break
                jpeg = pending[: end + 2]
                pending = pending[end + 2 :]
                last_frame = time.monotonic()
                now = time.monotonic()
                if now - last_yield < min_interval:
                    continue
                frame = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
                if frame is None:
                    continue
                frames += 1
                last_yield = now
                yield frame
    finally:
        response.close()
        if frames == 0:
            raise StreamError("mjpeg produced no frames")


def _stop(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    process.kill()
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        process.kill()
