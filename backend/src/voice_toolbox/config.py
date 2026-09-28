"""Application settings, loaded from environment variables.

Uses pydantic-settings so config can be overridden via a ``.env`` file or
environment variables (e.g., in tests or deployment).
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

    # Uploads
    max_upload_bytes: int = 25 * 1024 * 1024  # 25 MB


settings = Settings()