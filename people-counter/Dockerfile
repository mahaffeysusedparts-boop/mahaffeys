FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
ENV PEOPLE_COUNTER_DATA=/data
ENV PEOPLE_COUNTER_MODEL=/app/models/yolox_tiny.onnx
ENV GO2RTC_URL=http://go2rtc:1984
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ffmpeg \
        libglib2.0-0 \
        curl \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# YOLOX-Tiny ONNX weights, Apache-2.0, from Megvii BaseDetection YOLOX 0.1.1rc0.
RUN mkdir -p /app/models \
    && curl -fsSL -o /app/models/yolox_tiny.onnx \
        https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.onnx \
    && test "$(wc -c < /app/models/yolox_tiny.onnx)" -gt 10000000
COPY defaults.json .
COPY app ./app
RUN mkdir -p /data && useradd --system --uid 10001 --home /app counter \
    && chown -R counter:counter /app /data
USER counter
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=5s --retries=8 --start-period=40s \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8090/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090"]
