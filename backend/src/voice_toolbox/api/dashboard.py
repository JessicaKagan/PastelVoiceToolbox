"""Dashboard routes: composite progress data (spec §7.1, §6.1).

- ``GET /dashboard``: the user's goals with latest progress plus recent
  sessions with self-ratings (the dual-track summary).
- ``GET /dashboard/trends``: per-session feature time series for the F0
  gauge and resonance trend charts (M4 ticket §4.1). Kept separate so the
  frontend can invalidate only the trends query after a new session.
"""

from __future__ import annotations

import math

import numpy as np
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import Goal, Session as VoiceSession
from voice_toolbox.db.models import User
from voice_toolbox.workers.purge import delete_stale_pending_sessions

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

# Features the v1 goals score against (f0_target + resonance_trend). The
# trends endpoint returns these per analyzed session.
TREND_FEATURES = ["f0_mean_sustained", "f1_a", "f2_a", "f3_a"]


def _session_feature_medians(session: VoiceSession) -> dict[str, float]:
    """Median of each trend feature across the session's recordings.

    Mirrors the worker's median aggregation: a session's value for a feature
    is the median over its recordings, ignoring NaN (missing) values.
    """
    values: dict[str, list[float]] = {feature_id: [] for feature_id in TREND_FEATURES}
    for recording in session.recordings:
        # Soft-deleted recordings are excluded from read paths (M5 §4.3).
        if recording.deleted_at is not None:
            continue
        vector = recording.feature_vector
        if vector is None:
            continue
        for feature_id in TREND_FEATURES:
            value = vector.features.get(feature_id)
            if value is not None and not math.isnan(value):
                values[feature_id].append(value)
    return {
        feature_id: float(np.median(feature_values))
        for feature_id, feature_values in values.items()
        if feature_values
    }


@router.get("")
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    # Lazy cleanup (issue #79): drop long-abandoned pending sessions before
    # listing, so "Recent sessions" never surfaces a stale pending row. The
    # scheduled sweep is the primary mechanism; this is defense-in-depth.
    delete_stale_pending_sessions(db)

    goals = (
        db.query(Goal)
        .filter(Goal.user_id == current_user.id)
        .order_by(Goal.created_at)
        .all()
    )
    sessions = (
        db.query(VoiceSession)
        .filter(VoiceSession.user_id == current_user.id)
        .order_by(VoiceSession.created_at.desc())
        .limit(50)
        .all()
    )

    return {
        "goals": [
            {
                "id": goal.id,
                "name": goal.name,
                "status": goal.status,
                "baseline_session_id": goal.baseline_session_id,
                "last_progress": goal.composition.get("last_progress"),
                # Components are included so the dashboard's F0 gauge can read
                # the target range from the goal config (M4 §5.3) without a
                # second goals fetch.
                "components": [
                    {
                        "id": component.id,
                        "goal_type": component.goal_type,
                        "config": component.config,
                        "weight": component.weight,
                    }
                    for component in goal.components
                ],
            }
            for goal in goals
        ],
        "sessions": [
            {
                "id": session.id,
                "user_session_number": session.user_session_number,
                "status": session.status,
                "self_rating": session.self_rating,
                "created_at": session.created_at.isoformat(),
            }
            for session in sessions
        ],
    }


@router.get("/trends")
def get_trends(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Per-session feature medians for analyzed sessions, oldest first.

    Only ``analyzed`` sessions have feature vectors; pending/analyzing/failed
    sessions are excluded (their features would be empty or partial).

    As of M4, these are consumed in the dashboard screen
    (``frontend/src/dashboard/DashboardScreen.tsx``) to generate charts,
    so we return detailed ``features`` data that isn't required for a high level summary.
    """
    sessions = (
        db.query(VoiceSession)
        .filter(
            VoiceSession.user_id == current_user.id,
            VoiceSession.status == "analyzed",
        )
        .order_by(VoiceSession.created_at)
        .all()
    )
    return {
        "sessions": [
            {
                "id": session.id,
                "user_session_number": session.user_session_number,
                "created_at": session.created_at.isoformat(),
                "features": _session_feature_medians(session),
            }
            for session in sessions
        ]
    }