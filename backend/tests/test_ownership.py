"""Tests for ownership isolation: users cannot access each other's data.

Users are created via the ``registered_user`` fixture (unique email per
call); teardown is handled by the ``client`` fixture's per-test DB reset.
"""

from __future__ import annotations

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Stimulus


def _create_goal(client, headers):
    response = client.post(
        "/api/goals",
        headers=headers,
        json={
            "name": "my goal",
            "components": [
                {"goal_type": "f0_target", "config": {"target_f0_range": [180, 220]}, "weight": 1.0}
            ],
        },
    )
    assert response.status_code == 201
    return response.json()["id"]


def _first_vowel_stimulus_id() -> int:
    db = SessionLocal()
    try:
        stimulus = db.query(Stimulus).filter(Stimulus.kind == "vowel").first()
        assert stimulus is not None, "No vowel stimulus seeded"
        return stimulus.id
    finally:
        db.close()


class TestGoalOwnership:
    def test_other_user_cannot_see_or_fetch_goal(self, client, registered_user):
        alex_headers, _ = registered_user()
        harris_headers, _ = registered_user()
        goal_id = _create_goal(client, alex_headers)

        assert client.get("/api/goals", headers=harris_headers).json() == []
        assert client.get(f"/api/goals/{goal_id}", headers=harris_headers).status_code == 404


class TestSessionOwnership:
    def test_other_user_cannot_access_session(self, client, registered_user):
        alex_headers, _ = registered_user()
        harris_headers, _ = registered_user()

        session_id = client.post(
            "/api/sessions", headers=alex_headers, json={"stimulus_set_version": 1}
        ).json()["id"]

        assert client.get(f"/api/sessions/{session_id}", headers=harris_headers).status_code == 404


class TestRecordingOwnership:
    def test_other_user_cannot_delete_recording(self, client, registered_user, sine_wav):
        alex_headers, _ = registered_user()
        harris_headers, _ = registered_user()

        session_id = client.post(
            "/api/sessions", headers=alex_headers, json={"stimulus_set_version": 1}
        ).json()["id"]
        stimulus_id = _first_vowel_stimulus_id()

        with open(sine_wav(200.0), "rb") as f:
            upload = client.post(
                f"/api/sessions/{session_id}/recordings?stimulus_id={stimulus_id}",
                headers=alex_headers,
                files={"file": ("trial.wav", f, "audio/wav")},
            )
        recording_id = upload.json()["id"]

        # Harris cannot delete Alex's recording; Alex can.
        assert client.delete(f"/api/recordings/{recording_id}", headers=harris_headers).status_code == 404
        assert client.delete(f"/api/recordings/{recording_id}", headers=alex_headers).status_code == 204