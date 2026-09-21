"""Formant (F1-F3) extractors.

Formants are averaged over the stable mid-portion of the vowel (middle 50%
of the voiced region), not the whole recording — onset/offset are
unreliable (spec §5.4).
"""

from __future__ import annotations

import numpy as np
import parselmouth

from voice_toolbox.features.catalog import FeatureCatalog, FeatureSpec

DEFAULT_FORMANT_PARAMS = {
    "time_step": 0.01,
    "max_number_of_formants": 5.0,
    "maximum_formant": 5500.0,
    "window_length": 0.025,
    "pre_emphasis_from": 50.0,
}

# Sustained vowels in the v1 stimulus set. If a new vowel is added to the
# stimulus set, add it here and register the corresponding features.
SUSTAINED_VOWELS = ("a", "i")

# Formant numbers tracked for each sustained vowel.
TRACKED_FORMANTS = (1, 2, 3)


def _formant_mean(
    sound: parselmouth.Sound, params: dict, formant_number: int
) -> float:
    """Mean of a formant over the stable mid-portion of the voiced region."""
    effective_params = {**DEFAULT_FORMANT_PARAMS, **params}
    formant = sound.to_formant_burg(
        time_step=effective_params["time_step"],
        max_number_of_formants=effective_params["max_number_of_formants"],
        maximum_formant=effective_params["maximum_formant"],
        window_length=effective_params["window_length"],
        pre_emphasis_from=effective_params["pre_emphasis_from"],
    )

    # Voiced region: use the pitch analysis to find voiced frames, then take
    # the middle 50% of that region.
    pitch = sound.to_pitch_ac(
        time_step=effective_params["time_step"],
        pitch_floor=75.0,
        pitch_ceiling=600.0,
    )
    # selected_array is a structured array with a 'frequency' field;
    # unvoiced frames have frequency 0.0.
    frequencies = pitch.selected_array["frequency"]
    voiced_indices = np.where(frequencies > 0.0)[0]
    if voiced_indices.size == 0:
        raise ValueError("No voiced frames found; cannot compute formants")

    start_index = voiced_indices[0]
    end_index = voiced_indices[-1]
    mid_start_index = start_index + int((end_index - start_index) * 0.25)
    mid_end_index = start_index + int((end_index - start_index) * 0.75)

    values = []
    for frame_index in range(mid_start_index, mid_end_index + 1):
        time = pitch.get_time_from_frame_number(frame_index + 1)
        try:
            value = formant.get_value_at_time(formant_number, time)
        except Exception:
            continue  # formant not tracked at this frame
        if value > 0.0:
            values.append(value)

    if not values:
        raise ValueError(f"Formant F{formant_number} not tracked in voiced region")
    return float(np.mean(values))


def _make_formant_extractor(formant_number: int):
    def extractor(sound: parselmouth.Sound, params: dict) -> float:
        return _formant_mean(sound, params, formant_number)

    return extractor


def register(catalog: FeatureCatalog) -> None:
    for vowel in SUSTAINED_VOWELS:
        for formant_number in TRACKED_FORMANTS:
            catalog.register(
                FeatureSpec(
                    feature_id=f"f{formant_number}_{vowel}",
                    description=(
                        f"Formant F{formant_number} on sustained /{vowel}/ (Hz)"
                    ),
                    source="direct",
                    extractor=_make_formant_extractor(formant_number),
                )
            )