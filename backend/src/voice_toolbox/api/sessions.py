"""Session routes: create, upload recordings, rate, analyze, report (spec §7.1).

Ownership is enforced on every route (M2 ticket §8). Analysis runs via
FastAPI BackgroundTasks (M2 ticket §9).
"""

from __future__ import annotations

import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import numpy as np
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from pydantic import BaseModel
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.config import settings
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import Recording, Session as VoiceSession
from voice_toolbox.db.models import Stimulus, User
from voice_toolbox.features.pitch import DEFAULT_PITCH_PARAMS
from voice_toolbox.stimuli import CURRENT_STIMULUS_SET_VERSION
from voice_toolbox.storage import get_storage
from voice_toolbox.workers.analysis import run_analysis
from voice_toolbox.workers.purge import purge_expired_recordings
from voice_toolbox.workers.queue import enqueue_analysis

router = APIRouter(tags=["sessions"])

ALLOWED_EXTENSIONS = {".wav", ".flac"}

def _now_utc_naive() -> datetime:
    """Naive-UTC now, matching the DB's naive-UTC timestamp convention."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _transcode_to_flac(data: bytes) -> bytes:
    """Transcode WAV bytes to FLAC bytes using Parselmouth.

    The browser uploads WAV (trivial to encode); the backend stores FLAC
    (lossless, ~half the size) per spec §11.3 (M3 decision).
    """
    import parselmouth

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as wav_file:
        wav_file.write(data)
        wav_path = Path(wav_file.name)
    flac_path = wav_path.with_suffix(".flac")
    try:
        sound = parselmouth.Sound(str(wav_path))
        sound.save(str(flac_path), parselmouth.SoundFileFormat.FLAC)
        return flac_path.read_bytes()
    finally:
        wav_path.unlink(missing_ok=True)
        flac_path.unlink(missing_ok=True)


class CreateSessionRequest(BaseModel):
    # Optional: falls back to CURRENT_STIMULUS_SET_VERSION when omitted
    # (issue #71). The frontend sends the version explicitly during dev.
    stimulus_set_version: int | None = None
    # Raw-audio opt-in (M5 ticket §4.2): default off — audio is deleted at the
    # session's terminal state unless the user opted in.
    raw_audio_opt_in: bool = False


class RatingRequest(BaseModel):
    self_rating: dict


class SessionOut(BaseModel):
    id: int
    # Per-user session number (assigned at creation). The global auto-increment
    # `id` is meaningless to a user, so the UI displays this instead.
    user_session_number: int
    stimulus_set_version: int
    # Whether raw audio is retained for this session (M5 ticket §4.2).
    raw_audio_opt_in: bool
    self_rating: dict | None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


def _get_owned_session(session_id: int, current_user: User, db: Session) -> VoiceSession:
    session = (
        db.query(VoiceSession)
        .filter(
            VoiceSession.id == session_id,
            VoiceSession.user_id == current_user.id,
        )
        .first()
    )
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.post("/sessions", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    request: CreateSessionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceSession:
    # Per-user session number: the user's session count + 1. Stored (not
    # computed on read) so numbers stay stable even if sessions are later
    # soft-deleted (M5).
    session_count = (
        db.query(VoiceSession)
        .filter(VoiceSession.user_id == current_user.id)
        .count()
    )
    session = VoiceSession(
        user_id=current_user.id,
        user_session_number=session_count + 1,
        stimulus_set_version=request.stimulus_set_version or CURRENT_STIMULUS_SET_VERSION,
        raw_audio_opt_in=request.raw_audio_opt_in,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.post("/sessions/{session_id}/recordings", status_code=status.HTTP_201_CREATED)
async def upload_recording(
    session_id: int,
    stimulus_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Upload one recording for a stimulus. Check ownership BEFORE writing.

    Only `pending` sessions accept uploads (issue #79): once a session leaves
    the pre-analysis phase (analyzing/analyzed/failed — or it was canceled and
    hard-deleted), further trials are rejected with 409. This closes the
    "submit data for a session after we've written it off" hole.
    """
    session = _get_owned_session(session_id, current_user, db)
    if session.status != "pending":
        raise HTTPException(
            status_code=409, detail="This session is no longer accepting recordings"
        )

    stimulus = db.get(Stimulus, stimulus_id)
    if stimulus is None:
        raise HTTPException(status_code=404, detail="Stimulus not found")

    extension = "." + (file.filename or "").rsplit(".", 1)[-1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400, detail="Only WAV and FLAC uploads are supported"
        )

    data = await file.read()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Upload exceeds {settings.max_upload_bytes} byte limit",
        )

    # Transcode WAV → FLAC for storage (M3 decision). FLAC uploads are
    # stored as-is.
    if extension == ".wav":
        data = _transcode_to_flac(data)
        extension = ".flac"

    key = f"{session.user_id}/{session.id}/{stimulus_id}/{uuid.uuid4().hex}{extension}"
    audio_ref = get_storage().save(data, key)

    recording = Recording(
        session_id=session.id,
        stimulus_id=stimulus.id,
        audio_ref=audio_ref,
    )
    db.add(recording)
    db.commit()
    db.refresh(recording)
    return {"id": recording.id, "audio_ref": recording.audio_ref}


@router.post("/sessions/{session_id}/ratings", response_model=SessionOut)
def submit_ratings(
    session_id: int,
    request: RatingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceSession:
    session = _get_owned_session(session_id, current_user, db)
    session.self_rating = request.self_rating
    db.commit()
    db.refresh(session)
    return session


@router.post("/sessions/{session_id}/analyze", response_model=SessionOut)
def trigger_analysis(
    session_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceSession:
    """Trigger analysis. Re-analyze allowed; concurrent runs rejected (M2 §12).

    M7 §5.4: enqueue via the analysis queue (RQ + Redis) when available; fall
    back to in-process BackgroundTasks when Redis is unreachable (dev/tests).
    The API contract (status → poll) is unchanged either way.
    """
    session = _get_owned_session(session_id, current_user, db)
    if session.status == "analyzing":
        raise HTTPException(status_code=409, detail="Analysis already in progress")
    session.status = "analyzing"
    db.commit()
    if not enqueue_analysis(session.id):
        background_tasks.add_task(run_analysis, session.id)
    db.refresh(session)
    return session


@router.post("/sessions/{session_id}/reset", response_model=SessionOut)
def reset_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceSession:
    """Discard a pending session's prior trials for resume-as-restart (#79).

    Deletes each recording's stored audio and row (the feature-vector cascade)
    and clears the self-rating, but keeps the session number and created_at so
    the user re-records all three trials under the same session. Only a
    ``pending`` session can be reset; a session past that phase is a completed
    (or failed) record and must not be wiped.
    """
    session = _get_owned_session(session_id, current_user, db)
    if session.status != "pending":
        raise HTTPException(
            status_code=409, detail="Only pending sessions can be reset"
        )
    for recording in session.recordings:
        get_storage().delete(recording.audio_ref)
    # Clearing the relationship delete-orphans the recording rows (cascading to
    # their feature vectors) and leaves a clean, empty pending session.
    session.recordings.clear()
    session.self_rating = None
    db.commit()
    db.refresh(session)
    return session


@router.post("/sessions/{session_id}/cancel", status_code=status.HTTP_204_NO_CONTENT)
def cancel_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Cancel an abandoned pending session: hard-delete it (issue #79).

    Removes each recording's stored audio and the session row, so it vanishes
    from "Recent sessions" immediately. Only a ``pending`` session can be
    canceled; a session past that phase is a completed (or failed) record that
    must not be deleted. Hard-deleting a pending session is safe because it is
    never referenced as a goal baseline (baselines are only assigned to
    analyzed sessions).
    """
    session = _get_owned_session(session_id, current_user, db)
    if session.status != "pending":
        raise HTTPException(
            status_code=409, detail="Only pending sessions can be canceled"
        )
    for recording in session.recordings:
        get_storage().delete(recording.audio_ref)
    db.delete(session)
    db.commit()


@router.get("/sessions/{session_id}", response_model=SessionOut)
def get_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceSession:
    return _get_owned_session(session_id, current_user, db)


@router.get("/sessions/{session_id}/report")
def get_report(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Per-session report: feature values, quality, comparison to baseline.

    Soft-deleted recordings are excluded (M5 ticket §4.3).
    """
    purge_expired_recordings(db)
    session = _get_owned_session(session_id, current_user, db)
    recordings = []
    for recording in session.recordings:
        if recording.deleted_at is not None:
            continue
        vector = recording.feature_vector
        recordings.append(
            {
                "id": recording.id,
                "stimulus_id": recording.stimulus_id,
                "quality": recording.quality_flags,
                "features": vector.features if vector else None,
                "extractor_version": vector.extractor_version if vector else None,
            }
        )
    return {
        "session_id": session.id,
        "user_session_number": session.user_session_number,
        "status": session.status,
        "recordings": recordings,
    }


def _extract_f0_contour(audio_bytes: bytes, suffix: str) -> tuple[list[float], list[float]]:
    """Extract the voiced-frame F0 contour (times, Hz) from audio bytes.

    On-demand extraction (M4 ticket §4.2): the contour is not stored — it is
    recomputed from the stored FLAC when the report screen requests it. Uses
    the same pitch parameters as the M1 feature extractors so the contour
    matches the aggregated f0_mean_sustained value.
    """
    import parselmouth

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp_file:
        temp_file.write(audio_bytes)
        path = Path(temp_file.name)
    try:
        sound = parselmouth.Sound(str(path))
        pitch = sound.to_pitch_ac(
            time_step=DEFAULT_PITCH_PARAMS["time_step"],
            pitch_floor=DEFAULT_PITCH_PARAMS["pitch_floor"],
            pitch_ceiling=DEFAULT_PITCH_PARAMS["pitch_ceiling"],
        )
        times = pitch.xs()
        frequencies = pitch.selected_array["frequency"]
        voiced = frequencies > 0.0
        return (
            [float(t) for t in times[voiced]],
            [float(f) for f in frequencies[voiced]],
        )
    finally:
        path.unlink(missing_ok=True)


# Contour extractors, keyed by feature id. A contour is a time series of some
# feature (F0, formants, intensity...); the endpoint is generic and the
# extractor registry is the seam for new contour types (M4 review). Only f0
# is registered in M4; formant/intensity contours are future additions.
CONTOUR_EXTRACTORS: dict[str, Callable[[bytes, str], tuple[list[float], list[float]]]] = {
    "f0": _extract_f0_contour,
}


@router.get("/sessions/{session_id}/contour")
def get_contour(
    session_id: int,
    recording_id: int,
    feature: str = "f0",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Per-frame contour for one feature of one recording (M4 ticket §4.2).

    Ownership is enforced on the session; the recording must belong to it.
    Soft-deleted recordings 404 (M5 ticket §4.3).
    """
    purge_expired_recordings(db)
    session = _get_owned_session(session_id, current_user, db)
    recording = (
        db.query(Recording)
        .filter(Recording.id == recording_id, Recording.session_id == session.id)
        .first()
    )
    if recording is None or recording.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Recording not found")

    extractor = CONTOUR_EXTRACTORS.get(feature)
    if extractor is None:
        raise HTTPException(
            status_code=400, detail=f"Unsupported contour feature: {feature!r}"
        )

    audio_bytes = get_storage().load(recording.audio_ref)
    suffix = Path(recording.audio_ref).suffix or ".wav"
    times, values = extractor(audio_bytes, suffix)
    return {
        "recording_id": recording.id,
        "feature": feature,
        "times": times,
        "values": values,
    }


@router.delete("/recordings/{recording_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_recording(
    recording_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Soft-delete a recording (M5 ticket §4.3): undo-friendly, purged later.

    The row and audio stay until the grace period elapses, so the user can
    undelete. Ownership via join.
    """
    purge_expired_recordings(db)
    recording = (
        db.query(Recording)
        .join(VoiceSession, Recording.session_id == VoiceSession.id)
        .filter(
            Recording.id == recording_id,
            VoiceSession.user_id == current_user.id,
        )
        .first()
    )
    if recording is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    recording.deleted_at = _now_utc_naive()
    db.commit()


@router.post("/recordings/{recording_id}/undelete", status_code=status.HTTP_204_NO_CONTENT)
def undelete_recording(
    recording_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Restore a soft-deleted recording within the grace period (M5 §4.3).

    Past the grace period the recording is purged, so undelete 404s.
    """
    purge_expired_recordings(db)
    recording = (
        db.query(Recording)
        .join(VoiceSession, Recording.session_id == VoiceSession.id)
        .filter(
            Recording.id == recording_id,
            VoiceSession.user_id == current_user.id,
        )
        .first()
    )
    if recording is None or recording.deleted_at is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    recording.deleted_at = None
    db.commit()