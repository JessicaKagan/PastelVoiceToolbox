"""Intensity extractors."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec

DEFAULT_INTENSITY_PARAMS = {
    "minimum_pitch": 100.0,
    "time_step": 0.01,
    "subtract_mean": True,
}


def _intensity_mean(sound: parselmouth.Sound, params: dict) -> float:
    effective_params = {**DEFAULT_INTENSITY_PARAMS, **params}
    intensity = sound.to_intensity(
        minimum_pitch=effective_params["minimum_pitch"],
        time_step=effective_params["time_step"],
        subtract_mean=effective_params["subtract_mean"],
    )
    return float(intensity.get_average())


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="intensity_mean",
            description="Mean intensity over the recording (dB)",
            source="direct",
            extractor=_intensity_mean,
        )
    )