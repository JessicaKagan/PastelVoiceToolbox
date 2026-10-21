"""Analysis queue interface (M7 ticket §5.4).

The API knows only :func:`enqueue_analysis`; the worker entrypoint
(:mod:`voice_toolbox.workers.rq_worker`) consumes the queue. ``run_analysis``
(:mod:`voice_toolbox.workers.analysis`) stays the pure work function, so the
implementation is **Celery-painless**: swapping RQ → Celery later touches only
this module and the worker entrypoint.

Fallback: when Redis is unavailable (dev without Redis, tests), enqueue returns
False and the caller falls back to in-process execution (FastAPI
BackgroundTasks), so the dev/test experience is unchanged and the API contract
(POST /analyze → status poll) is identical either way.

The startup recovery sweep (:func:`recover_stuck_analyses`) is the
defense-in-depth: a container recycle can strand a session in ``analyzing``
with no live worker; it re-enqueues (or, with no Redis, re-runs inline) so the
session still completes.
"""

from __future__ import annotations

import redis
from rq import Queue

from voice_toolbox.config import settings
from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Session
from voice_toolbox.workers.analysis import run_analysis

ANALYSIS_QUEUE_NAME = "analysis"
ANALYSIS_JOB_TIMEOUT = 300  # Parselmouth analysis of a few-second recording


def _get_connection() -> redis.Redis:
    """Return a Redis connection. Constructed lazily — nothing connects at
    import; the first operation surfaces availability."""
    return redis.Redis.from_url(settings.redis_url)


def _get_queue() -> Queue:
    return Queue(ANALYSIS_QUEUE_NAME, connection=_get_connection())


def enqueue_analysis(session_id: int) -> bool:
    """Enqueue an analysis job on the RQ queue.

    Returns True when the job was queued; False when Redis is unreachable so
    the caller can fall back to in-process execution (dev/tests).
    """
    try:
        _get_queue().enqueue(run_analysis, session_id, job_timeout=ANALYSIS_JOB_TIMEOUT)
        return True
    except redis.exceptions.RedisError:
        return False


def recover_stuck_analyses() -> None:
    """Re-queue sessions stuck in ``analyzing`` (defense-in-depth, M7 §5.4).

    Called at API boot. A container recycle can strand a session in
    ``analyzing`` with no live worker. With Redis the job is re-enqueued for
    the worker; without Redis (dev) it is re-run inline so the session still
    completes.
    """
    db = SessionLocal()
    try:
        stuck = db.query(Session).filter(Session.status == "analyzing").all()
    finally:
        db.close()
    for session in stuck:
        if not enqueue_analysis(session.id):
            run_analysis(session.id)
