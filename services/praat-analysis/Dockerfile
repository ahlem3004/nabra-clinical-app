# NABRA Praat analysis service — Python 3.12, non-root, memory-only audio.
# The image contains the service ONLY (no tests, no docs); audio bytes are
# processed in memory and never persisted to any volume.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && rm -rf /root/.cache

COPY analysis.py schemas.py app.py ./

RUN useradd --system --uid 10001 --no-create-home praat \
    && chown -R praat:praat /app
USER praat

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"]

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log"]
