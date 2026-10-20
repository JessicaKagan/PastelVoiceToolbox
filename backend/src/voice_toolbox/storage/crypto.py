"""AES-256-GCM helpers for the storage layer (M5 ticket §4.1).

Encryption lives here (one place) so the M7 MinIO backend can reuse it behind
the same ``StorageBackend`` interface. Each object gets a fresh random nonce;
the stored blob is ``nonce || ciphertext+tag``.
"""

from __future__ import annotations

import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NONCE_LENGTH = 12


def _derive_key(secret: str) -> bytes:
    # Any-length secret -> 32-byte AES-256 key (SHA-256). Production should
    # use a strong random value; the dev default is for local development only.
    return hashlib.sha256(secret.encode("utf-8")).digest()


def encrypt_bytes(data: bytes, secret: str) -> bytes:
    """Encrypt with AES-256-GCM; returns ``nonce || ciphertext+tag``."""
    nonce = os.urandom(NONCE_LENGTH)
    ciphertext = AESGCM(_derive_key(secret)).encrypt(nonce, data, None)
    return nonce + ciphertext


def decrypt_bytes(blob: bytes, secret: str) -> bytes:
    """Decrypt a blob produced by :func:`encrypt_bytes`."""
    nonce, ciphertext = blob[:NONCE_LENGTH], blob[NONCE_LENGTH:]
    return AESGCM(_derive_key(secret)).decrypt(nonce, ciphertext, None)