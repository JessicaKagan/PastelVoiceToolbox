"""Tests for the GET /stimuli endpoint (M3 backend addition)."""

from __future__ import annotations


class TestStimuli:
    def test_list_stimuli_requires_auth(self, client):
        assert client.get("/api/stimuli").status_code == 401

    def test_list_stimuli_returns_seeded_set(self, client, auth_headers):
        response = client.get("/api/stimuli", headers=auth_headers())
        assert response.status_code == 200
        stimuli = response.json()
        # The seed has a_v1, i_v1, sentence_v1.
        assert len(stimuli) == 3
        kinds = {s["kind"] for s in stimuli}
        assert kinds == {"vowel", "sentence"}
        for stimulus in stimuli:
            assert stimulus["id"] > 0
            assert stimulus["version"] == 1
            assert stimulus["prompt_text"]