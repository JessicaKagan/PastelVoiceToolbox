"""Application settings, loaded from environment variables.

Uses pydantic-settings so config can be overridden via a ``.env`` file or
environment variables (e.g., in tests or deployment). Whenever you update these
settings, make sure to update .env.example accordingly. Doing so is a requirement for finishing M7.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="VOICE_TOOLBOX_", env_file=".env")

    # Database
    database_url: str = (
        "postgresql+psycopg://voice_toolbox:voice_toolbox_dev@localhost:5432/voice_toolbox"
    )

    # Auth. Dev secret is 32+ bytes to satisfy PyJWT's minimum key length
    # warning (RFC 7518); override in production.
    jwt_secret: str = "dev-secret-change-me-0123456789abcdef"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 15

    # Refresh-token cookie (M5 ticket §4.5: in-memory access + httpOnly refresh cookie).
    refresh_cookie_name: str = "refresh_token"
    refresh_token_expire_days: int = 30
    # Secure flag: on for production, off in dev (plain-HTTP Vite proxy).
    cookie_secure: bool = True
    # Origins allowed to call the cookie-authenticated refresh endpoint (CSRF
    # defense-in-depth on top of SameSite=Lax). Comma-separated; dev defaults
    # cover the Vite proxy.
    allowed_origins: str = "http://localhost:5173,http://localhost:8000"

    # Environment (M7 ticket §5.5): gates dev-only conveniences (e.g., the
    # Alembic dev auto-migrate hook). Production sets `prod`.
    env: str = "dev"

    # Storage (M7 ticket §5.3): "local" (filesystem, dev default) or "s3"
    # (S3-compatible object storage — DO Spaces in production). Both backends
    # implement the same StorageBackend contract (§3) — the S3 leg is tested in
    # CI against MinIO so the two cannot drift.
    storage_backend: str = "local"
    audio_storage_dir: str = "./data/audio"

    # S3 / Spaces settings (only used when storage_backend == "s3").
    s3_endpoint_url: str = ""
    s3_region: str = ""
    s3_bucket: str = ""
    s3_access_key: str = ""
    s3_secret_key: str = ""

    # Redis (M7 ticket §5.4): backs the analysis queue (RQ). Dev default
    # matches a local Redis; DO Managed Redis URL in production.
    redis_url: str = "redis://localhost:6379/0"

    # Scheduled purge sweep (issue #33): how often the RQ worker sweeps
    # soft-deleted recordings past the grace period. Default 5 min keeps the
    # purge within ~20 min of deletion (grace is 15 min).
    purge_sweep_interval_minutes: int = 5

    # Pending-session TTL (issue #79): a session that stays in `pending`
    # (created but never analyzed — e.g. the user reloaded or lost connection)
    # past this age is hard-deleted by the sweep (row + stored audio). Default
    # 24h gives a generous resume window, since resume-as-restart is the primary
    # recovery path and this cleanup is defense-in-depth only.
    pending_session_ttl_hours: int = 24

    # Encryption (M5 ticket §4.1). AES-256-GCM key for raw audio at rest.
    # Any-length secret; hashed to 32 bytes at use. Dev default for local
    # development — production MUST override via VOICE_TOOLBOX_ENCRYPTION_KEY
    # (KMS-backed key management is noted for production).
    encryption_key: str = "dev-encryption-key-0123456789abcdef0123456789abcdef"

    # Uploads
    max_upload_bytes: int = 25 * 1024 * 1024  # 25 MB

    # Rate limiting (issue #27). Two-layer per-user scheme: specific buckets on
    # the expensive/abuse-prone routes (upload, analyze, session creation) plus
    # a general catch-all as a backstop for aggregate abuse. Counters live in
    # Redis (Valkey in prod) with an in-memory fallback for dev/tests.
    rate_limit_enabled: bool = True
    # Uploads: POST /sessions/{id}/recordings — 10 per 10 min.
    rate_limit_upload_limit: int = 10
    rate_limit_upload_window_seconds: int = 600
    # Analyze: POST /sessions/{id}/analyze — 10 per 1 hour (CPU-bound).
    rate_limit_analyze_limit: int = 10
    rate_limit_analyze_window_seconds: int = 3600
    # Sessions created: POST /sessions — 10 per 1 hour.
    rate_limit_session_limit: int = 10
    rate_limit_session_window_seconds: int = 3600
    # General catch-all (all authenticated endpoints) — 600 per 1 hour.
    rate_limit_requests_limit: int = 600
    rate_limit_requests_window_seconds: int = 3600


settings = Settings()