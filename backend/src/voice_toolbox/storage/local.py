"""Local filesystem StorageBackend (dev default).

M7 adds the S3-compatible backend (:mod:`voice_toolbox.storage.s3`) behind the
same interface; ``get_storage()`` in :mod:`voice_toolbox.storage` selects by
config. Files here are stored under ``settings.audio_storage_dir``; the
audio_ref is a relative path within that directory. Raw audio is encrypted at
rest (AES-256-GCM, M5 ticket §4.1) via :mod:`voice_toolbox.storage.crypto`.
"""

from __future__ import annotations

from pathlib import Path

from voice_toolbox.config import settings
from voice_toolbox.storage.base import StorageBackend
from voice_toolbox.storage.crypto import decrypt_bytes, encrypt_bytes


class LocalStorageBackend(StorageBackend):
    def __init__(
        self,
        base_dir: str | Path | None = None,
        encryption_key: str | None = None,
    ) -> None:
        self.base_dir = Path(base_dir or settings.audio_storage_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        # Injectable for tests (wrong-key case); defaults to the app key.
        self.encryption_key = encryption_key or settings.encryption_key

    def _resolve(self, audio_ref: str) -> Path:
        # Guard against path traversal: the ref must stay inside base_dir.
        path = (self.base_dir / audio_ref).resolve()
        if not path.is_relative_to(self.base_dir.resolve()):
            raise ValueError(f"Invalid audio_ref: {audio_ref!r}")
        return path

    def save(self, data: bytes, key: str) -> str:
        path = self._resolve(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(encrypt_bytes(data, self.encryption_key))
        return key

    def load(self, audio_ref: str) -> bytes:
        return decrypt_bytes(self._resolve(audio_ref).read_bytes(), self.encryption_key)

    def delete(self, audio_ref: str) -> None:
        path = self._resolve(audio_ref)
        if path.exists():
            path.unlink()


_storage: LocalStorageBackend | None = None


def get_storage() -> LocalStorageBackend:
    """Return the process-wide storage backend."""
    global _storage
    if _storage is None:
        _storage = LocalStorageBackend()
    return _storage