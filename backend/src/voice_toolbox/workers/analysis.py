"""Analysis worker: the pure work function for session analysis (M2 ticket §9).

M7 ticket §5.4: ``run_analysis`` is the job target for the analysis queue (RQ)
and the in-process fallback (FastAPI BackgroundTasks when Redis is
unavailable). It opens its own DB session and commits its own writes — a
separate unit of work from the request.

Flow: load recordings → load audio from storage → run analysis per
recording → store FeatureVectors → compute progress for the user's goals →
set session status.
"""

from __future__ import annotations

import logging
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np

from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import FeatureVector as FeatureVectorRecord
from voice_toolbox.db.models import Goal, Recording, Session
from voice_toolbox.goals.progress import compute_progress
from voice_toolbox.models import FeatureVector, Stimulus
from voice_toolbox.pipeline import analyze_recording
from voice_toolbox.stimuli import match_stimulus
from voice_toolbox.storage import get_storage

logger = logging.getLogger(__name__)


def _to_stimulus(db_stimulus) -> Stimulus:
    """Reconstruct the Stimulus (with its feature list) from a DB row.

    The DB row carries version/kind/prompt/text; the in-memory definition
    adds the feature list. Match within the row's version so any released
    set resolves (issue #71). Delegates to the shared ``match_stimulus``
    (issue #73) so the worker and ``GET /stimuli`` resolve identically.
    """
    try:
        return match_stimulus(
            db_stimulus.version,
            db_stimulus.kind,
            db_stimulus.prompt_text,
            db_stimulus.text,
        )
    except KeyError:
        raise ValueError(
            f"No stimulus matches DB stimulus id {db_stimulus.id}"
        ) from None


def _aggregate_for_progress(
    recordings: list[Recording],
) -> list[FeatureVector]:
    """Median-aggregate per-recording FeatureVectors by stimulus.

    Produces one FeatureVector per stimulus (matching the pipeline's trial
    aggregation) for the goal layer.
    """
    by_stimulus: dict[int, list[FeatureVector]] = defaultdict(list)
    for recording in recordings:
        # Soft-deleted recordings are excluded from read paths (M5 §4.3).
        if recording.deleted_at is not None:
            continue
        if recording.feature_vector is None:
            continue
        by_stimulus[recording.stimulus_id].append(
            FeatureVector(
                stimulus_id=str(recording.stimulus_id),
                features=recording.feature_vector.features,
                extractor_version=recording.feature_vector.extractor_version,
                params=recording.feature_vector.params,
            )
        )

    aggregated: list[FeatureVector] = []
    for vectors in by_stimulus.values():
        feature_ids = {fid for v in vectors for fid in v.features}
        features: dict[str, float] = {}
        for feature_id in feature_ids:
            values = [
                v.features[feature_id]
                for v in vectors
                if feature_id in v.features and not np.isnan(v.features[feature_id])
            ]
            if values:
                features[feature_id] = float(np.median(values))
        aggregated.append(
            FeatureVector(
                stimulus_id=vectors[0].stimulus_id,
                features=features,
                extractor_version=vectors[0].extractor_version,
                params=vectors[0].params,
            )
        )
    return aggregated


def _delete_audio_if_not_opted_in(session: Session, storage) -> None:
    """Delete stored FLACs for a non-opted-in session (M5 ticket §4.2).

    Called at the session's terminal state (analyzed or failed): the opt-out
    is honored regardless of analysis outcome. Feature vectors and rows stay;
    ``storage.delete`` is a no-op when the object is already gone.
    """
    if session.raw_audio_opt_in:
        return
    for recording in session.recordings:
        storage.delete(recording.audio_ref)


def run_analysis(session_id: int) -> None:
    """Analyze a session's recordings and store results. Idempotent-ish:
    re-running replaces prior FeatureVectors (M2 ticket §12).
    """
    storage = get_storage()
    db = SessionLocal()
    try:
        session = db.get(Session, session_id)
        if session is None:
            return

        session.status = "analyzing"
        db.commit()

        # Delete any prior feature vectors (re-analysis replaces them).
        # Soft-deleted recordings are left alone (M5 §4.3).
        for recording in session.recordings:
            if recording.deleted_at is not None:
                continue
            if recording.feature_vector is not None:
                db.delete(recording.feature_vector)
        db.commit()

        temp_paths: list[Path] = []
        try:
            for recording in session.recordings:
                if recording.deleted_at is not None:
                    continue
                audio_bytes = storage.load(recording.audio_ref)
                suffix = Path(recording.audio_ref).suffix or ".wav"
                with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                    f.write(audio_bytes)
                    temp_path = Path(f.name)
                temp_paths.append(temp_path)

                stimulus = _to_stimulus(recording.stimulus)
                vector = analyze_recording(str(temp_path), stimulus)
                recording.quality_flags = {
                    "passed": vector.quality.passed,
                    "checks": {k: v.value for k, v in vector.quality.checks.items()},
                    "flags": vector.quality.flags,
                }
                # Assign via the relationship so the in-memory recording sees
                # its feature vector immediately (needed by _aggregate_for_progress
                # after commit, since expire_on_commit is False).
                recording.feature_vector = FeatureVectorRecord(
                    features=vector.features,
                    extractor_version=vector.extractor_version,
                    params=vector.params,
                )
            db.commit()
        finally:
            for path in temp_paths:
                path.unlink(missing_ok=True)

        # Compute progress for the user's goals.
        aggregated = _aggregate_for_progress(session.recordings)
        if not aggregated:
            session.status = "failed"
            db.commit()
            _delete_audio_if_not_opted_in(session, storage)
            return

        goals = db.query(Goal).filter(Goal.user_id == session.user_id).all()
        for goal in goals:
            baseline_vectors: list[FeatureVector] | None = None
            if goal.baseline_session_id is not None:
                baseline_session = db.get(Session, goal.baseline_session_id)
                if baseline_session is not None:
                    baseline_vectors = _aggregate_for_progress(
                        baseline_session.recordings
                    )
            # Progress is computed and stored on the goal for the dashboard.
            goal.composition = {
                **goal.composition,
                "last_progress": compute_progress(
                    goal, aggregated, baseline_vectors
                ),
            }

        # First completed session becomes the baseline (spec §6.3).
        for goal in goals:
            if goal.baseline_session_id is None:
                goal.baseline_session_id = session.id

        session.status = "analyzed"
        db.commit()
        _delete_audio_if_not_opted_in(session, storage)
    except Exception:
        # Issue #39: log the full traceback BEFORE marking the session failed.
        # Without this, the exception is swallowed silently (the session flips
        # to "failed" with no record) — and because run_analysis catches it
        # internally, neither RQ's nor Starlette's built-in failure logging
        # ever sees it. The record goes to stderr of whichever process runs
        # the analysis (uvicorn in-process, or the RQ worker).
        logger.exception("Analysis failed for session %s", session_id)
        db.rollback()
        # Mark failed in a fresh transaction (the original may be dirty).
        db2 = SessionLocal()
        try:
            session = db2.get(Session, session_id)
            if session is not None:
                session.status = "failed"
                db2.commit()
                _delete_audio_if_not_opted_in(session, storage)
        finally:
            db2.close()
    finally:
        db.close()