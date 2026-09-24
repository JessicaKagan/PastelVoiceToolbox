"""Dashboard route: composite progress data (spec §7.1, §6.1).

Returns the user's goals with their latest progress (computed by the
analysis worker) plus recent sessions with self-ratings for the dual-track
overlay.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import Goal, Session as VoiceSession
from voice_toolbox.db.models import User

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("")
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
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
            }
            for goal in goals
        ],
        "sessions": [
            {
                "id": session.id,
                "status": session.status,
                "self_rating": session.self_rating,
                "created_at": session.created_at.isoformat(),
            }
            for session in sessions
        ],
    }