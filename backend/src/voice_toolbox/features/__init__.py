"""Feature extraction subpackage.

Each feature module exposes a ``register(catalog)`` function. Importing this
subpackage builds the process-wide catalog by calling each module's
``register``. The catalog is the single source of truth for what can be
extracted.
"""

from __future__ import annotations

from voice_toolbox.features import (
    formants,
    harmonicity,
    intensity,
    perturbation,
    pitch,
    spectral,
)
from voice_toolbox.features.catalog import EXTRACTOR_VERSION, FeatureCatalog, FeatureSpec

__all__ = [
    "EXTRACTOR_VERSION",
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

_catalog: FeatureCatalog | None = None


def get_catalog() -> FeatureCatalog:
    """Return the process-wide catalog, building it on first use."""
    global _catalog
    if _catalog is None:
        _catalog = FeatureCatalog()
        for module in (pitch, formants, intensity, harmonicity, spectral, perturbation):
            module.register(_catalog)
    return _catalog