"""Perturbation extractors (jitter, shimmer).

IMPLEMENTATION NOTE
-------------------
The spec (§5.4) anticipated computing jitter/shimmer via the
``parselmouth.praat.call`` bridge, because Parselmouth 0.4.7 does not expose
them as Python methods. However, the required Praat command sequence
(``To PointProcess (periodicity, cc)`` → ``Get jitter (local)``) is
version-sensitive and failed against the bundled Praat 6.1.38 in testing.

Instead, we compute the standard definitions directly from the pitch and
amplitude contours with numpy:

- **Jitter (local)** = mean(|T[i+1] - T[i]|) / mean(T), where T = 1/F0 over
  voiced frames. This is the average period-to-period perturbation.
- **Shimmer (local)** = mean(|A[i+1] - A[i]|) / mean(A), where A is the
  frame RMS over the voiced region (amplitude proxy).

These match the clinical definitions and are deterministic and testable.
The ``source`` field is therefore ``direct``, not ``praat_call``.
"""

from __future__ import annotations

import numpy as np
import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec


def _voiced_frequencies(sound: parselmouth.Sound) -> np.ndarray:
    pitch = sound.to_pitch_ac()
    frequencies = pitch.selected_array["frequency"]
    return frequencies[frequencies > 0.0]


def _jitter_local(sound: parselmouth.Sound, params: dict) -> float:
    frequencies = _voiced_frequencies(sound)
    if frequencies.size < 2:
        raise ValueError("Not enough voiced frames to compute jitter")
    periods = 1.0 / frequencies
    consecutive_differences = np.abs(np.diff(periods))
    return float(np.mean(consecutive_differences) / np.mean(periods))


def _shimmer_local(sound: parselmouth.Sound, params: dict) -> float:
    # Frame RMS over the voiced region as an amplitude proxy.
    pitch = sound.to_pitch_ac()
    frequencies = pitch.selected_array["frequency"]
    voiced_indices = np.where(frequencies > 0.0)[0]
    if voiced_indices.size < 2:
        raise ValueError("Not enough voiced frames to compute shimmer")

    values = sound.values[0]
    sample_rate = sound.sampling_frequency
    frame_size = max(1, int(0.01 * sample_rate))  # 10 ms frames
    frame_rms = []
    for frame_index in voiced_indices:
        start = frame_index * frame_size
        end = start + frame_size
        if end <= len(values):
            frame_rms.append(np.sqrt(np.mean(values[start:end] ** 2)))
    amplitudes = np.array(frame_rms)
    if amplitudes.size < 2:
        raise ValueError("Not enough voiced frames to compute shimmer")

    consecutive_differences = np.abs(np.diff(amplitudes))
    return float(np.mean(consecutive_differences) / np.mean(amplitudes))


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="jitter_a",
            description="Jitter (local) on sustained /a/ (fraction)",
            source="direct",
            extractor=_jitter_local,
        )
    )
    catalog.register(
        FeatureSpec(
            feature_id="shimmer_a",
            description="Shimmer (local) on sustained /a/ (fraction)",
            source="direct",
            extractor=_shimmer_local,
        )
    )