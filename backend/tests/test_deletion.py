"""Tests for soft-delete, undelete, and purge (M5 ticket §4.3)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Goal, Recording, Session as VoiceSession
from voice_toolbox.db.models import Stimulus, User, UserConsent
from voice_toolbox.storage import get_storage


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
    for contour/purge assertions.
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


class TestSoftDelete:
    def test_delete_hides_recording_from_report_and_contour(
        self, client, auth_headers, sine_wav
    ):
        headers = auth_headers()
        session_id, recording_id, _ = _analyzed_session(client, headers, sine_wav)

        response = client.delete(f"/api/recordings/{recording_id}", headers=headers)
        assert response.status_code == 204

        report = client.get(f"/api/sessions/{session_id}/report", headers=headers)
        assert report.json()["recordings"] == []

        contour = client.get(
            f"/api/sessions/{session_id}/contour?recording_id={recording_id}",
            headers=headers,
        )
        assert contour.status_code == 404

    def test_undelete_restores_within_grace(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, recording_id, _ = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )

        response = client.post(f"/api/recordings/{recording_id}/undelete", headers=headers)
        assert response.status_code == 204

        report = client.get(f"/api/sessions/{session_id}/report", headers=headers)
        assert len(report.json()["recordings"]) == 1

    def test_undelete_after_purge_404(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, recording_id, _ = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )
        _backdate_deleted_at(recording_id)

        # A read triggers the lazy purge; the row is gone, so undelete 404s.
        client.get(f"/api/sessions/{session_id}/report", headers=headers)
        assert (
            client.post(f"/api/recordings/{recording_id}/undelete", headers=headers).status_code
            == 404
        )

    def test_purge_removes_audio_and_row(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, recording_id, audio_ref = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )
        _backdate_deleted_at(recording_id)

        # A read triggers the lazy purge: audio object and row are removed.
        client.get(f"/api/sessions/{session_id}/report", headers=headers)
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)
        db = SessionLocal()
        try:
            assert db.get(Recording, recording_id) is None
        finally:
            db.close()

    def test_trends_exclude_soft_deleted_features(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _, recording_id, _ = _analyzed_session(client, headers, sine_wav)
        assert (
            client.delete(f"/api/recordings/{recording_id}", headers=headers).status_code
            == 204
        )

        trends = client.get("/api/dashboard/trends", headers=headers)
        sessions = trends.json()["sessions"]
        assert len(sessions) == 1
        assert "f0_mean_sustained" not in sessions[0]["features"]


class TestAccountDeletion:
    def test_delete_me_removes_all_data(self, client, registered_user, sine_wav):
        """DELETE /users/me removes the account, rows, and audio (M5 §4.3)."""
        headers, email = registered_user()
        session_id, recording_id, audio_ref = _analyzed_session(client, headers, sine_wav)
        goal_response = client.post(
            "/api/goals",
            headers=headers,
            json={
                "name": "Raise pitch",
                "composition": {"strategy": "weighted_sum"},
                "components": [
                    {
                        "goal_type": "f0_target",
                        "config": {"target_f0_range": [180, 220]},
                        "weight": 1.0,
                    }
                ],
            },
        )
        assert goal_response.status_code == 201
        goal_id = goal_response.json()["id"]
        user_id = client.get("/api/users/me", headers=headers).json()["id"]
        assert client.post("/api/users/me/consent", headers=headers).status_code == 200

        response = client.delete("/api/users/me", headers=headers)
        assert response.status_code == 204

        # The old token no longer resolves to a user.
        assert client.get("/api/users/me", headers=headers).status_code == 401

        # Audio object is gone.
        with pytest.raises(FileNotFoundError):
            get_storage().load(audio_ref)

        # Rows are gone (including consent rows, M5 §4.4).
        db = SessionLocal()
        try:
            user = db.query(User).filter(User.email == email).first()
            assert user is None
            assert db.get(VoiceSession, session_id) is None
            assert db.get(Recording, recording_id) is None
            assert db.get(Goal, goal_id) is None
            assert db.query(UserConsent).filter(UserConsent.user_id == user_id).first() is None
        finally:
            db.close()