"""Versioned stimulus set definitions (spec §5.1).

WHY STIMULI ARE VERSIONED AND IMMUTABLE
---------------------------------------
The entire product depends on comparing acoustic features *across sessions
over time* (progress tracking). That comparison is only valid if the
recording prompt is identical every time:

- A different sentence changes the phonetic content, which changes F0
  contours, formant trajectories, and intensity in ways that are NOT
  attributable to the user's voice — they're attributable to the stimulus.
- If we edited a stimulus in place, every historical session recorded under
  the old prompt would become incomparable with new sessions, silently
  corrupting the longitudinal data the app is built on.

Therefore: changing any stimulus text or prompt REQUIRES a new version
(e.g., ``sentence_v2``). Old versions remain queryable so historical
sessions stay comparable. Never edit a stimulus in place.

Sessions must record which stimulus set version they used (spec §5.1).
"""

from __future__ import annotations

from voice_toolbox.models import Stimulus

# Stimulus set v1 (spec §5.1).
# The sentence prompt is a placeholder pending the phonetically balanced
# sentence selection (spec §14); extraction logic is text-agnostic.
STIMULUS_SET_V1: list[Stimulus] = [
    Stimulus(
        id="a_v1",
        kind="vowel",
        prompt="Sustain /a/",
        version=1,
        features=[
            "f0_mean_sustained",
            "f1_a",
            "f2_a",
            "f3_a",
            "hnr_a",
            "jitter_a",
            "shimmer_a",
            "spectral_centroid",
        ],
    ),
    Stimulus(
        id="i_v1",
        kind="vowel",
        prompt="Sustain /i/",
        version=1,
        features=["f1_i", "f2_i", "f3_i"],
    ),
    Stimulus(
        id="sentence_v1",
        kind="sentence",
        prompt="<fixed sentence TBD>",
        version=1,
        features=["f0_mean_speech", "f0_sd_speech", "intensity_mean"],
    ),
]

# Current stimulus set version. Bump when a new set is released; old sets
# remain queryable so historical sessions stay comparable.
CURRENT_STIMULUS_SET_VERSION = 1


def get_stimulus(stimulus_id: str) -> Stimulus:
    """Look up a stimulus by id in the current set."""
    for stimulus in STIMULUS_SET_V1:
        if stimulus.id == stimulus_id:
            return stimulus
    raise KeyError(f"Unknown stimulus id: {stimulus_id!r}")


def get_stimulus_set(version: int = CURRENT_STIMULUS_SET_VERSION) -> list[Stimulus]:
    """Return the stimulus set for a given version.

    v1 is the only released set; future versions will be added here.
    """
    if version != 1:
        raise KeyError(f"Unknown stimulus set version: {version!r}")
    return STIMULUS_SET_V1