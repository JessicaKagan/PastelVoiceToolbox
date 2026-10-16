"""Tests for auth: register, login, JWT (M2 ticket �6)."""

from __future__ import annotations


class TestRegister:
    def test_register_returns_token(self, client):
        response = client.post(
            "/api/auth/register",
            json={"email": "alex@example.com", "password": "password123456"},
        )
        assert response.status_code == 201
        body = response.json()
        assert body["token_type"] == "bearer"
        assert body["access_token"]

    def test_duplicate_email_conflicts(self, client):
        payload = {"email": "dup@example.com", "password": "password123456"}
        assert client.post("/api/auth/register", json=payload).status_code == 201
        assert client.post("/api/auth/register", json=payload).status_code == 409

    def test_short_password_rejected(self, client):
        response = client.post(
            "/api/auth/register",
            json={"email": "short@example.com", "password": "short"},
        )
        assert response.status_code == 422


class TestLogin:
    def test_login_success(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "login@example.com", "password": "password123456"},
        )
        response = client.post(
            "/api/auth/login",
            json={"email": "login@example.com", "password": "password123456"},
        )
        assert response.status_code == 200
        assert response.json()["access_token"]

    def test_wrong_password_rejected(self, client):
        client.post(
            "/api/auth/register",
            json={"email": "wrong@example.com", "password": "password123456"},
        )
        response = client.post(
            "/api/auth/login",
            json={"email": "wrong@example.com", "password": "wrongpass"},
        )
        assert response.status_code == 401


class TestTokenProtection:
    def test_protected_route_requires_token(self, client):
        # HTTPBearer rejects requests with no Authorization header.
        assert client.get("/api/goals").status_code == 401

    def test_protected_route_rejects_invalid_token(self, client):
        response = client.get("/api/goals", headers={"Authorization": "Bearer not-a-jwt"})
        assert response.status_code == 401


class TestRefreshTokens:
    """In-memory access + httpOnly refresh cookie (M5 ticket �4.5)."""

    def _register(self, client, email="refresh@example.com") -> None:
        response = client.post(
            "/api/auth/register",
            json={"email": email, "password": "password123456"},
        )
        assert response.status_code == 201

    def test_login_sets_http_only_refresh_cookie(self, client):
        self._register(client)
        response = client.post(
            "/api/auth/login",
            json={"email": "refresh@example.com", "password": "password123456"},
        )
        assert response.status_code == 200
        set_cookie = response.headers.get("set-cookie", "").lower()
        assert "refresh_token=" in set_cookie
        assert "httponly" in set_cookie
        assert "samesite=lax" in set_cookie

    def test_refresh_returns_new_access_token(self, client):
        self._register(client)
        client.post(
            "/api/auth/login",
            json={"email": "refresh@example.com", "password": "password123456"},
        )
        response = client.post("/api/auth/refresh")
        assert response.status_code == 200
        assert response.json()["access_token"]

    def test_refresh_rotates_token(self, client):
        self._register(client)
        login = client.post(
            "/api/auth/login",
            json={"email": "refresh@example.com", "password": "password123456"},
        )
        old_token = login.cookies.get("refresh_token")
        assert old_token

        refreshed = client.post("/api/auth/refresh")
        assert refreshed.status_code == 200
        new_token = refreshed.cookies.get("refresh_token")
        assert new_token and new_token != old_token

        # The old token is invalidated: reuse is rejected.
        client.cookies.set("refresh_token", old_token)
        assert client.post("/api/auth/refresh").status_code == 401

    def test_refresh_without_cookie_401(self, client):
        assert client.post("/api/auth/refresh").status_code == 401

    def test_refresh_rejects_cross_origin(self, client):
        self._register(client)
        client.post(
            "/api/auth/login",
            json={"email": "refresh@example.com", "password": "password123456"},
        )
        response = client.post(
            "/api/auth/refresh", headers={"origin": "http://evil.example"}
        )
        assert response.status_code == 403

    def test_logout_invalidates_refresh(self, client):
        self._register(client)
        client.post(
            "/api/auth/login",
            json={"email": "refresh@example.com", "password": "password123456"},
        )
        assert client.post("/api/auth/logout").status_code == 204
        assert client.post("/api/auth/refresh").status_code == 401