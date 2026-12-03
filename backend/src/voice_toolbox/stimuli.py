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

KINDS VS STIMULI
----------------
A *kind* is the broad category a stimulus belongs to (``vowel``, ``sentence``,
``passage``) — it drives quality-check thresholds and, later, prompt
rendering. A *stimulus* is a specific, versioned, immutable recording prompt
— one row in the ``stimuli`` table, identified by its ``id``, carrying a
``kind``, a ``prompt`` (the instruction shown to the user), and optionally a
``text`` (the content to read; NULL for vowels, where the instruction *is*
the content). Multiple stimuli can share a kind and prompt but differ in
``text`` — adding a new text is adding a new stimulus (row) that reuses an
existing kind; it never requires a new kind.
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

# Stimulus set v2 (issue #71): re-releases /a/ and /i/ plus a sentence family
# (three CAPE-V sentences — one stimulus per text) and a reading passage.
# The CAPE-V sentences and the rainbow passage are phonetically balanced and
# standard in voice assessment; extraction is text-agnostic, so the wording
# doesn't affect analysis.
STIMULUS_SET_V2: list[Stimulus] = [
    Stimulus(
        id="a_v2",
        kind="vowel",
        prompt="Sustain /a/",
        version=2,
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
        id="i_v2",
        kind="vowel",
        prompt="Sustain /i/",
        version=2,
        features=["f1_i", "f2_i", "f3_i"],
    ),
    Stimulus(
        id="sentence_v2_blue_spot",
        kind="sentence",
        prompt="Read the following sentence.",
        version=2,
        text="The blue spot is on the key again.",
        features=["f0_mean_speech", "f0_sd_speech", "intensity_mean"],
    ),
    Stimulus(
        id="sentence_v2_how_hard",
        kind="sentence",
        prompt="Read the following sentence.",
        version=2,
        text="How hard did he hit him?",
        features=["f0_mean_speech", "f0_sd_speech", "intensity_mean"],
    ),
    Stimulus(
        id="sentence_v2_we_were_away",
        kind="sentence",
        prompt="Read the following sentence.",
        version=2,
        text="We were away a year ago.",
        features=["f0_mean_speech", "f0_sd_speech", "intensity_mean"],
    ),
    Stimulus(
        id="passage_v2_rainbow",
        kind="passage",
        prompt="Read the following passage.",
        version=2,
        text=(
            "When the sunlight strikes raindrops in the air, they act like a "
            "prism and form a rainbow. The rainbow is a division of white "
            "light into many beautiful colors. These take the shape of a long "
            "round arch, with its path high above, and its two ends apparently "
            "beyond the horizon. There is, according to legend, a boiling pot "
            "of gold at one end. People look, but no one ever finds it. When a "
            "man looks for something beyond his reach, his friends say he is "
            "looking for the pot of gold at the end of the rainbow."
        ),
        features=["f0_mean_speech", "f0_sd_speech", "intensity_mean"],
    ),
]

# All released stimulus sets, keyed by version. Old sets remain queryable so
# historical sessions stay comparable; new sets are added here on release.
STIMULUS_SETS: dict[int, list[Stimulus]] = {
    1: STIMULUS_SET_V1,
    2: STIMULUS_SET_V2,
}

# Current stimulus set version. Bump when a new set is released; old sets
# remain queryable so historical sessions stay comparable.
CURRENT_STIMULUS_SET_VERSION = 2


def get_stimulus(stimulus_id: str, version: int | None = None) -> Stimulus:
    """Look up a stimulus by id.

    When ``version`` is None, searches all released sets (ids embed the
    version, e.g. ``a_v1``); when provided, restricts the search to that set.
    """
    sets = [STIMULUS_SETS[version]] if version is not None else STIMULUS_SETS.values()
    for stimulus_set in sets:
        for stimulus in stimulus_set:
            if stimulus.id == stimulus_id:
                return stimulus
    raise KeyError(f"Unknown stimulus id: {stimulus_id!r}")


def match_stimulus(
    version: int, kind: str, prompt: str, text: str | None
) -> Stimulus:
    """Resolve the in-memory Stimulus (with its feature list) for a DB row.

    The DB ``stimuli`` row carries version/kind/prompt/text but not the
    feature list — that lives in the code registry. Match within the row's
    version so any released set resolves (issue #71). This is the single
    source of truth for the DB-row → definition mapping, shared by the
    analysis worker and ``GET /stimuli`` (issue #73).
    """
    for stimulus in get_stimulus_set(version):
        if (
            stimulus.kind == kind
            and stimulus.prompt == prompt
            and stimulus.text == text
        ):
            return stimulus
    raise KeyError(
        f"No stimulus matches version={version!r} kind={kind!r} "
        f"prompt={prompt!r} text={text!r}"
    )


def get_stimulus_set(version: int = CURRENT_STIMULUS_SET_VERSION) -> list[Stimulus]:
    """Return the stimulus set for a given version."""
    try:
        return STIMULUS_SETS[version]
    except KeyError:
        raise KeyError(f"Unknown stimulus set version: {version!r}") from None
