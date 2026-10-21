"""S3-compatible StorageBackend (production; DO Spaces / MinIO, M7 ticket §5.3).

Swaps in behind the same ``StorageBackend`` interface as the local filesystem
backend (M2 ticket §9.2 seam). The audio_ref is the S3 object key. Raw audio is
encrypted at rest (AES-256-GCM, M5 ticket §4.1) via
:mod:`voice_toolbox.storage.crypto` — the S3 backend encrypts before upload and
decrypts after download, identical to the local backend.

The two backends are kept from drifting by the shared contract test suite
(``tests/test_storage_backends.py``), which runs the same assertions against
both.
"""

from __future__ import annotations

import boto3
import botocore.exceptions
from botocore.client import BaseClient

from voice_toolbox.config import settings
from voice_toolbox.storage.base import StorageBackend
from voice_toolbox.storage.crypto import decrypt_bytes, encrypt_bytes


class S3StorageBackend(StorageBackend):
    def __init__(
        self,
        *,
        endpoint_url: str | None = None,
        region: str | None = None,
        bucket: str | None = None,
        access_key: str | None = None,
        secret_key: str | None = None,
        encryption_key: str | None = None,
        auto_create_bucket: bool = True,
    ) -> None:
        self.endpoint_url = endpoint_url or settings.s3_endpoint_url
        self.region = region or settings.s3_region
        self.bucket = bucket or settings.s3_bucket
        self.encryption_key = encryption_key or settings.encryption_key

        if not self.endpoint_url or not self.bucket:
            raise ValueError(
                "S3StorageBackend requires s3_endpoint_url and s3_bucket "
                "(set VOICE_TOOLBOX_S3_* or pass explicit args)"
            )

        self.client: BaseClient = boto3.client(
            "s3",
            endpoint_url=self.endpoint_url,
            region_name=self.region or None,
            aws_access_key_id=access_key or settings.s3_access_key or None,
            aws_secret_access_key=secret_key or settings.s3_secret_key or None,
        )

        if auto_create_bucket:
            self._ensure_bucket()

    def _ensure_bucket(self) -> None:
        """Create the bucket if absent (MinIO dev / CI); no-op when present.

        In production the DO Spaces bucket is provisioned by the owner and this
        call is a cheap no-op.
        """
        try:
            self.client.head_bucket(Bucket=self.bucket)
        except botocore.exceptions.ClientError as exc:
            if exc.response.get("Error", {}).get("Code") != "404":
                # Bucket exists but is unreachable (e.g., wrong endpoint/perms) —
                # let the real call fail with a clear error rather than masking it.
                return
            try:
                self.client.create_bucket(Bucket=self.bucket)
            except botocore.exceptions.ClientError:
                # Race with another creator or mismatched region for the
                # endpoint (DO Spaces create requires no region config) —
                # surface the original path; the next head/put will confirm.
                pass

    def _raise_if_missing(self, audio_ref: str) -> None:
        """Translate a missing-object S3 error into FileNotFoundError so both
        backends behave identically to callers (contract-suite requirement)."""
        raise FileNotFoundError(f"No such object: {self.bucket}/{audio_ref}")

    def save(self, data: bytes, key: str) -> str:
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=encrypt_bytes(data, self.encryption_key),
        )
        return key

    def load(self, audio_ref: str) -> bytes:
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=audio_ref)
        except botocore.exceptions.ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "NoSuchKey":
                self._raise_if_missing(audio_ref)
            raise
        return decrypt_bytes(response["Body"].read(), self.encryption_key)

    def delete(self, audio_ref: str) -> None:
        # S3 delete-object is idempotent: no-op when the key is absent, matching
        # the local backend's delete semantics.
        self.client.delete_object(Bucket=self.bucket, Key=audio_ref)


_storage: S3StorageBackend | None = None


def get_s3_storage() -> S3StorageBackend:
    """Return the process-wide S3 backend."""
    global _storage
    if _storage is None:
        _storage = S3StorageBackend()
    return _storage
