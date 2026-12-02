"""Quality checks run before feature extraction (spec §5.3, M1 ticket §6).

Each check returns ``(CheckResult, detail)``. A REJECT stops the pipeline; a
FLAG proceeds but records a caveat on the report.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Literal

import numpy as np
import parselmouth

from voice_toolbox.models import CheckResult, QualityReport

MIN_SAMPLE_RATE = 44100.0
MAX_PEAK_AMPLITUDE = 0.99
SNR_REJECT_DB = 20.0
SNR_FLAG_DB = 25.0
# Below this absolute signal level (approx -50 dBFS) the recording is
# effectively silence; the SNR ratio is meaningless.
ABSOLUTE_SILENCE_THRESHOLD = 0.003
VOICED_FRACTION_THRESHOLDS = {"vowel": 0.5, "sentence": 0.3, "passage": 0.3}
MIN_DURATION_SECONDS = {"vowel": 1.5, "sentence": 2.5, "passage": 2.5}
FORMANT_VARIANCE_FLAG_HZ = 200.0  # inter-frame SD threshold for F1-F3


@dataclass
class CheckContext:
    """Everything a quality check needs to evaluate one recording."""

    sound: parselmouth.Sound
    stimulus_kind: Literal["vowel", "sentence", "passage"]
    device_fingerprint: str | None = None
    previous_device_fingerprint: str | None = None


Check = Callable[[CheckContext], tuple[CheckResult, str]]


def _check_sample_rate(context: CheckContext) -> tuple[CheckResult, str]:
    rate = context.sound.sampling_frequency
    if rate < MIN_SAMPLE_RATE:
        return CheckResult.REJECT, f"Sample rate {rate:.0f} Hz below {MIN_SAMPLE_RATE:.0f} Hz"
    return CheckResult.PASS, f"Sample rate {rate:.0f} Hz"


def _check_duration(context: CheckContext) -> tuple[CheckResult, str]:
    duration = context.sound.get_total_duration()
    minimum = MIN_DURATION_SECONDS[context.stimulus_kind]
    if duration < minimum:
        return (
            CheckResult.REJECT,
            f"Duration {duration:.2f} s below {minimum:.1f} s minimum for {context.stimulus_kind}",
        )
    return CheckResult.PASS, f"Duration {duration:.2f} s"


def _check_clipping(context: CheckContext) -> tuple[CheckResult, str]:
    peak = float(np.max(np.abs(context.sound.values)))
    if peak >= MAX_PEAK_AMPLITUDE:
        return CheckResult.REJECT, f"Peak amplitude {peak:.3f} >= {MAX_PEAK_AMPLITUDE}"
    return CheckResult.PASS, f"Peak amplitude {peak:.3f}"


def _frame_rms(sound: parselmouth.Sound, frame_length: float = 0.03) -> np.ndarray:
    """RMS per frame, used for noise-floor and signal estimation.

    ``sound.values`` is 2D ``(n_channels, n_samples)`` even for mono; use
    the first channel.
    """
    values = sound.values[0]
    sample_rate = sound.sampling_frequency
    frame_size = max(1, int(frame_length * sample_rate))
    n_frames = len(values) // frame_size
    frames = values[: n_frames * frame_size].reshape(n_frames, frame_size)
    return np.sqrt(np.mean(frames**2, axis=1))


def _check_snr(context: CheckContext) -> tuple[CheckResult, str]:
    """Estimate SNR from the quietest vs. loudest frames.

    The recording protocol includes leading/trailing silence, so the 10th
    percentile of frame RMS approximates the noise floor and the 90th
    percentile approximates the signal. A recording with no dynamic range
    (e.g., a pure tone) has no distinguishable noise floor and passes.
    """
    rms = _frame_rms(context.sound)
    noise_floor = float(np.percentile(rms, 10))
    signal = float(np.percentile(rms, 90))
    if signal < ABSOLUTE_SILENCE_THRESHOLD:
        return CheckResult.REJECT, f"Signal too quiet (RMS {signal:.5f})"
    if noise_floor <= 0.0:
        return CheckResult.PASS, "No measurable noise floor"
    snr_db = 20.0 * np.log10(signal / noise_floor)
    if snr_db < SNR_REJECT_DB:
        return CheckResult.REJECT, f"SNR {snr_db:.1f} dB below {SNR_REJECT_DB:.0f} dB"
    if snr_db < SNR_FLAG_DB:
        return CheckResult.FLAG, f"Marginal SNR {snr_db:.1f} dB ({SNR_REJECT_DB:.0f}-{SNR_FLAG_DB:.0f} dB)"
    return CheckResult.PASS, f"SNR {snr_db:.1f} dB"


def _check_voiced_frames(context: CheckContext) -> tuple[CheckResult, str]:
    pitch = context.sound.to_pitch_ac()
    voiced = pitch.count_voiced_frames()
    total = pitch.get_number_of_frames()
    if total == 0:
        return CheckResult.REJECT, "No pitch frames found"
    fraction = voiced / total
    threshold = VOICED_FRACTION_THRESHOLDS[context.stimulus_kind]
    if fraction < threshold:
        return (
            CheckResult.REJECT,
            f"Voiced fraction {fraction:.2f} below {threshold:.2f}",
        )
    return CheckResult.PASS, f"Voiced fraction {fraction:.2f}"


def _check_formant_confidence(context: CheckContext) -> tuple[CheckResult, str]:
    """FLAG if F1-F3 vary wildly across the stable mid-portion."""
    if context.stimulus_kind != "vowel":
        return CheckResult.PASS, "Formant confidence only checked on vowels"
    formant = context.sound.to_formant_burg()
    pitch = context.sound.to_pitch_ac()
    # selected_array is a structured array with a 'frequency' field;
    # unvoiced frames have frequency 0.0.
    frequencies = pitch.selected_array["frequency"]
    voiced_indices = np.where(frequencies > 0.0)[0]
    if voiced_indices.size == 0:
        return CheckResult.PASS, "No voiced frames; other checks will catch this"
    start_index = voiced_indices[0]
    end_index = voiced_indices[-1]
    mid_start_index = start_index + int((end_index - start_index) * 0.25)
    mid_end_index = start_index + int((end_index - start_index) * 0.75)

    worst_sd = 0.0
    for formant_number in (1, 2, 3):
        values = []
        for frame_index in range(mid_start_index, mid_end_index + 1):
            time = pitch.get_time_from_frame_number(frame_index + 1)
            try:
                value = formant.get_value_at_time(formant_number, time)
            except Exception:
                continue
            if value > 0.0:
                values.append(value)
        if values:
            worst_sd = max(worst_sd, float(np.std(values)))

    if worst_sd > FORMANT_VARIANCE_FLAG_HZ:
        return (
            CheckResult.FLAG,
            f"Formant inter-frame SD {worst_sd:.0f} Hz exceeds {FORMANT_VARIANCE_FLAG_HZ:.0f} Hz",
        )
    return CheckResult.PASS, f"Formant inter-frame SD {worst_sd:.0f} Hz"


def _check_device_change(context: CheckContext) -> tuple[CheckResult, str]:
    if (
        context.device_fingerprint is not None
        and context.previous_device_fingerprint is not None
        and context.device_fingerprint != context.previous_device_fingerprint
    ):
        return (
            CheckResult.FLAG,
            "Device fingerprint differs from previous sessions; cross-device comparisons invalid",
        )
    return CheckResult.PASS, "No device change detected"


CHECKS: list[tuple[str, Check]] = [
    ("sample_rate", _check_sample_rate),
    ("duration", _check_duration),
    ("clipping", _check_clipping),
    ("snr", _check_snr),
    ("voiced_frames", _check_voiced_frames),
    ("formant_confidence", _check_formant_confidence),
    ("device_change", _check_device_change),
]


def run_quality_checks(context: CheckContext) -> QualityReport:
    """Run all checks, returning a QualityReport."""
    report = QualityReport()
    for check_name, check in CHECKS:
        result, detail = check(context)
        report.add(check_name, result, detail)
    return report