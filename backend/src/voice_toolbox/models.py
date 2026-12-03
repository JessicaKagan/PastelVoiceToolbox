"""Core data models for the analysis core.

These models are goal-agnostic: they describe recordings, quality, and
extracted features, never goals. The goal layer (later milestones) consumes
``FeatureVector`` output.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Literal


class CheckResult(Enum):
    """Outcome of a single quality check.

    - ``PASS``: recording is fine.
    - ``FLAG``: analyzable, but results carry a reliability caveat.
    - ``REJECT``: not analyzable; the pipeline stops.
    """

    PASS = "pass"
    FLAG = "flag"
    REJECT = "reject"


@dataclass
class QualityReport:
    """Result of running all quality checks on a recording."""

    passed: bool = True
    checks: dict[str, CheckResult] = field(default_factory=dict)
    details: dict[str, str] = field(default_factory=dict)
    flags: list[str] = field(default_factory=list)

    def add(self, check_name: str, result: CheckResult, detail: str = "") -> None:
        self.checks[check_name] = result
        if detail:
            self.details[check_name] = detail
        if result is CheckResult.REJECT:
            self.passed = False
        elif result is CheckResult.FLAG:
            self.flags.append(f"{check_name}: {detail}" if detail else check_name)

    def __bool__(self) -> bool:
        return self.passed


@dataclass
class FeatureVector:
    """Extracted acoustic features for one recording, with provenance."""

    stimulus_id: str
    features: dict[str, float]
    extractor_version: str
    params: dict[str, Any] = field(default_factory=dict)
    quality: QualityReport = field(default_factory=QualityReport)


@dataclass
class Stimulus:
    """A versioned, immutable recording prompt.

    The same stimulus text/prompt must never change in place — changing it
    requires a new version (spec §5.1).

    ``prompt`` is the instruction shown to the user ("Sustain /a/", "Read the
    following sentence."); ``text`` is the content to read (NULL for vowels,
    where the instruction *is* the content). Multiple stimuli can share a kind
    and prompt but differ in ``text`` — each is a distinct stimulus (row).

    ``features`` lists the acoustic features this stimulus produces — the
    goal–stimulus coupling contract (issue #73): the frontend compares it
    against a goal component's required features to decide which stimuli a
    user may use in a session.
    """

    id: str
    kind: Literal["vowel", "sentence", "passage"]
    prompt: str
    version: int
    text: str | None = None
    features: list[str] = field(default_factory=list)