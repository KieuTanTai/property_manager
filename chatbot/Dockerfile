FROM python:3.13-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libmariadb-dev pkg-config curl \
    && rm -rf /var/lib/apt/lists/*
COPY backend/requirements/base.txt /app/requirements.txt
RUN pip install --no-cache-dir --user -r /app/requirements.txt

FROM python:3.13-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl libmariadb3 libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /root/.local /root/.local
ENV PATH=/root/.local/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app \
    TMPDIR=/shared-tmp TMP=/shared-tmp TEMP=/shared-tmp
COPY . /app/
RUN mkdir -p /app/storage/media /app/backend/metadata/faiss_memory /app/backend/metadata/docs \
    /app/backend/metadata/images /app/backend/metadata/temp /app/docs/logs /shared-tmp \
    && chmod -R 755 /app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl --fail --silent --show-error http://127.0.0.1:8000/health || exit 1
CMD ["gunicorn", "app.asgi:application", "--bind", "0.0.0.0:8000", "--workers", "1", "--worker-class", "uvicorn.workers.UvicornWorker", "--access-logfile", "-", "--error-logfile", "-"]
