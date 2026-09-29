"""Stimuli route: list the current stimulus set (spec §7.1).

The frontend uses this to render the session flow and to upload recordings
with the correct stimulus_id. Never hardcode stimulus IDs in the frontend —
they depend on DB seeding order.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import Stimulus, User

router = APIRouter(prefix="/stimuli", tags=["stimuli"])


class StimulusOut(BaseModel):
    id: int
    kind: str
    prompt_text: str
    version: int

    model_config = {"from_attributes": True}


@router.get("", response_model=list[StimulusOut])
def list_stimuli(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Stimulus]:
    return db.query(Stimulus).order_by(Stimulus.id).all()