"""Goal layer: GoalType registry, progress shapes, composition, progress."""

from voice_toolbox.goals.progress import compute_progress
from voice_toolbox.goals.types import get_goal_type, get_goal_types

__all__ = ["compute_progress", "get_goal_type", "get_goal_types"]