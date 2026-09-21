"""Feature extraction subpackage.

Each module registers its extractors with the FeatureCatalog at import time.
The catalog is the single source of truth for what can be extracted.
"""

from voice_toolbox.features import (
    formants,
    harmonicity,
    intensity,
    perturbation,
    pitch,
    spectral,
)
from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec, get_catalog

__all__ = [
    "FeatureCatalog",
    "FeatureSpec",
    "get_catalog",
    "formants",
    "harmonicity",
    "intensity",
    "perturbation",
    "pitch",
    "spectral",
]