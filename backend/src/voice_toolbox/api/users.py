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
from voice_toolbox.db.models import User, UserConsent
from voice_toolbox.storage import get_storage

router = APIRouter(prefix="/users", tags=["users"])

# Consent text version, in code (M5 ticket §4.4). Bump when the consent text
# changes; users with an older accepted version are re-prompted.
CONSENT_VERSION = 1


class UserOut(BaseModel):
    id: int
    email: str
    consent_accepted_at: datetime | None
    # Latest consent version the user accepted (M5 §4.4); None if never.
    consent_version: int | None
    # Current consent version in code (M5 §5.5). The frontend compares this
    # against consent_version to decide whether to re-prompt. Defaults to the
    # code constant — the User ORM object has no such attribute, so Pydantic
    # falls back to the default when validating from attributes.
    current_consent_version: int = CONSENT_VERSION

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
    """Record consent acceptance for the current version (M5 ticket §4.4).

    Idempotent per version: re-accepting refreshes the accepted_at timestamp
    rather than duplicating the row. The legacy ``users.consent_accepted_at``
    is also set for backward compatibility with the M3 onboarding flow.
    """
    consent = (
        db.query(UserConsent)
        .filter(
            UserConsent.user_id == current_user.id,
            UserConsent.consent_version == CONSENT_VERSION,
        )
        .first()
    )
    if consent is None:
        consent = UserConsent(
            user_id=current_user.id, consent_version=CONSENT_VERSION
        )
        db.add(consent)
    consent.accepted_at = func.now()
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