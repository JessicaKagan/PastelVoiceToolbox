"""Tests for the storage backend (M2 ticket §9.2; M5 ticket §4.1 encryption)."""

from __future__ import annotations

import pytest
from cryptography.exceptions import InvalidTag

from voice_toolbox.storage.local import LocalStorageBackend


@pytest.fixture()
def storage(tmp_path):
    return LocalStorageBackend(base_dir=tmp_path / "audio")


class TestLocalStorage:
    def test_save_load_roundtrip(self, storage):
        audio_ref = storage.save(b"audio-bytes", "user1/session1/trial.wav")
        assert storage.load(audio_ref) == b"audio-bytes"

    def test_delete_removes_object(self, storage):
        audio_ref = storage.save(b"data", "user1/session1/trial.wav")
        storage.delete(audio_ref)
        with pytest.raises(FileNotFoundError):
            storage.load(audio_ref)

    def test_delete_absent_is_noop(self, storage):
        storage.delete("does/not/exist.wav")  # should not raise

    def test_path_traversal_rejected(self, storage):
        with pytest.raises(ValueError):
            storage.save(b"data", "../../escape.wav")


class TestEncryption:
    def test_save_encrypts_at_rest(self, storage, tmp_path):
        """Bytes on disk are ciphertext, not the plaintext audio."""
        plaintext = b"audio-bytes"
        audio_ref = storage.save(plaintext, "user1/session1/trial.wav")
        raw = (tmp_path / "audio" / audio_ref).read_bytes()
        assert raw != plaintext
        assert plaintext not in raw

    def test_wrong_key_fails_to_decrypt(self, tmp_path):
        """A different key must not decrypt the stored blob."""
        writer = LocalStorageBackend(base_dir=tmp_path / "audio", encryption_key="key-a")
        reader = LocalStorageBackend(base_dir=tmp_path / "audio", encryption_key="key-b")
        audio_ref = writer.save(b"secret-audio", "user1/session1/trial.wav")
        with pytest.raises(InvalidTag):
            reader.load(audio_ref)