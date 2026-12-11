"""Tests for the scheduled purge sweep (issue #33).

Covers the pure purge function, the standalone sweep runner, and the
APScheduler wiring in the RQ worker.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from voice_toolbox.config import settings
from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Recording, Session as VoiceSession
from voice_toolbox.db.models import Stimulus
from voice_toolbox.storage import get_storage
from voice_toolbox.workers.purge import (
    delete_stale_pending_sessions,
    purge_expired_recordings,
    run_purge_sweep,
)
from voice_toolbox.workers.rq_worker import build_scheduler


def _first_stimulus_id() -> int:
    db = SessionLocal()
    try:
        stimulus = db.query(Stimulus).filter(Stimulus.kind == "vowel").first()
        assert stimulus is not None
        return stimulus.id
    finally:
        db.close()


def _analyzed_session(client, headers, sine_wav) -> tuple[int, int, str]:
    """Create an opt-in session, upload one trial, analyze.

    Returns (session_id, recording_id, audio_ref). Opt-in so the audio exists
    for purge assertions.
    """
    response = client.post(
        "/api/sessions",
        headers=headers,
        json={"stimulus_set_version": 1, "raw_audio_opt_in": True},
    )
    assert response.status_code == 201
    session_id = response.json()["id"]
    with open(sine_wav(200.0), "rb") as f:
        upload = client.post(
            f"/api/sessions/{session_id}/recordings?stimulus_id={_first_stimulus_id()}",
            headers=headers,
            files={"file": ("trial.wav", f, "audio/wav")},
        )
    assert upload.status_code == 201
    recording_id = upload.json()["id"]
    audio_ref = upload.json()["audio_ref"]
    assert (
        client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code == 200
    )
    return session_id, recording_id, audio_ref


def _backdate_deleted_at(recording_id: int, minutes: int = 20) -> None:
    """Set a recording's deleted_at into the past (past the grace period)."""
    db = SessionLocal()
    try:
        recording = db.get(Recording, recording_id)
        assert recording is not None
        recording.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(
            minutes=minutes
        )
        db.commit()
    finally:
        db.close()


class TestPurgeSweep:
    def test_purge_expired_removes_audio_and_row(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _, recording_id, audio_ref = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )
        _backdate_deleted_at(recording_id)

        db = SessionLocal()
        try:
            count = purge_expired_recordings(db)
        finally:
            db.close()
        assert count == 1

        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)
        db = SessionLocal()
        try:
            assert db.get(Recording, recording_id) is None
        finally:
            db.close()

    def test_purge_keeps_within_grace(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _, recording_id, audio_ref = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )
        # deleted_at is "now" (within grace) — do NOT backdate.

        db = SessionLocal()
        try:
            count = purge_expired_recordings(db)
        finally:
            db.close()
        assert count == 0

        # Audio and row are still present so the undo window works.
        get_storage().load(audio_ref)
        db = SessionLocal()
        try:
            assert db.get(Recording, recording_id) is not None
        finally:
            db.close()

    def test_run_purge_sweep_opens_own_session(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _, recording_id, audio_ref = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )
        _backdate_deleted_at(recording_id)

        assert run_purge_sweep() == 1

        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)
        db = SessionLocal()
        try:
            assert db.get(Recording, recording_id) is None
        finally:
            db.close()

    def test_build_scheduler_registers_purge_job(self):
        scheduler = build_scheduler()
        try:
            job = scheduler.get_job("purge_sweep")
            assert job is not None
            assert job.func is run_purge_sweep
            assert job.trigger.interval == timedelta(
                minutes=settings.purge_sweep_interval_minutes
            )
        finally:
            if scheduler.running:
                scheduler.shutdown(wait=False)


class TestStalePendingCleanup:
    """Stale-pending session cleanup (issue #79): hard-delete after TTL."""

    def _create_pending(self, client, headers) -> int:
        response = client.post(
            "/api/sessions", headers=headers, json={"stimulus_set_version": 1}
        )
        assert response.status_code == 201
        return response.json()["id"]

    def _backdate_created_at(self, session_id: int, hours: int) -> None:
        db = SessionLocal()
        try:
            session = db.get(VoiceSession, session_id)
            assert session is not None
            session.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(
                hours=hours
            )
            db.commit()
        finally:
            db.close()

    def test_deletes_stale_pending(self, client, auth_headers):
        headers = auth_headers()
        session_id = self._create_pending(client, headers)
        self._backdate_created_at(session_id, hours=settings.pending_session_ttl_hours + 1)

        db = SessionLocal()
        try:
            count = delete_stale_pending_sessions(db)
        finally:
            db.close()
        assert count == 1
        db = SessionLocal()
        try:
            assert db.get(VoiceSession, session_id) is None
        finally:
            db.close()

    def test_keeps_fresh_pending(self, client, auth_headers):
        headers = auth_headers()
        session_id = self._create_pending(client, headers)
        # created_at is "now" (within TTL) — do NOT backdate.

        db = SessionLocal()
        try:
            count = delete_stale_pending_sessions(db)
        finally:
            db.close()
        assert count == 0
        db = SessionLocal()
        try:
            assert db.get(VoiceSession, session_id) is not None
        finally:
            db.close()

    def test_stale_pending_deletes_audio(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = self._create_pending(client, headers)
        with open(sine_wav(200.0), "rb") as f:
            upload = client.post(
                f"/api/sessions/{session_id}/recordings?stimulus_id={_first_stimulus_id()}",
                headers=headers,
                files={"file": ("trial.wav", f, "audio/wav")},
            )
        assert upload.status_code == 201
        audio_ref = upload.json()["audio_ref"]
        self._backdate_created_at(session_id, hours=settings.pending_session_ttl_hours + 1)

        db = SessionLocal()
        try:
            count = delete_stale_pending_sessions(db)
        finally:
            db.close()
        assert count == 1
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)