"""StorageBackend interface.

The interface is the seam that lets M2 use the local filesystem and M7 swap
in MinIO without touching the API or worker code (M2 ticket §9.2).
"""

from __future__ import annotations

from abc import ABC, abstractmethod


class StorageBackend(ABC):
    @abstractmethod
    def save(self, data: bytes, key: str) -> str:
        """Store bytes under a key; return an opaque audio_ref."""

    @abstractmethod
    def load(self, audio_ref: str) -> bytes:
        """Return the bytes for an audio_ref."""

    @abstractmethod
    def delete(self, audio_ref: str) -> None:
        """Delete the object for an audio_ref. No-op if absent."""