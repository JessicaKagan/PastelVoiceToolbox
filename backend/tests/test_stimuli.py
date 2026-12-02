"""Tests for the GET /stimuli endpoint (M3 backend addition) and the
versioned stimulus lookups (issue #71)."""

from __future__ import annotations

import pytest

from voice_toolbox.stimuli import get_stimulus, get_stimulus_set


class TestStimuli:
    def test_list_stimuli_requires_auth(self, client):
        assert client.get("/api/stimuli").status_code == 401

    def test_list_stimuli_returns_seeded_set(self, client, auth_headers):
        response = client.get("/api/stimuli", headers=auth_headers())
        assert response.status_code == 200
        stimuli = response.json()
        # The seed has 3 V1 stimuli (a_v1, i_v1, sentence_v1) and 6 V2
        # (a_v2, i_v2, 3x sentence_v2, passage_v2).
        assert len(stimuli) == 9
        kinds = {s["kind"] for s in stimuli}
        assert kinds == {"vowel", "sentence", "passage"}
        for stimulus in stimuli:
            assert stimulus["id"] > 0
            assert stimulus["version"] in (1, 2)
            assert stimulus["prompt_text"]
            assert "text" in stimulus

    def test_list_stimuli_filters_by_version(self, client, auth_headers):
        headers = auth_headers()

        v1 = client.get("/api/stimuli?version=1", headers=headers)
        assert v1.status_code == 200
        assert len(v1.json()) == 3
        assert {s["version"] for s in v1.json()} == {1}

        v2 = client.get("/api/stimuli?version=2", headers=headers)
        assert v2.status_code == 200
        assert len(v2.json()) == 6
        assert {s["version"] for s in v2.json()} == {2}

    def test_list_stimuli_unknown_version_returns_empty(self, client, auth_headers):
        response = client.get("/api/stimuli?version=99", headers=auth_headers())
        assert response.status_code == 200
        assert response.json() == []

    def test_list_stimuli_v2_has_multiple_sentence_texts(self, client, auth_headers):
        """The multi-text model: 3 sentence stimuli share kind + prompt but
        differ in text (issue #71)."""
        response = client.get("/api/stimuli?version=2", headers=auth_headers())
        assert response.status_code == 200
        sentences = [s for s in response.json() if s["kind"] == "sentence"]
        assert len(sentences) == 3
        prompts = {s["prompt_text"] for s in sentences}
        assert prompts == {"Read the following sentence."}
        texts = {s["text"] for s in sentences}
        assert texts == {
            "The blue spot is on the key again.",
            "How hard did he hit him?",
            "We were away a year ago.",
        }
        assert len({s["id"] for s in sentences}) == 3


class TestStimulusLookups:
    def test_get_stimulus_set_returns_versions(self):
        assert {s.id for s in get_stimulus_set(1)} == {"a_v1", "i_v1", "sentence_v1"}
        assert {s.id for s in get_stimulus_set(2)} == {
            "a_v2",
            "i_v2",
            "sentence_v2_blue_spot",
            "sentence_v2_how_hard",
            "sentence_v2_we_were_away",
            "passage_v2_rainbow",
        }

    def test_get_stimulus_set_unknown_version_raises(self):
        with pytest.raises(KeyError):
            get_stimulus_set(99)

    def test_get_stimulus_searches_all_sets_by_default(self):
        assert get_stimulus("a_v1").version == 1
        assert get_stimulus("a_v2").version == 2
        assert (
            get_stimulus("sentence_v2_blue_spot").text
            == "The blue spot is on the key again."
        )

    def test_get_stimulus_restricts_to_version(self):
        assert get_stimulus("a_v1", version=1).id == "a_v1"
        with pytest.raises(KeyError):
            get_stimulus("a_v1", version=2)

    def test_get_stimulus_unknown_id_raises(self):
        with pytest.raises(KeyError):
            get_stimulus("nope_v9")
