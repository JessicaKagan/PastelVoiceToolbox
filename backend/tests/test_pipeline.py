"""Tests for pipeline orchestration (load → check → extract → aggregate)."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.catalog import EXTRACTOR_VERSION
from voice_toolbox.pipeline import analyze_recording, analyze_session
from voice_toolbox.stimuli import get_stimulus


def test_analyze_recording_produces_features(sine_wav):
    stimulus = get_stimulus("a_v1")
    vector = analyze_recording(str(sine_wav(200.0)), stimulus)
    assert vector.quality.passed
    assert vector.extractor_version == EXTRACTOR_VERSION
    assert "f0_mean_sustained" in vector.features
    assert vector.params == {}


def test_analyze_recording_rejects_bad_audio(silence_wav):
    stimulus = get_stimulus("a_v1")
    vector = analyze_recording(str(silence_wav()), stimulus)
    assert not vector.quality.passed
    assert vector.features == {}


def test_analyze_session_median_aggregates_trials(sine_wav):
    stimulus = get_stimulus("a_v1")
    # Three trials at slightly different F0; the median should be the middle.
    recordings = [
        (str(sine_wav(198.0)), stimulus),
        (str(sine_wav(200.0)), stimulus),
        (str(sine_wav(202.0)), stimulus),
    ]
    vectors = analyze_session(recordings)
    assert len(vectors) == 1
    vector = vectors[0]
    assert vector.stimulus_id == "a_v1"
    assert 199.0 < vector.features["f0_mean_sustained"] < 201.0


def test_analyze_session_groups_by_stimulus(sine_wav):
    a_stimulus = get_stimulus("a_v1")
    i_stimulus = get_stimulus("i_v1")
    recordings = [
        (str(sine_wav(200.0)), a_stimulus),
        (str(sine_wav(200.0)), i_stimulus),
    ]
    vectors = analyze_session(recordings)
    assert {v.stimulus_id for v in vectors} == {"a_v1", "i_v1"}