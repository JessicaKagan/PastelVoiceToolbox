"""Storage subpackage: audio storage behind a pluggable interface.

M2 uses the local filesystem backend; MinIO (S3-compatible) swaps in at M7
behind the same interface (M2 ticket §3 deviation).
"""

from voice_toolbox.storage.base import StorageBackend
from voice_toolbox.storage.local import LocalStorageBackend, get_storage

__all__ = ["StorageBackend", "LocalStorageBackend", "get_storage"]