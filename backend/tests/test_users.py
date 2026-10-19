"""Tests for user profile and consent endpoints (M3 ticket §7.3, §12)."""

from __future__ import annotations


class TestGetMe:
    def test_me_returns_profile(self, client, registered_user):
        headers, email = registered_user()
        response = client.get("/api/users/me", headers=headers)
        assert response.status_code == 200
        body = response.json()
        assert body["email"] == email
        assert body["consent_accepted_at"] is None
        assert body["consent_version"] is None
        # The current code version is exposed so the frontend can compare
        # without hardcoding it (M5 §5.5).
        assert body["current_consent_version"] == 1

    def test_me_requires_auth(self, client):
        assert client.get("/api/users/me").status_code == 401


class TestConsent:
    def test_accept_consent_records_version(self, client, registered_user):
        headers, _ = registered_user()
        response = client.post("/api/users/me/consent", headers=headers)
        assert response.status_code == 200
        assert response.json()["consent_accepted_at"] is not None
        assert response.json()["consent_version"] == 1
        assert response.json()["current_consent_version"] == 1

    def test_consent_is_idempotent(self, client, registered_user):
        headers, _ = registered_user()
        first = client.post("/api/users/me/consent", headers=headers).json()
        second = client.post("/api/users/me/consent", headers=headers).json()
        assert first["consent_accepted_at"] is not None
        assert second["consent_accepted_at"] is not None
        assert first["consent_version"] == 1
        assert second["consent_version"] == 1

    def test_consent_requires_auth(self, client):
        assert client.post("/api/users/me/consent").status_code == 401