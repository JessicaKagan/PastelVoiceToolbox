"""Tests for spectral extractors."""

from __future__ import annotations

import parselmouth
import pytest

from voice_toolbox.features.spectral import _spectral_centroid


def test_spectral_centroid_near_tone_frequency(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(500.0)))
    centroid = _spectral_centroid(sound, {})
    # A pure tone's spectral centroid is at (or near) the tone frequency.
    assert centroid == pytest.approx(500.0, abs=50.0)