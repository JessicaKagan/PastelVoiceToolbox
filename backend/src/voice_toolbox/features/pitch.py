"""Pitch (F0) extractors.

Parselmouth 0.4.7's ``Pitch`` object has no ``get_mean()``/``get_sd()``
methods, so we compute statistics from the pitch contour (voiced frames
only) with numpy (spec §5.4).

``pitch.selected_array`` is a structured numpy array with ``frequency`` and
``strength`` fields (not plain floats); unvoiced frames have frequency 0.0.
"""

from __future__ import annotations

import numpy as np
import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec

DEFAULT_PITCH_PARAMS = {
    "time_step": 0.01,
    "pitch_floor": 75.0,
    "pitch_ceiling": 600.0,
}


def _pitch_values(sound: parselmouth.Sound, params: dict) -> np.ndarray:
    """Return F0 values for voiced frames only (Hz)."""
    effective_params = {**DEFAULT_PITCH_PARAMS, **params}
    pitch = sound.to_pitch_ac(
        time_step=effective_params["time_step"],
        pitch_floor=effective_params["pitch_floor"],
        pitch_ceiling=effective_params["pitch_ceiling"],
    )
    # selected_array is a structured array with a 'frequency' field;
    # unvoiced frames have frequency 0.0.
    frequencies = pitch.selected_array["frequency"]
    voiced = frequencies[frequencies > 0.0]
    return voiced


def _f0_mean(sound: parselmouth.Sound, params: dict) -> float:
    values = _pitch_values(sound, params)
    if values.size == 0:
        raise ValueError("No voiced frames found; cannot compute F0 mean")
    return float(np.mean(values))


def _f0_sd(sound: parselmouth.Sound, params: dict) -> float:
    values = _pitch_values(sound, params)
    if values.size == 0:
        raise ValueError("No voiced frames found; cannot compute F0 SD")
    return float(np.std(values))


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="f0_mean_sustained",
            description="Mean F0 over sustained vowel (Hz)",
            source="direct",
            extractor=_f0_mean,
        )
    )
    catalog.register(
        FeatureSpec(
            feature_id="f0_mean_speech",
            description="Mean F0 over fixed sentence (Hz)",
            source="direct",
            extractor=_f0_mean,
        )
    )
    catalog.register(
        FeatureSpec(
            feature_id="f0_sd_speech",
            description="F0 standard deviation (variability) over sentence (Hz)",
            source="direct",
            extractor=_f0_sd,
        )
    )