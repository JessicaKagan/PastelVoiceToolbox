"""Stimuli route: list stimulus sets (spec §7.1).

The frontend uses this to render the session flow and to upload recordings
with the correct stimulus_id. Never hardcode stimulus IDs in the frontend —
they depend on DB seeding order.

``?version=N`` filters to one stimulus set version; omitted returns all
versions (issue #71). The frontend explicitly requests the version it wants
(e.g. V1 during dev) so a newly seeded set doesn't leak into the session flow.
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
    # Content to read for sentence/passage stimuli; NULL for vowels.
    text: str | None
    version: int

    model_config = {"from_attributes": True}


@router.get("", response_model=list[StimulusOut])
def list_stimuli(
    version: int | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Stimulus]:
    query = db.query(Stimulus)
    if version is not None:
        query = query.filter(Stimulus.version == version)
    return query.order_by(Stimulus.id).all()