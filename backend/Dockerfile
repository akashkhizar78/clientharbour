# ---- ClientHarbour API ----
FROM python:3.15-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app

# Run as an unprivileged user
RUN useradd --system --uid 10001 clientharbour && chown -R clientharbour /app
USER clientharbour

EXPOSE 8000
# Apply migrations, then start. --proxy-headers so client IPs from Caddy reach the audit log.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
