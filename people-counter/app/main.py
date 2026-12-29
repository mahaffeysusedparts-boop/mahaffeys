from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse

from .config import data_dir, load_config, save_config
from .detector import PersonDetector
from .pipeline import CameraPipeline
from .store import CountStore

STATE: dict = {"config": None, "store": None, "pipelines": [], "detector": None}


def _start_pipelines() -> None:
    config = load_config()
    store = CountStore(str(data_dir()))
    model_path = os.environ.get("PEOPLE_COUNTER_MODEL", "/app/models/yolox_tiny.onnx")
    detector = None
    detector_error = ""
    try:
        detector = PersonDetector(model_path, score_threshold=float(config["scoreThreshold"]), threads=int(os.environ.get("PEOPLE_COUNTER_THREADS", "2")))
    except Exception as error:
        detector_error = str(error)
    go2rtc_url = os.environ.get("GO2RTC_URL", "http://go2rtc:1984")
    pipelines = [
        CameraPipeline(counter, config, detector, store, go2rtc_url)
        for counter in config["counters"]
    ]
    for pipeline in pipelines:
        if detector is None:
            pipeline.status = "down"
            pipeline.last_error = detector_error or "detector unavailable"
        else:
            pipeline.start()
    STATE.update({"config": config, "store": store, "pipelines": pipelines, "detector": detector, "detectorError": detector_error})


def _stop_pipelines() -> None:
    for pipeline in STATE.get("pipelines") or []:
        pipeline.stop()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    data_dir().mkdir(parents=True, exist_ok=True)
    _start_pipelines()
    yield
    _stop_pipelines()


app = FastAPI(title="Mahaffeys people counter", lifespan=lifespan)


@app.get("/health")
def health():
    pipelines = STATE.get("pipelines") or []
    return {
        "ok": True,
        "detector": STATE.get("detector") is not None,
        "cameras": {pipeline.counter_config["id"]: pipeline.status for pipeline in pipelines},
    }


@app.get("/status")
def status():
    config = STATE.get("config") or load_config()
    return {
        "ok": True,
        "timezone": config["timezone"],
        "fps": config["fps"],
        "detector": STATE.get("detector") is not None,
        "detectorError": STATE.get("detectorError") or "",
        "counters": [pipeline.snapshot() for pipeline in STATE.get("pipelines") or []],
    }


@app.get("/days")
def days():
    store: CountStore = STATE["store"]
    return store.snapshot().get("days", {})


@app.get("/config")
def get_config():
    return STATE.get("config") or load_config()


@app.put("/config")
def put_config(payload: dict):
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Config must be an object")
    saved = save_config(payload)
    STATE["config"] = saved
    by_id = {counter["id"]: counter for counter in saved["counters"]}
    for pipeline in STATE.get("pipelines") or []:
        pipeline.apply_config(by_id[pipeline.counter_config["id"]], saved)
    if STATE.get("detector") is not None:
        STATE["detector"].score_threshold = float(saved["scoreThreshold"])
    return saved


@app.exception_handler(Exception)
async def on_error(_request, error: Exception):
    return JSONResponse(status_code=500, content={"ok": False, "error": str(error)[:240]})
