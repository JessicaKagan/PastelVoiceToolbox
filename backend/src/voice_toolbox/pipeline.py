"""Pipeline orchestration: load → check → extract → aggregate (spec §5.3).

Public API:
- ``analyze_recording``: analyze a single recording for one stimulus.
- ``analyze_session``: analyze a set of recordings, median-aggregating
  repeated trials of the same stimulus.
"""

from __future__ import annotations

from collections import defaultdict

import numpy as np
import parselmouth

from voice_toolbox.features import get_catalog
from voice_toolbox.features.catalog import EXTRACTOR_VERSION
from voice_toolbox.models import FeatureVector, Stimulus
from voice_toolbox.quality.checks import CheckContext, run_quality_checks


def analyze_recording(
    path: str,
    stimulus: Stimulus,
    params: dict | None = None,
    device_fingerprint: str | None = None,
    previous_device_fingerprint: str | None = None,
) -> FeatureVector:
    """Analyze a single recording for one stimulus.

    Returns a ``FeatureVector``. If any quality check REJECTs, the vector
    carries an empty ``features`` dict and a ``quality.passed == False``.
    """
    effective_params = params or {}
    sound = parselmouth.Sound(path)

    context = CheckContext(
        sound=sound,
        stimulus_kind=stimulus.kind,
        device_fingerprint=device_fingerprint,
        previous_device_fingerprint=previous_device_fingerprint,
    )
    report = run_quality_checks(context)
    if not report.passed:
        return FeatureVector(
            stimulus_id=stimulus.id,
            features={},
            extractor_version=EXTRACTOR_VERSION,
            params=effective_params,
            quality=report,
        )

    catalog = get_catalog()
    features: dict[str, float] = {}
    for spec in catalog.features_for_stimulus(stimulus):
        try:
            features[spec.feature_id] = spec.extractor(sound, effective_params)
        except Exception as exc:
            # A feature that cannot be computed (e.g., no voiced frames) is
            # recorded as missing rather than failing the whole recording.
            features[spec.feature_id] = float("nan")

    return FeatureVector(
        stimulus_id=stimulus.id,
        features=features,
        extractor_version=EXTRACTOR_VERSION,
        params=effective_params,
        quality=report,
    )


def analyze_session(
    recordings: list[tuple[str, Stimulus]],
    params: dict | None = None,
    device_fingerprint: str | None = None,
    previous_device_fingerprint: str | None = None,
) -> list[FeatureVector]:
    """Analyze a set of recordings, median-aggregating repeated trials.

    ``recordings`` is a list of ``(path, stimulus)`` pairs. Trials of the
    same stimulus are median-aggregated per feature (spec §5.3). Returns one
    ``FeatureVector`` per stimulus.
    """
    by_stimulus: dict[str, list[FeatureVector]] = defaultdict(list)
    for path, stimulus in recordings:
        vector = analyze_recording(
            path,
            stimulus,
            params=params,
            device_fingerprint=device_fingerprint,
            previous_device_fingerprint=previous_device_fingerprint,
        )
        by_stimulus[stimulus.id].append(vector)

    results: list[FeatureVector] = []
    for stimulus_id, vectors in by_stimulus.items():
        results.append(_aggregate_trials(stimulus_id, vectors))
    return results


def _aggregate_trials(stimulus_id: str, vectors: list[FeatureVector]) -> FeatureVector:
    """Median-aggregate feature values across trials of one stimulus."""
    if len(vectors) == 1:
        return vectors[0]

    feature_ids = {fid for v in vectors for fid in v.features}
    aggregated: dict[str, float] = {}
    for fid in feature_ids:
        values = [v.features[fid] for v in vectors if fid in v.features]
        values = [v for v in values if not np.isnan(v)]
        if values:
            aggregated[fid] = float(np.median(values))

    # Merge quality reports: a trial that failed quality checks poisons the
    # aggregate only if it REJECTed; FLAGs are carried forward.
    reports = [v.quality for v in vectors]
    merged = reports[0]
    for report in reports[1:]:
        for check_name, result in report.checks.items():
            merged.checks[check_name] = result
            if result.value == "reject":
                merged.passed = False
        merged.details.update(report.details)
        merged.flags.extend(report.flags)

    return FeatureVector(
        stimulus_id=stimulus_id,
        features=aggregated,
        extractor_version=vectors[0].extractor_version,
        params=vectors[0].params,
        quality=merged,
    )