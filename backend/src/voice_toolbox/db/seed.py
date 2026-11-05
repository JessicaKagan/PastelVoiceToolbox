"""Idempotent seeding of reference data: goal_types and stimuli.

Run at app startup. New goal types are data (rows), not schema — this is
where the pluggable goal architecture materializes (spec §4.1).
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from voice_toolbox.db.models import GoalType, Stimulus
from voice_toolbox.stimuli import STIMULUS_SET_V1

# v1 goal types. The `zone` shape is a registered capability but no zone
# goal type is seeded in v1 (M2 ticket §7.1).
GOAL_TYPES = [
    {
        "name": "f0_target",
        "progress_shape": "directional",
        # Sustained /a/ pitch — matches the M3 session protocol (M3 e2e fix).
        "required_features": ["f0_mean_sustained"],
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
]


def seed_reference_data(db: Session) -> None:
    """Insert goal_types and stimuli if absent. Safe to call repeatedly."""
    for spec in GOAL_TYPES:
        exists = db.query(GoalType).filter(GoalType.name == spec["name"]).first()
        if exists is None:
            db.add(GoalType(**spec))

    for stimulus in STIMULUS_SET_V1:
        exists = (
            db.query(Stimulus)
            .filter(
                Stimulus.version == stimulus.version,
                Stimulus.kind == stimulus.kind,
                Stimulus.prompt_text == stimulus.prompt,
            )
            .first()
        )
        if exists is None:
            db.add(
                Stimulus(
                    version=stimulus.version,
                    kind=stimulus.kind,
                    prompt_text=stimulus.prompt,
                )
            )

    db.commit()