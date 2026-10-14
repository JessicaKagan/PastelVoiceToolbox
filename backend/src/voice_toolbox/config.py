"""Application settings, loaded from environment variables.

Uses pydantic-settings so config can be overridden via a ``.env`` file or
environment variables (e.g., in tests or deployment). Whenever you update these
settings, make sure to update .env.example accordingly. Doing so is a requirement for finishing M6.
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

    # Storage
    audio_storage_dir: str = "./data/audio"

    # Encryption (M5 ticket §4.1). AES-256-GCM key for raw audio at rest.
    # Any-length secret; hashed to 32 bytes at use. Dev default for local
    # development — production MUST override via VOICE_TOOLBOX_ENCRYPTION_KEY
    # (KMS-backed key management is noted for production).
    encryption_key: str = "dev-encryption-key-0123456789abcdef0123456789abcdef"

    # Uploads
    max_upload_bytes: int = 25 * 1024 * 1024  # 25 MB


settings = Settings()