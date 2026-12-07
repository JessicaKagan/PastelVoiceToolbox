"""Idempotent seeding of reference data: goal_types and stimuli.

Run at app startup. New goal types are data (rows), not schema — this is
where the pluggable goal architecture materializes (spec §4.1).
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from voice_toolbox.db.models import GoalType, Stimulus
from voice_toolbox.stimuli import STIMULUS_SETS

# v1 goal types. The `zone` shape backs the `zone_target` type (issue #9);
# before that, no zone goal type was seeded (M2 ticket §7.1).
GOAL_TYPES = [
    {
        "name": "f0_target",
        "progress_shape": "directional",
        # Sustained /a/ pitch — matches the M3 session protocol (M3 e2e fix).
        # Mirrors goals/types.py: the coupling contract declares the features
        # the goal is about (pitch in sustained + connected speech), so a pitch
        # goal user can practice sentences/passages (issue #72). The DB row is
        # reference data only — the API resolves required_features from the
        # in-memory registry, so keep the two in sync.
        "required_features": ["f0_mean_sustained", "f0_mean_speech", "f0_sd_speech"],
        "config_schema": {
            "type": "object",
            "properties": {
                "target_f0_range": {
                    "type": "array",
                    "items": {"type": "number"},
                    "minItems": 2,
                    "maxItems": 2,
                },
                "decay_hz": {"type": "number", "default": 50.0},
                # Direction records intent (issue #48); defaults to "raise" for
                # backward compatibility. The `directional` shape is symmetric,
                # so the direction is expressed by the target range.
                "direction": {
                    "type": "string",
                    "enum": ["raise", "lower"],
                    "default": "raise",
                },
            },
            "required": ["target_f0_range"],
        },
    },
    {
        "name": "resonance_trend",
        "progress_shape": "trend",
        "required_features": ["f1_a", "f2_a", "f3_a"],
        "config_schema": {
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
    },
    {
        # Converge to a perceptual middle (androgyny goal, issue #9). The
        # feature is chosen per component via config; this list is descriptive.
        "name": "zone_target",
        "progress_shape": "zone",
        "required_features": ["f0_mean_sustained", "f2_a", "f0_sd_speech"],
        "config_schema": {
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
    },
]


def seed_reference_data(db: Session) -> None:
    """Insert goal_types and stimuli if absent. Safe to call repeatedly."""
    for spec in GOAL_TYPES:
        exists = db.query(GoalType).filter(GoalType.name == spec["name"]).first()
        if exists is None:
            db.add(GoalType(**spec))

    # Seed every released set (all versions) so historical sets stay
    # queryable. The dedup key includes `text`: multiple stimuli can share
    # version + kind + prompt but differ in text (issue #71).
    for stimulus_set in STIMULUS_SETS.values():
        for stimulus in stimulus_set:
            exists = (
                db.query(Stimulus)
                .filter(
                    Stimulus.version == stimulus.version,
                    Stimulus.kind == stimulus.kind,
                    Stimulus.prompt_text == stimulus.prompt,
                    Stimulus.text == stimulus.text,
                )
                .first()
            )
            if exists is None:
                db.add(
                    Stimulus(
                        version=stimulus.version,
                        kind=stimulus.kind,
                        prompt_text=stimulus.prompt,
                        text=stimulus.text,
                    )
                )

    db.commit()