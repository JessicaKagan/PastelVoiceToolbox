"""Tests for quality checks (M1 ticket §6)."""

from __future__ import annotations

import parselmouth

from voice_toolbox.models import CheckResult
from voice_toolbox.quality.checks import CheckContext, run_quality_checks


def _run(sound: parselmouth.Sound, kind: str = "vowel", **kwargs) -> dict:
    context = CheckContext(sound=sound, stimulus_kind=kind, **kwargs)
    report = run_quality_checks(context)
    return {name: result for name, result in report.checks.items()}


def test_clean_sine_passes_all(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    results = _run(sound)
    assert all(result is CheckResult.PASS for result in results.values())


def test_silence_rejected_by_snr(silence_wav):
    sound = parselmouth.Sound(str(silence_wav()))
    results = _run(sound)
    assert results["snr"] is CheckResult.REJECT


def test_clipping_rejected(clipped_wav):
    sound = parselmouth.Sound(str(clipped_wav()))
    results = _run(sound)
    assert results["clipping"] is CheckResult.REJECT


def test_low_sample_rate_rejected(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0, sample_rate=22050)))
    results = _run(sound)
    assert results["sample_rate"] is CheckResult.REJECT


def test_high_sample_rate_accepted(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0, sample_rate=48000)))
    results = _run(sound)
    assert results["sample_rate"] is CheckResult.PASS


def test_short_duration_rejected(sine_wav):
    # The sine fixture adds 0.5 s of silence at each end, so a 0.3 s tone
    # yields 1.3 s total — below the 1.5 s vowel minimum.
    sound = parselmouth.Sound(str(sine_wav(200.0, duration=0.3)))
    results = _run(sound)
    assert results["duration"] is CheckResult.REJECT


def test_marginal_snr_flagged(noisy_tone_wav):
    sound = parselmouth.Sound(str(noisy_tone_wav(200.0, snr_db=22.0)))
    results = _run(sound)
    assert results["snr"] is CheckResult.FLAG


def test_low_snr_rejected(noisy_tone_wav):
    sound = parselmouth.Sound(str(noisy_tone_wav(200.0, snr_db=10.0)))
    results = _run(sound)
    assert results["snr"] is CheckResult.REJECT


def test_device_change_flagged(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    results = _run(
        sound,
        device_fingerprint="device-b",
        previous_device_fingerprint="device-a",
    )
    assert results["device_change"] is CheckResult.FLAG


def test_no_device_change_passes(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    results = _run(
        sound,
        device_fingerprint="device-a",
        previous_device_fingerprint="device-a",
    )
    assert results["device_change"] is CheckResult.PASS


def test_report_records_flags(sine_wav):
    sound = parselmouth.Sound(str(sine_wav(200.0)))
    context = CheckContext(
        sound=sound,
        stimulus_kind="vowel",
        device_fingerprint="device-b",
        previous_device_fingerprint="device-a",
    )
    report = run_quality_checks(context)
    assert report.passed  # FLAGs do not fail the report
    assert len(report.flags) >= 1