"""Tests for the F0 contour endpoint (M4 ticket §4.2)."""

from __future__ import annotations

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Stimulus


def _first_stimulus_id() -> int:
    db = SessionLocal()
    try:
        stimulus = db.query(Stimulus).filter(Stimulus.kind == "vowel").first()
        assert stimulus is not None
        return stimulus.id
    finally:
        db.close()


def _analyzed_session_with_recording(client, headers, sine_wav) -> tuple[int, int]:
    """Create + analyze a session; return (session_id, recording_id).

    The session opts into raw audio: the contour endpoint reads the stored
    FLAC, which the worker deletes for opt-out sessions (M5 ticket §4.2).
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

    assert client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code == 200
    return session_id, recording_id


class TestContour:
    def test_contour_returns_voiced_f0(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, recording_id = _analyzed_session_with_recording(client, headers, sine_wav)

        response = client.get(
            f"/api/sessions/{session_id}/contour?recording_id={recording_id}",
            headers=headers,
        )
        assert response.status_code == 200
        body = response.json()
        assert body["recording_id"] == recording_id
        assert body["feature"] == "f0"
        assert len(body["times"]) == len(body["values"]) > 0
        # A 200 Hz sine → voiced frames near 200 Hz.
        assert 190.0 < body["values"][0] < 210.0

    def test_contour_rejects_unsupported_feature(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, recording_id = _analyzed_session_with_recording(client, headers, sine_wav)

        response = client.get(
            f"/api/sessions/{session_id}/contour?recording_id={recording_id}&feature=formant",
            headers=headers,
        )
        assert response.status_code == 400

    def test_contour_recording_not_in_session_404(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id, _ = _analyzed_session_with_recording(client, headers, sine_wav)
        other_session_id, other_recording_id = _analyzed_session_with_recording(
            client, headers, sine_wav
        )

        response = client.get(
            f"/api/sessions/{session_id}/contour?recording_id={other_recording_id}",
            headers=headers,
        )
        assert response.status_code == 404
        assert other_session_id != session_id

    def test_contour_other_user_404(self, client, registered_user, sine_wav):
        alex_headers, _ = registered_user()
        session_id, recording_id = _analyzed_session_with_recording(client, alex_headers, sine_wav)

        blair_headers, _ = registered_user()
        response = client.get(
            f"/api/sessions/{session_id}/contour?recording_id={recording_id}",
            headers=blair_headers,
        )
        assert response.status_code == 404

    def test_contour_requires_auth(self, client):
        assert client.get("/api/sessions/1/contour?recording_id=1").status_code == 401