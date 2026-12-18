"""Pastel Voice Toolbox — acoustic voice analysis core (measurement layer).

This package extracts goal-agnostic acoustic features from audio recordings
using Parselmouth (Praat in Python). See the product spec in ``plans/`` for
the full architecture.
"""

from voice_toolbox.models import (
    CheckResult,
    FeatureVector,
    QualityReport,
    Stimulus,
)
from voice_toolbox.pipeline import analyze_recording, analyze_session

__all__ = [
    "CheckResult",
    "FeatureVector",
    "QualityReport",
    "Stimulus",
    "analyze_recording",
    "analyze_session",
]

__version__ = "0.3.0"