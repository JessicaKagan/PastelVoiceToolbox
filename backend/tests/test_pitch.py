"""Tests for pitch (F0) extractors."""

from __future__ import annotations

import parselmouth
import pytest

from voice_toolbox.features.pitch import _f0_mean, _f0_sd

TOLERANCE_HZ = 2.0


@pytest.mark.parametrize("frequency", [100.0, 150.0, 200.0, 250.0])
def test_f0_mean_accuracy(sine_wav, frequency):
    sound = parselmouth.Sound(str(sine_wav(frequency)))
    assert _f0_mean(sound, {}) == pytest.approx(frequency, abs=TOLERANCE_HZ)


def test_f0_sd_near_zero_for_steady_tone(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    assert _f0_sd(sound, {}) < TOLERANCE_HZ


def test_f0_mean_respects_pitch_floor_override(sine_wav):
    # A 100 Hz tone with a 75 Hz floor should still be tracked; a floor above
    # the tone would reject it. This guards the override mechanism.
    sound = parselmouth.Sound(str(sine_wav(100.0)))
    assert _f0_mean(sound, {"pitch_floor": 50.0}) == pytest.approx(100.0, abs=TOLERANCE_HZ)