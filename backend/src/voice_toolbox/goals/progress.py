"""Progress computation: per-component scores + composition (M2 ticket §7.4).

``compute_progress`` is pure — it takes ORM objects and M1 FeatureVectors and
returns scores. It does not touch the database; callers load the data.
"""

from __future__ import annotations

from voice_toolbox.db.models import Goal, GoalComponent
from voice_toolbox.goals.composition import get_composition_function
from voice_toolbox.goals.types import get_goal_type
from voice_toolbox.models import FeatureVector


def compute_component_score(
    component: GoalComponent,
    feature_vectors: list[FeatureVector],
    baseline_feature_vectors: list[FeatureVector] | None,
) -> float:
    """Score one component by running its GoalType's progress function."""
    goal_type = get_goal_type(component.goal_type)
    return goal_type.progress_function(
        component.config, feature_vectors, baseline_feature_vectors
    )


def compute_progress(
    goal: Goal,
    feature_vectors: list[FeatureVector],
    baseline_feature_vectors: list[FeatureVector] | None = None,
) -> dict:
    """Compute per-component scores and the overall score for a goal.

    Returns ``{"components": {component_id: score}, "overall": score}``.
    """
    component_scores: dict[int, float] = {}
    scores: list[float] = []
    weights: list[float] = []

    for component in goal.components:
        score = compute_component_score(
            component, feature_vectors, baseline_feature_vectors
        )
        component_scores[component.id] = score
        scores.append(score)
        weights.append(component.weight)

    strategy = goal.composition.get("strategy", "weighted_sum")
    composition_function = get_composition_function(strategy)
    overall = composition_function(scores, weights)

    return {"components": component_scores, "overall": overall}