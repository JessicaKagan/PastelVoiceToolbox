"""Password hashing (argon2) and JWT creation/verification.

Decisions (M2 ticket §12): ``argon2-cffi`` directly (actively maintained,
spec-compliant) and ``PyJWT`` (actively maintained, simple API).
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from voice_toolbox.config import settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    """Hash a plaintext password with argon2."""
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Return True if the password matches the stored hash."""
    try:
        return _hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def create_access_token(user_id: int) -> str:
    """Create a short-lived JWT with the user id in the ``sub`` claim."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> int:
    """Decode a JWT and return the user id. Raises on invalid/expired tokens."""
    payload = jwt.decode(
        token, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
    )
    return int(payload["sub"])


def create_refresh_token() -> str:
    """Generate an opaque refresh token (high-entropy random, M5 ticket §4.5)."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    """Hash a refresh token for storage (SHA-256); the raw token is never stored."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()