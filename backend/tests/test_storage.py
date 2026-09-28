"""Tests for the storage backend (M2 ticket §9.2)."""

from __future__ import annotations

import pytest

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