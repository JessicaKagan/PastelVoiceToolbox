"""Tests for goal CRUD and components (M2 ticket §7, §8)."""

from __future__ import annotations


def _create_goal(client, headers, name="feminine voice"):
    return client.post(
        "/api/goals",
        headers=headers,
        json={
            "name": name,
            "composition": {"strategy": "weighted_sum"},
            "components": [
                {
                    "goal_type": "f0_target",
                    "config": {"target_f0_range": [180, 220]},
                    "weight": 0.6,
                },
                {"goal_type": "resonance_trend", "config": {}, "weight": 0.4},
            ],
        },
    )


class TestGoalCRUD:
    def test_create_goal(self, client, auth_headers):
        response = _create_goal(client, auth_headers())
        assert response.status_code == 201
        body = response.json()
        assert body["name"] == "feminine voice"
        assert len(body["components"]) == 2

    def test_create_goal_rejects_unknown_goal_type(self, client, auth_headers):
        response = client.post(
            "/api/goals",
            headers=auth_headers(),
            json={
                "name": "bad",
                "components": [{"goal_type": "nonexistent", "config": {}, "weight": 1.0}],
            },
        )
        assert response.status_code == 400

    def test_list_goals(self, client, auth_headers):
        headers = auth_headers()
        _create_goal(client, headers)
        _create_goal(client, headers, name="resonance only")
        response = client.get("/api/goals", headers=headers)
        assert response.status_code == 200
        assert len(response.json()) == 2

    def test_get_goal(self, client, auth_headers):
        headers = auth_headers()
        goal_id = _create_goal(client, headers).json()["id"]
        response = client.get(f"/api/goals/{goal_id}", headers=headers)
        assert response.status_code == 200
        assert response.json()["id"] == goal_id

    def test_create_goal_with_lower_direction(self, client, auth_headers):
        # Lower-pitch goal (issue #48): `direction` is an optional config field
        # that round-trips through the JSONB config.
        headers = auth_headers()
        response = client.post(
            "/api/goals",
            headers=headers,
            json={
                "name": "lower pitch",
                "composition": {"strategy": "weighted_sum"},
                "components": [
                    {
                        "goal_type": "f0_target",
                        "config": {"target_f0_range": [100, 140], "direction": "lower"},
                        "weight": 1.0,
                    }
                ],
            },
        )
        assert response.status_code == 201
        goal_id = response.json()["id"]
        fetched = client.get(f"/api/goals/{goal_id}", headers=headers)
        assert fetched.status_code == 200
        config = fetched.json()["components"][0]["config"]
        assert config["direction"] == "lower"
        assert config["target_f0_range"] == [100, 140]

    def test_create_goal_with_darker_resonance(self, client, auth_headers):
        # Lower-resonance goal (issue #59): `direction` is an optional config
        # field that round-trips through the JSONB config.
        headers = auth_headers()
        response = client.post(
            "/api/goals",
            headers=headers,
            json={
                "name": "lower resonance",
                "composition": {"strategy": "weighted_sum"},
                "components": [
                    {
                        "goal_type": "resonance_trend",
                        "config": {"direction": "darker"},
                        "weight": 1.0,
                    }
                ],
            },
        )
        assert response.status_code == 201
        goal_id = response.json()["id"]
        fetched = client.get(f"/api/goals/{goal_id}", headers=headers)
        assert fetched.status_code == 200
        config = fetched.json()["components"][0]["config"]
        assert config["direction"] == "darker"


class TestComponents:
    def test_add_component(self, client, auth_headers):
        headers = auth_headers()
        goal_id = _create_goal(client, headers).json()["id"]
        response = client.post(
            f"/api/goals/{goal_id}/components",
            headers=headers,
            json={"goal_type": "resonance_trend", "config": {}, "weight": 0.5},
        )
        assert response.status_code == 201
        assert response.json()["goal_type"] == "resonance_trend"

    def test_update_component(self, client, auth_headers):
        headers = auth_headers()
        goal_id = _create_goal(client, headers).json()["id"]
        component_id = client.get(f"/api/goals/{goal_id}", headers=headers).json()["components"][0]["id"]
        response = client.patch(
            f"/api/goals/{goal_id}/components/{component_id}",
            headers=headers,
            json={"goal_type": "f0_target", "config": {"target_f0_range": [190, 210]}, "weight": 0.8},
        )
        assert response.status_code == 200
        assert response.json()["weight"] == 0.8

    def test_remove_component(self, client, auth_headers):
        headers = auth_headers()
        goal_id = _create_goal(client, headers).json()["id"]
        component_id = client.get(f"/api/goals/{goal_id}", headers=headers).json()["components"][0]["id"]
        response = client.delete(f"/api/goals/{goal_id}/components/{component_id}", headers=headers)
        assert response.status_code == 204
        remaining = client.get(f"/api/goals/{goal_id}", headers=headers).json()["components"]
        assert len(remaining) == 1


class TestBaseline:
    def test_re_baseline_without_sessions_rejected(self, client, auth_headers):
        headers = auth_headers()
        goal_id = _create_goal(client, headers).json()["id"]
        response = client.post(f"/api/goals/{goal_id}/baseline", headers=headers)
        assert response.status_code == 400