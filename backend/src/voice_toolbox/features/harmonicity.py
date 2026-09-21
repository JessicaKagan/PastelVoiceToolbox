"""Harmonics-to-noise ratio (HNR) extractors."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec

DEFAULT_HNR_PARAMS = {
    "time_step": 0.01,
    "minimum_pitch": 75.0,
    "silence_threshold": 0.1,
    "periods_per_window": 1.0,
}


def _hnr_mean(sound: parselmouth.Sound, params: dict) -> float:
    effective_params = {**DEFAULT_HNR_PARAMS, **params}
    harmonicity = sound.to_harmonicity_cc(
        time_step=effective_params["time_step"],
        minimum_pitch=effective_params["minimum_pitch"],
        silence_threshold=effective_params["silence_threshold"],
        periods_per_window=effective_params["periods_per_window"],
    )
    # Harmonicity is a time function; average over its valid (non-undefined)
    # values. get_value raises for undefined points, so collect valid ones.
    values = []
    for time in harmonicity.xs():
        try:
            value = harmonicity.get_value(time)
        except Exception:
            continue
        if value > 0.0:
            values.append(value)
    if not values:
        raise ValueError("No valid HNR values found")
    return float(sum(values) / len(values))


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="hnr_a",
            description="Harmonics-to-noise ratio on sustained /a/ (dB)",
            source="direct",
            extractor=_hnr_mean,
        )
    )