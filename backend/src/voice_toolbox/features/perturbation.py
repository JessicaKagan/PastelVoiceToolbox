"""Perturbation extractors (jitter, shimmer).

These are NOT exposed as Python methods in Parselmouth 0.4.7 — they require
the ``praat.call`` bridge (spec §5.4).
"""

from __future__ import annotations

import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec


def _jitter_local(sound: parselmouth.Sound, params: dict) -> float:
    # Praat defaults for "Get jitter (local)": pitch floor 75, pitch ceiling
    # 500, period floor 0.0001, period ceiling 0.02, max jitter 0.01.
    return float(
        parselmouth.praat.call(
            sound,
            "Get jitter (local)",
            0.0,
            0.0,
            0.0001,
            0.02,
            0.01,
        )
    )


def _shimmer_local(sound: parselmouth.Sound, params: dict) -> float:
    # Praat defaults for "Get shimmer (local)": pitch floor 75, pitch ceiling
    # 500, time step 0.01, period floor 0.0001, period ceiling 0.02, max
    # shimmer 1.0.
    return float(
        parselmouth.praat.call(
            sound,
            "Get shimmer (local)",
            0.0,
            0.0,
            0.01,
            0.0001,
            0.02,
            1.0,
        )
    )


def register(catalog: FeatureCatalog) -> None:
    catalog.register(
        FeatureSpec(
            feature_id="jitter_a",
            description="Jitter (local) on sustained /a/ (fraction)",
            source="praat_call",
            extractor=_jitter_local,
        )
    )
    catalog.register(
        FeatureSpec(
            feature_id="shimmer_a",
            description="Shimmer (local) on sustained /a/ (fraction)",
            source="praat_call",
            extractor=_shimmer_local,
        )
    )