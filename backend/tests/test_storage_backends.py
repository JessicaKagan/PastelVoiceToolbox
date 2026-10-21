"""Storage-backend contract suite (M7 ticket §5.3).

The whole point of this file: the local and S3 backends must behave IDENTICALLY
to callers, or the storage seam (and anything above it) behaves differently in
dev vs prod. Every test here is parametrized over both backends, so a behavior
added to one backend without the other fails the run — this is the drift
detector.

The S3 leg runs against the SeaweedFS S3 fixture (CI / local compose, see
infra/docker-compose.yml). It is skippable: when the test S3 endpoint env vars
are absent, the S3 cases skip cleanly so a plain `pytest` run (local dev) stays
green without a server. CI sets them and runs the full contract.
"""

from __future__ import annotations

import os

import pytest
from cryptography.exceptions import InvalidTag

from voice_toolbox.storage.local import LocalStorageBackend
from voice_toolbox.storage.s3 import S3StorageBackend

TEST_ENDPOINT = os.environ.get("VOICE_TOOLBOX_TEST_S3_ENDPOINT", "")
TEST_REGION = os.environ.get("VOICE_TOOLBOX_TEST_S3_REGION", "")
TEST_BUCKET = os.environ.get("VOICE_TOOLBOX_TEST_S3_BUCKET", "")
TEST_ACCESS_KEY = os.environ.get("VOICE_TOOLBOX_TEST_S3_ACCESS_KEY", "")
TEST_SECRET_KEY = os.environ.get("VOICE_TOOLBOX_TEST_S3_SECRET_KEY", "")
TEST_BACKEND_KINDS = ["local"]
if TEST_ENDPOINT and TEST_BUCKET:
    TEST_BACKEND_KINDS.append("s3")

s3_missing = pytest.mark.skipif(
    "s3" not in TEST_BACKEND_KINDS,
    reason="S3 leg requires VOICE_TOOLBOX_TEST_S3_* env vars (MinIO in CI)",
)


def _make_local(tmp_path) -> LocalStorageBackend:
    return LocalStorageBackend(base_dir=tmp_path / "audio")


def _make_s3() -> S3StorageBackend:
    return S3StorageBackend(
        endpoint_url=TEST_ENDPOINT,
        region=TEST_REGION or None,
        bucket=f"{TEST_BUCKET}-contract",
        access_key=TEST_ACCESS_KEY or None,
        secret_key=TEST_SECRET_KEY or None,
        auto_create_bucket=True,
    )


@pytest.fixture(params=TEST_BACKEND_KINDS)
def storage(request, tmp_path):
    """A backend instance of each configured kind."""
    if request.param == "local":
        yield _make_local(tmp_path)
    elif request.param == "s3":
        yield _make_s3()


class TestStorageContract:
    def test_save_load_roundtrip(self, storage):
        audio_ref = storage.save(b"audio-bytes", "user1/session1/trial.flac")
        assert audio_ref == "user1/session1/trial.flac"
        assert storage.load(audio_ref) == b"audio-bytes"

    def test_binary_data_roundtrip(self, storage):
        """Non-trivial binary (encrypted FLAC) survives byte-for-byte."""
        payload = bytes(range(256)) * 64  # all byte values, repeated
        audio_ref = storage.save(payload, "user1/session2/2.flac")
        assert storage.load(audio_ref) == payload

    def test_empty_payload_roundtrip(self, storage):
        audio_ref = storage.save(b"", "user1/session3/empty.flac")
        assert storage.load(audio_ref) == b""

    def test_delete_removes_object(self, storage):
        audio_ref = storage.save(b"data", "user1/session1/trial.flac")
        storage.delete(audio_ref)
        with pytest.raises(FileNotFoundError):
            storage.load(audio_ref)

    def test_delete_absent_is_noop(self, storage):
        storage.delete("does/not/exist.flac")  # must not raise

    def test_overwrite_same_key(self, storage):
        audio_ref = storage.save(b"first", "user1/session1/trial.flac")
        audio_ref2 = storage.save(b"second", "user1/session1/trial.flac")
        assert audio_ref == audio_ref2
        assert storage.load(audio_ref) == b"second"

    def test_encryption_at_rest(self, storage, tmp_path):
        """Stored bytes differ from plaintext for both backends.

        For local we can read the file directly; for S3 we fetch the raw object
        via the client to confirm what's on the bucket is ciphertext.
        """
        plaintext = b"secret-audio"
        audio_ref = storage.save(plaintext, "user1/session1/trial.flac")
        if isinstance(storage, LocalStorageBackend):
            raw = (tmp_path / "audio" / audio_ref).read_bytes()
        else:
            raw = storage.client.get_object(Bucket=storage.bucket, Key=audio_ref)[
                "Body"
            ].read()
        assert plaintext not in raw

    def test_wrong_key_fails_to_decrypt(self, storage, tmp_path):
        """A different encryption key must not decrypt the stored blob."""
        if isinstance(storage, LocalStorageBackend):
            writer = LocalStorageBackend(
                base_dir=tmp_path / "audio", encryption_key="key-a"
            )
            reader = LocalStorageBackend(
                base_dir=tmp_path / "audio", encryption_key="key-b"
            )
        else:
            writer = S3StorageBackend(
                endpoint_url=TEST_ENDPOINT,
                region=TEST_REGION or None,
                bucket=f"{TEST_BUCKET}-contract",
                access_key=TEST_ACCESS_KEY or None,
                secret_key=TEST_SECRET_KEY or None,
                auto_create_bucket=True,
                encryption_key="key-a",
            )
            reader = S3StorageBackend(
                endpoint_url=TEST_ENDPOINT,
                region=TEST_REGION or None,
                bucket=f"{TEST_BUCKET}-contract",
                access_key=TEST_ACCESS_KEY or None,
                secret_key=TEST_SECRET_KEY or None,
                auto_create_bucket=True,
                encryption_key="key-b",
            )
        audio_ref = writer.save(b"secret-audio", "user1/session1/trial.flac")
        with pytest.raises(InvalidTag):
            reader.load(audio_ref)


@s3_missing
class TestS3Specific:
    """S3-only guardrails (path traversal is a local-filesystem concept)."""

    def test_missing_key_raises_filenotfound(self):
        storage = _make_s3()
        with pytest.raises(FileNotFoundError):
            storage.load("does/not/exist.flac")
