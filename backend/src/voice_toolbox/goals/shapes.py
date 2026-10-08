"""Progress shape implementations (M2 ticket §7.2).

Each shape scores a single feature against its config, returning 0-1.
Decisions (M2 ticket §12): directional uses linear decay; trend uses
``full_progress_delta``; zone is implemented as a capability with no v1
goal type.
"""

from __future__ import annotations

import math

from voice_toolbox.models import FeatureVector

DEFAULT_DECAY_HZ = 50.0
DEFAULT_FULL_PROGRESS_DELTA = 50.0


def _feature_value(
    feature_vectors: list[FeatureVector], feature_id: str
) -> float | None:
    """Return the first non-NaN value for a feature, or None if absent.

    A missing feature (e.g., a goal component that needs a feature the
    session's stimuli don't produce) yields None so shapes can score it as
    neutral (0.0) rather than failing the whole session (M3 e2e fix).
    """
    for vector in feature_vectors:
        value = vector.features.get(feature_id)
        if value is not None and not math.isnan(value):
            return value
    return None


def directional(
    feature_id: str,
    config: dict,
    feature_vectors: list[FeatureVector],
) -> float:
    """Score 1.0 inside the target range, linear decay to 0.0 outside.

    Config: ``target_f0_range`` [lo, hi], optional ``decay_hz`` (default 50).
    """
    value = _feature_value(feature_vectors, feature_id)
    if value is None:
        return 0.0
    low, high = config["target_f0_range"]
    decay_hz = config.get("decay_hz", DEFAULT_DECAY_HZ)

    if low <= value <= high:
        return 1.0
    distance = (low - value) if value < low else (value - high)
    return max(0.0, 1.0 - distance / decay_hz)


def trend(
    feature_id: str,
    config: dict,
    feature_vectors: list[FeatureVector],
    baseline_feature_vectors: list[FeatureVector] | None,
) -> float:
    """Score magnitude of change from baseline in the configured direction.

    Config: optional ``full_progress_delta`` (default 50), optional
    ``direction`` ("brighter" | "darker", default "brighter"). "brighter"
    scores increases in the feature (F2 up = brighter resonance); "darker"
    scores decreases. Movement the wrong way scores 0.0 (M4 ticket §4.3).
    Returns 0.0 if no baseline exists yet or the feature is missing.
    """
    if baseline_feature_vectors is None:
        return 0.0
    current = _feature_value(feature_vectors, feature_id)
    baseline = _feature_value(baseline_feature_vectors, feature_id)
    if current is None or baseline is None:
        return 0.0
    delta = current - baseline
    if config.get("direction", "brighter") == "darker":
        delta = -delta
    if delta <= 0:
        return 0.0
    full_delta = config.get("full_progress_delta", DEFAULT_FULL_PROGRESS_DELTA)
    return min(1.0, delta / full_delta)


def zone(
    feature_id: str,
    config: dict,
    feature_vectors: list[FeatureVector],
) -> float:
    """Score proximity to a perceptual middle (converge, not maximize).

    Config: ``target_zone`` [lo, hi], optional ``decay_hz``. Implemented as a
    capability; no v1 goal type uses it yet.
    """
    value = _feature_value(feature_vectors, feature_id)
    if value is None:
        return 0.0
    low, high = config["target_zone"]
    decay_hz = config.get("decay_hz", DEFAULT_DECAY_HZ)

    if low <= value <= high:
        return 1.0
    distance = (low - value) if value < low else (value - high)
    return max(0.0, 1.0 - distance / decay_hz)