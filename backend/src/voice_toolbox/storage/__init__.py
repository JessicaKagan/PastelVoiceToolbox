"""Storage subpackage: audio storage behind a pluggable interface.

M2 uses the local filesystem backend; M7 swaps in S3-compatible object storage
(DO Spaces in production, MinIO for CI/dev) behind the same interface (M2
ticket §3 deviation, M7 ticket §5.3). The active backend is selected by
``settings.storage_backend``; both implement the same contract and are kept in
agreement by the shared contract test suite (``tests/test_storage_backends.py``).
"""

from __future__ import annotations

from voice_toolbox.config import settings
from voice_toolbox.storage.base import StorageBackend
from voice_toolbox.storage.local import LocalStorageBackend, get_storage as _get_local
from voice_toolbox.storage.s3 import S3StorageBackend, get_s3_storage as _get_s3

__all__ = [
    "StorageBackend",
    "LocalStorageBackend",
    "S3StorageBackend",
    "get_storage",
]


def get_storage() -> StorageBackend:
    """Return the process-wide storage backend selected by config.

    ``storage_backend=local`` (dev default) → filesystem; ``storage_backend=s3``
    → S3-compatible object storage. The caller is agnostic to the choice — the
    storage contract is identical (that is the point of the seam).
    """
    if settings.storage_backend == "s3":
        return _get_s3()
    return _get_local()
