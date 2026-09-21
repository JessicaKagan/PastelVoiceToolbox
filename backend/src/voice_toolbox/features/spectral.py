"""Spectral extractors (brightness proxy)."""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec


def _spectral_centroid(sound: parselmouth.Sound, params: dict) -> float:
    spectrum = sound.to_spectrum()
    return float(spectrum.get_center_of_gravity())


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="spectral_centroid",
            description="Spectral center of gravity (brightness proxy, Hz)",
            source="direct",
            extractor=_spectral_centroid,
        )
    )