"""Composition strategies (M2 ticket §7.3).

MVP goals use ``weighted_sum``. ``all_required`` and ``any`` are implemented
but reserved for future goal types (e.g., androgyny goals).
"""

from __future__ import annotations

from typing import Callable

CompositionFunction = Callable[[list[float], list[float]], float]


def weighted_sum(scores: list[float], weights: list[float]) -> float:
    """Σ(weight_i × score_i) / Σ(weight_i)."""
    total_weight = sum(weights)
    if total_weight == 0:
        return 0.0
    return sum(score * weight for score, weight in zip(scores, weights)) / total_weight


def all_required(scores: list[float], weights: list[float]) -> float:
    """Overall progress advances only as fast as the slowest component."""
    return min(scores) if scores else 0.0


def any_component(scores: list[float], weights: list[float]) -> float:
    """Progress if any component moves."""
    return max(scores) if scores else 0.0


COMPOSITION_FUNCTIONS: dict[str, CompositionFunction] = {
    "weighted_sum": weighted_sum,
    "all_required": all_required,
    "any": any_component,
}


def get_composition_function(strategy: str) -> CompositionFunction:
    try:
        return COMPOSITION_FUNCTIONS[strategy]
    except KeyError:
        raise KeyError(f"Unknown composition strategy: {strategy!r}") from None