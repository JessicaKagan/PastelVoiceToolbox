"""Tests for per-user rate limiting (issue #27).

Tests run against the in-memory store (no Redis in the test env), which is the
intended dev/test fallback. The ``client`` fixture resets the store per test.
Limits are monkeypatched to small values so each test trips a bucket without
issuing dozens of requests.
"""

from __future__ import annotations

import time

from voice_toolbox.config import settings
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
        assert stimulus is not None, "No vowel stimulus seeded"
        return stimulus.id
    finally:
        db.close()


def _upload_trial(client, headers, session_id, stimulus_id, path):
    with open(path, "rb") as f:
        return client.post(
            f"/api/sessions/{session_id}/recordings?stimulus_id={stimulus_id}",
            headers=headers,
            files={"file": ("trial.wav", f, "audio/wav")},
        )


class TestSessionBucket:
    def test_429_at_limit_plus_one(self, client, auth_headers, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_session_limit", 2)
        headers = auth_headers()
        for _ in range(2):
            assert (
                client.post("/api/sessions", headers=headers, json={"stimulus_set_version": 1}).status_code
                == 201
            )
        response = client.post("/api/sessions", headers=headers, json={"stimulus_set_version": 1})
        assert response.status_code == 429
        assert response.json()["detail"].startswith("Rate limit exceeded.")


class TestUploadBucket:
    def test_429_at_limit_plus_one(self, client, auth_headers, sine_wav, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_upload_limit", 2)
        headers = auth_headers()
        session_id = _create_session(client, headers)
        stimulus_id = _first_stimulus_id()
        for _ in range(2):
            assert _upload_trial(client, headers, session_id, stimulus_id, sine_wav(200.0)).status_code == 201
        response = _upload_trial(client, headers, session_id, stimulus_id, sine_wav(200.0))
        assert response.status_code == 429


class TestAnalyzeBucket:
    def test_429_at_limit_plus_one(self, client, auth_headers, sine_wav, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_analyze_limit", 2)
        headers = auth_headers()
        session_id = _create_session(client, headers)
        _upload_trial(client, headers, session_id, _first_stimulus_id(), sine_wav(200.0))
        for _ in range(2):
            assert client.post(f"/api/sessions/{session_id}/analyze", headers=headers).status_code == 200
        response = client.post(f"/api/sessions/{session_id}/analyze", headers=headers)
        assert response.status_code == 429


class TestGeneralBucket:
    def test_429_at_limit_plus_one(self, client, auth_headers, monkeypatch):
        """The general catch-all trips independently of any specific bucket.

        Requests are spread across different authenticated GET endpoints so no
        path-specific bucket matches; only the general bucket is checked.
        """
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 2)
        headers = auth_headers()
        assert client.get("/api/stimuli", headers=headers).status_code == 200
        assert client.get("/api/dashboard", headers=headers).status_code == 200
        response = client.get("/api/goals", headers=headers)
        assert response.status_code == 429


class TestRetryAfterHeaders:
    def test_429_headers(self, client, auth_headers, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 1)
        headers = auth_headers()
        client.get("/api/stimuli", headers=headers)
        response = client.get("/api/dashboard", headers=headers)
        assert response.status_code == 429

        retry_after = int(response.headers["Retry-After"])
        assert retry_after >= 1
        reset = int(response.headers["X-RateLimit-Reset"])
        assert reset > int(time.time())
        assert response.headers["X-RateLimit-Remaining"] == "0"
        assert response.headers["X-RateLimit-Limit"] == "1"


class TestPerUserIsolation:
    def test_buckets_are_per_user(self, client, registered_user, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 1)
        a_headers, _ = registered_user()
        b_headers, _ = registered_user()

        client.get("/api/stimuli", headers=a_headers)  # A consumes its single request
        assert client.get("/api/dashboard", headers=a_headers).status_code == 429
        # B is unaffected by A's usage.
        assert client.get("/api/goals", headers=b_headers).status_code == 200


class TestExemptions:
    def test_health_and_options_exempt(self, client, auth_headers, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 1)
        headers = auth_headers()
        # Health is exempt even for an authenticated user, regardless of count.
        for _ in range(5):
            assert client.get("/api/health", headers=headers).status_code == 200
        # OPTIONS preflight is exempt (never 429).
        assert client.options("/api/sessions", headers=headers).status_code != 429


class TestDisabledFlag:
    def test_no_429_when_disabled(self, client, auth_headers, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_enabled", False)
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 1)
        headers = auth_headers()
        for _ in range(3):
            assert client.get("/api/stimuli", headers=headers).status_code == 200


class TestWindowReset:
    def test_window_resets(self, client, auth_headers, monkeypatch):
        monkeypatch.setattr(settings, "rate_limit_requests_limit", 1)
        monkeypatch.setattr(settings, "rate_limit_requests_window_seconds", 1)
        headers = auth_headers()
        client.get("/api/stimuli", headers=headers)
        assert client.get("/api/dashboard", headers=headers).status_code == 429
        time.sleep(1.1)
        assert client.get("/api/goals", headers=headers).status_code == 200