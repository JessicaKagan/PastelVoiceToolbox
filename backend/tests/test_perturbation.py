"""Tests for perturbation (jitter/shimmer) extractors."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.perturbation import _jitter_local, _shimmer_local


def test_jitter_nonzero_for_jittered_tone(jittered_tone_wav):
    sound = parselmouth.Sound(str(jittered_tone_wav(jitter_ratio=0.01)))
    value = _jitter_local(sound, {})
    assert value > 0.0
    assert value < 0.1  # plausible jitter range


def test_shimmer_nonzero_for_jittered_tone(jittered_tone_wav):
    sound = parselmouth.Sound(str(jittered_tone_wav(jitter_ratio=0.01)))
    value = _shimmer_local(sound, {})
    assert value > 0.0
    assert value < 1.0  # plausible shimmer range