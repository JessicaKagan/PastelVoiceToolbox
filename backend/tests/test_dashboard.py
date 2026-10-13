"""Tests for dashboard routes: summary and trends (M4 ticket §4.1)."""

from __future__ import annotations

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Stimulus


def _create_session(client, headers) -> int:
    response = client.post("/api/sessions", headers=headers, json={"stimulus_set_version": 1})
    assert response.status_code == 201
    return response.json()["id"]


def _first_stimulus_id() -> int:
    db = SessionLocal()
    try:
        stimulus = db.query(Stimulus).filter(Stimulus.kind == "vowel").first()
        assert stimulus is not None
        return stimulus.id
    finally:
        db.close()


def _analyzed_session(client, headers, sine_wav) -> int:
    """Create a session, upload one /a/ trial, analyze it (synchronous in TestClient)."""
    session_id = _create_session(client, headers)
    with open(sine_wav(200.0), "rb") as f:
        response = client.post(
            f"/api/sessions/{session_id}/recordings?stimulus_id={_first_stimulus_id()}",
            headers=headers,
            files={"file": ("trial.wav", f, "audio/wav")},
        )
    assert response.status_code == 201
    assert client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code == 200
    return session_id


class TestTrends:
    def test_trends_returns_analyzed_sessions_with_features(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        session_id = _analyzed_session(client, headers, sine_wav)

        response = client.get("/api/dashboard/trends", headers=headers)
        assert response.status_code == 200
        sessions = response.json()["sessions"]
        assert len(sessions) == 1
        assert sessions[0]["id"] == session_id
        assert sessions[0]["user_session_number"] == 1
        assert "f0_mean_sustained" in sessions[0]["features"]
        assert "f1_a" in sessions[0]["features"]

    def test_trends_excludes_non_analyzed_sessions(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _analyzed_session(client, headers, sine_wav)
        _create_session(client, headers)  # pending, never analyzed

        response = client.get("/api/dashboard/trends", headers=headers)
        assert len(response.json()["sessions"]) == 1

    def test_trends_ordered_oldest_first(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        first = _analyzed_session(client, headers, sine_wav)
        second = _analyzed_session(client, headers, sine_wav)

        response = client.get("/api/dashboard/trends", headers=headers)
        ids = [session["id"] for session in response.json()["sessions"]]
        assert ids == [first, second]

    def test_trends_scoped_to_current_user(self, client, registered_user, sine_wav):
        alex_headers, _ = registered_user()
        _analyzed_session(client, alex_headers, sine_wav)

        blair_headers, _ = registered_user()
        response = client.get("/api/dashboard/trends", headers=blair_headers)
        assert response.json()["sessions"] == []

    def test_trends_requires_auth(self, client):
        assert client.get("/api/dashboard/trends").status_code == 401


class TestDashboardSummary:
    def test_summary_returns_goals_and_sessions(self, client, auth_headers, sine_wav):
        headers = auth_headers()
        _analyzed_session(client, headers, sine_wav)

        response = client.get("/api/dashboard", headers=headers)
        assert response.status_code == 200
        body = response.json()
        assert "goals" in body
        assert "sessions" in body
        assert len(body["sessions"]) == 1
        assert body["sessions"][0]["status"] == "analyzed"
        assert body["sessions"][0]["user_session_number"] == 1

    def test_summary_goals_include_components(self, client, auth_headers):
        headers = auth_headers()
        client.post(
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

        response = client.get("/api/dashboard", headers=headers)
        goals = response.json()["goals"]
        assert len(goals) == 1
        assert goals[0]["components"][0]["goal_type"] == "f0_target"
        assert goals[0]["components"][0]["config"]["target_f0_range"] == [180, 220]