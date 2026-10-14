"""User routes: profile and consent acceptance (M3 ticket §7.3, §12).

The consent endpoint records a nullable ``consent_accepted_at`` timestamp on
the users row. v1 has a single static consent text, so a timestamp is
sufficient; a versioned consent table is the M5 upgrade (backlog).
"""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import User
from voice_toolbox.storage import get_storage

router = APIRouter(prefix="/users", tags=["users"])


class UserOut(BaseModel):
    id: int
    email: str
    consent_accepted_at: datetime | None

    model_config = {"from_attributes": True}


@router.get("/me", response_model=UserOut)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Return the current user's profile (used by onboarding to decide state)."""
    return current_user


@router.post("/me/consent", response_model=UserOut)
def accept_consent(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Record consent acceptance.

    Idempotent: re-accepting refreshes the timestamp rather than erroring, so
    the frontend can call it unconditionally when the user confirms.
    """
    current_user.consent_accepted_at = func.now()
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete the account and all data immediately (M5 ticket §4.3).

    The frontend confirms first. Audio objects are removed from storage before
    the rows, which cascade to recordings, feature vectors, goals, and goal
    components. NOTE: when M5 adds user_consents and refresh_tokens, their
    rows must be covered here too (U5/U6).
    """
    storage = get_storage()
    for session in current_user.sessions:
        for recording in session.recordings:
            storage.delete(recording.audio_ref)
    db.delete(current_user)
    db.commit()