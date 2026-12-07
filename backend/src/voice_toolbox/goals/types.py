"""GoalType registry.

Each GoalType declares its progress shape, the features it needs, and a
``progress_function`` that turns feature vectors into a 0-1 score. New goal
types are data (a DB row) plus a registry entry here — no schema change
(spec §4.1, M2 ticket §7.1).

``required_features`` is the goal–stimulus coupling contract (issue #73):
``GET /goals`` exposes each component's effective required features (for the
config-driven ``zone_target`` type, the scored feature from
``config["feature_id"]``), which the frontend compares against the features
each stimulus produces to compute which stimuli a user may use in a session.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Literal

from voice_toolbox.goals import shapes
from voice_toolbox.models import FeatureVector

ProgressFunction = Callable[
    [dict, list[FeatureVector], list[FeatureVector] | None], float
]


@dataclass(frozen=True)
class GoalType:
    name: str
    progress_shape: Literal["directional", "trend", "zone"]
    required_features: list[str]
    config_schema: dict
    progress_function: ProgressFunction


def _make_directional(feature_id: str) -> ProgressFunction:
    def progress_function(
        config: dict,
        feature_vectors: list[FeatureVector],
        baseline_feature_vectors: list[FeatureVector] | None,
    ) -> float:
        return shapes.directional(feature_id, config, feature_vectors)

    return progress_function


def _make_trend(feature_id: str) -> ProgressFunction:
    def progress_function(
        config: dict,
        feature_vectors: list[FeatureVector],
        baseline_feature_vectors: list[FeatureVector] | None,
    ) -> float:
        return shapes.trend(
            feature_id, config, feature_vectors, baseline_feature_vectors
        )

    return progress_function


def _make_zone(feature_id: str) -> ProgressFunction:
    def progress_function(
        config: dict,
        feature_vectors: list[FeatureVector],
        baseline_feature_vectors: list[FeatureVector] | None,
    ) -> float:
        return shapes.zone(feature_id, config, feature_vectors)

    return progress_function


def _make_zone_from_config() -> ProgressFunction:
    """Zone progress bound to ``config["feature_id"]`` (issue #9).

    The generic ``zone_target`` type targets a feature chosen per component,
    so the feature comes from the component config instead of being bound at
    registration like the other types' helpers.
    """

    def progress_function(
        config: dict,
        feature_vectors: list[FeatureVector],
        baseline_feature_vectors: list[FeatureVector] | None,
    ) -> float:
        return shapes.zone(config["feature_id"], config, feature_vectors)

    return progress_function


# v1 goal types. The `zone` shape backs the `zone_target` goal type (issue #9);
# before that, no zone goal type was registered (M2 ticket §7.1).
GOAL_TYPES: dict[str, GoalType] = {
    # f0_target measures sustained /a/ pitch (f0_mean_sustained), matching the
    # M3 session protocol (×3 /a/ trials). M2 originally used f0_mean_speech
    # (sentence stimulus), but the M3 flow collects only /a/ — the goal must
    # score what the protocol measures (M3 e2e fix).
    #
    # required_features is the goal–stimulus coupling contract (issue #73): it
    # declares the features the goal is *about*, not just the one it scores.
    # Pitch is measurable in both sustained vowels and connected speech, so
    # f0_target also declares the speech pitch features — that lets a pitch
    # goal user practice sentences/passages (issue #72). The progress function
    # still scores f0_mean_sustained; a sentence-only session scores this
    # component 0.0 (graceful degradation, shapes._feature_value).
    "f0_target": GoalType(
        name="f0_target",
        progress_shape="directional",
        required_features=["f0_mean_sustained", "f0_mean_speech", "f0_sd_speech"],
        config_schema={
            "type": "object",
            "properties": {
                "target_f0_range": {
                    "type": "array",
                    "items": {"type": "number"},
                    "minItems": 2,
                    "maxItems": 2,
                },
                "decay_hz": {"type": "number", "default": 50.0},
                # Direction records intent (issue #48). The `directional` shape
                # is symmetric, so the direction is expressed by the target
                # range; this field disambiguates raise vs. lower goals. It is
                # metadata today (no shape change) and defaults to "raise" for
                # backward compatibility with existing goals.
                "direction": {
                    "type": "string",
                    "enum": ["raise", "lower"],
                    "default": "raise",
                },
            },
            "required": ["target_f0_range"],
        },
        progress_function=_make_directional("f0_mean_sustained"),
    ),
    # resonance_trend tracks f2_a (F2 is the perceived-brightness cue; F1
    # tracks vowel height) with a direction config: "brighter" = F2 up,
    # "darker" = F2 down (M4 ticket §4.3). All three formants remain required
    # so the dashboard can chart F1/F2/F3; only the score uses F2.
    "resonance_trend": GoalType(
        name="resonance_trend",
        progress_shape="trend",
        required_features=["f1_a", "f2_a", "f3_a"],
        config_schema={
            "type": "object",
            "properties": {
                "full_progress_delta": {"type": "number", "default": 50.0},
                "direction": {
                    "type": "string",
                    "enum": ["brighter", "darker"],
                    "default": "brighter",
                },
            },
        },
        progress_function=_make_trend("f2_a"),
    ),
    # zone_target converges a feature to a perceptual middle (androgyny goal,
    # issue #9). The feature is chosen per component via config["feature_id"],
    # so any future zone goal (e.g., intensity zone) reuses this type;
    # required_features is descriptive metadata (the union of the v1 zone
    # features) — scoring reads the feature from config.
    "zone_target": GoalType(
        name="zone_target",
        progress_shape="zone",
        required_features=["f0_mean_sustained", "f2_a", "f0_sd_speech"],
        config_schema={
            "type": "object",
            "properties": {
                "feature_id": {
                    "type": "string",
                    "enum": ["f0_mean_sustained", "f2_a", "f0_sd_speech"],
                },
                "target_zone": {
                    "type": "array",
                    "items": {"type": "number"},
                    "minItems": 2,
                    "maxItems": 2,
                },
                "decay_hz": {"type": "number", "default": 50.0},
            },
            "required": ["feature_id", "target_zone"],
        },
        progress_function=_make_zone_from_config(),
    ),
}


def get_goal_type(name: str) -> GoalType:
    try:
        return GOAL_TYPES[name]
    except KeyError:
        raise KeyError(f"Unknown goal type: {name!r}") from None


def get_goal_types() -> dict[str, GoalType]:
    return dict(GOAL_TYPES)