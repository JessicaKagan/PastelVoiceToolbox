"""Tests for harmonics-to-noise ratio (HNR) extractors."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.harmonicity import _hnr_mean


def test_hnr_high_for_pure_tone(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    value = _hnr_mean(sound, {})
    # A pure tone has very high HNR (well above 0 dB).
    assert value > 10.0


def test_hnr_lower_with_noise(noisy_tone_wav):
    clean = _hnr_mean(parselmouth.Sound(str(noisy_tone_wav(200.0, snr_db=40.0))), {})
    noisy = _hnr_mean(parselmouth.Sound(str(noisy_tone_wav(200.0, snr_db=10.0))), {})
    assert noisy < clean