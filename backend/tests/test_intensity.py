"""Tests for intensity extractors."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.intensity import _intensity_mean


def test_intensity_mean_positive_for_tone(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0, amplitude=0.5)))
    value = _intensity_mean(sound, {})
    # A 0.5-amplitude tone has a clearly positive dB value.
    assert value > 0.0


def test_intensity_louder_tone_is_higher(sine_wav):
    quiet = _intensity_mean(parselmouth.Sound(str(sine_wav(200.0, amplitude=0.1))), {})
    loud = _intensity_mean(parselmouth.Sound(str(sine_wav(200.0, amplitude=0.9))), {})
    assert loud > quiet