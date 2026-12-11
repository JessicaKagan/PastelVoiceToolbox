"""Scheduled purge sweep for soft-deleted recordings (issue #33).

M5 §4.3 soft-deletes recordings (10–15 min undo window) and then purges them
(audio object + row). Originally this ran lazily on access; issue #33 adds a
periodic sweep so expired recordings are purged even when never accessed again.

This module is the single home for the purge logic:

- :func:`purge_expired_recordings` — the pure work function. It takes a
  caller-provided session so the API's lazy purge (defense-in-depth) can pass
  its request session and tests can pass a fixture session.
- :func:`delete_stale_pending_sessions` — hard-deletes long-abandoned
  ``pending`` sessions (issue #79), the defense-in-depth complement to the
  resume-as-restart recovery flow.
- :func:`run_purge_sweep` — opens its own session and runs the purge. This is
  the APScheduler job target in the RQ worker (mirrors
  :func:`voice_toolbox.workers.queue.recover_stuck_analyses`).

The scheduled sweep runs in the RQ worker process; the API keeps the lazy purge
as defense-in-depth (dev-without-worker and accessed data purge sooner). Both
paths share this module, so behavior is consistent and idempotent.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from voice_toolbox.config import settings
from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Recording, Session as VoiceSession
from voice_toolbox.storage import get_storage

# Soft-delete grace period (M5 ticket §4.3): recordings can be undeleted within
# this window; after it they are purged (audio object + row).
SOFT_DELETE_GRACE_MINUTES = 15


def _now_utc_naive() -> datetime:
    """Naive-UTC now, matching the DB's naive-UTC timestamp convention."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def purge_expired_recordings(db: Session) -> int:
    """Purge soft-deleted recordings past the grace period (M5 §4.3).

    Removes the audio object and the row (cascading to the feature vector).
    Younger deletions keep their audio so the undo window works. Returns the
    number of recordings purged.
    """
    cutoff = _now_utc_naive() - timedelta(minutes=SOFT_DELETE_GRACE_MINUTES)
    expired = (
        db.query(Recording)
        .filter(Recording.deleted_at.is_not(None), Recording.deleted_at < cutoff)
        .all()
    )
    for recording in expired:
        get_storage().delete(recording.audio_ref)
        db.delete(recording)
    if expired:
        db.commit()
    return len(expired)


def delete_stale_pending_sessions(db: Session) -> int:
    """Hard-delete long-abandoned ``pending`` sessions (issue #79).

    A session stuck in ``pending`` (created but never analyzed — the user
    reloaded, lost connection, or abandoned) past ``pending_session_ttl_hours``
    is treated as permanently abandoned: its stored audio and row are removed so
    it stops accumulating and disappears from the dashboard. Resume-as-restart is
    the primary recovery path, so the TTL (default 24h) is intentionally
    generous — this is defense-in-depth for permanently abandoned sessions only.
    Hard-deleting is safe because a pending session is never a goal baseline.
    Returns the number of sessions deleted.
    """
    cutoff = _now_utc_naive() - timedelta(hours=settings.pending_session_ttl_hours)
    stale = (
        db.query(VoiceSession)
        .filter(VoiceSession.status == "pending", VoiceSession.created_at < cutoff)
        .all()
    )
    for session in stale:
        for recording in session.recordings:
            get_storage().delete(recording.audio_ref)
        db.delete(session)
    if stale:
        db.commit()
    return len(stale)


def run_purge_sweep() -> int:
    """Run the purge sweep with its own session (scheduler job target).

    Opens a short-lived session, purges expired soft-deleted recordings and
    deletes stale ``pending`` sessions (issue #79), and closes it. Returns the
    combined number of recordings/sessions removed.
    """
    db = SessionLocal()
    try:
        return purge_expired_recordings(db) + delete_stale_pending_sessions(db)
    finally:
        db.close()