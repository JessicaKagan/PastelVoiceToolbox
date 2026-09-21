"""Tests for formant extractors.

The source-filter vowel synthesis is not a perfect vocal tract, so formant
assertions use a loose tolerance and focus on the extractor running and
returning plausible values. F3 is asserted only as ordered above F2 because
the simple resonator model excites F3 too weakly for the tracker to resolve
it reliably.
"""

from __future__ import annotations

import parselmouth
import pytest

from voice_toolbox.features.formants import _formant_mean

LOOSE_TOLERANCE_HZ = 300.0


def test_formants_extracted_from_synthesized_vowel(vowel_wav):
    sound = parselmouth.Sound(str(vowel_wav(f1=700.0, f2=1200.0, f3=2500.0)))
    f1 = _formant_mean(sound, {}, 1)
    f2 = _formant_mean(sound, {}, 2)
    f3 = _formant_mean(sound, {}, 3)
    assert f1 == pytest.approx(700.0, abs=LOOSE_TOLERANCE_HZ)
    assert f2 == pytest.approx(1200.0, abs=LOOSE_TOLERANCE_HZ)
    assert f3 > f2  # F3 must be tracked above F2


def test_formants_ordered(vowel_wav):
    sound = parselmouth.Sound(str(vowel_wav()))
    f1 = _formant_mean(sound, {}, 1)
    f2 = _formant_mean(sound, {}, 2)
    f3 = _formant_mean(sound, {}, 3)
    assert f1 < f2 < f3