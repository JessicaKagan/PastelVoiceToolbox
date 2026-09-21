"""FeatureCatalog — the registry of all extractable acoustic features.

Goals reference features by id; they never compute them (spec §4.1). The
catalog is the single source of truth for what can be extracted and how.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Literal

import parselmouth

from voice_toolbox.models import Stimulus

# Bump on any change to extraction logic or defaults (spec §5.3 provenance).
EXTRACTOR_VERSION = "0.1.0"

# An extractor takes a Parselmouth Sound and a params dict, returns a float.
Extractor = Callable[[parselmouth.Sound, dict], float]


@dataclass(frozen=True)
class FeatureSpec:
    feature_id: str
    description: str
    source: Literal["direct", "praat_call"]
    extractor: Extractor


class FeatureCatalog:
    """Registry of extractable features."""

    def __init__(self) -> None:
        self._registry: dict[str, FeatureSpec] = {}

    def register(self, spec: FeatureSpec) -> None:
        if spec.feature_id in self._registry:
            raise ValueError(f"Feature already registered: {spec.feature_id!r}")
        self._registry[spec.feature_id] = spec

    def get(self, feature_id: str) -> FeatureSpec:
        try:
            return self._registry[feature_id]
        except KeyError:
            raise KeyError(f"Unknown feature id: {feature_id!r}") from None

    def features_for_stimulus(self, stimulus: Stimulus) -> list[FeatureSpec]:
        return [self.get(fid) for fid in stimulus.features]

    def __contains__(self, feature_id: str) -> bool:
        return feature_id in self._registry

    def __iter__(self):
        return iter(self._registry.values())