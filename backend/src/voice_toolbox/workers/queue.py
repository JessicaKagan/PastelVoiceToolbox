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

Fail-fast Redis (issue #68): a down Redis must cost milliseconds, not seconds.
Every ``POST /analyze`` calls :func:`enqueue_analysis`; before this change the
connection attempt had no ``socket_connect_timeout`` and blocked ~4s per call
when Redis was unreachable, which dominated the backend test suite's runtime.
The pattern mirrors :mod:`voice_toolbox.security.ratelimit` — a short connect
timeout plus a failure cooldown — with each module keeping its own cooldown
state (see ``plans/issue-68-slow-tests-performance.md``).

The startup recovery sweep (:func:`recover_stuck_analyses`) is the
defense-in-depth: a container recycle can strand a session in ``analyzing``
with no live worker; it re-enqueues (or, with no Redis, re-runs inline) so the
session still completes.
"""

from __future__ import annotations

import time

import redis
from redis.exceptions import RedisError
from rq import Queue

from voice_toolbox.config import settings
from voice_toolbox.db.base import SessionLocal
from voice_toolbox.db.models import Session
from voice_toolbox.workers.analysis import run_analysis

ANALYSIS_QUEUE_NAME = "analysis"
ANALYSIS_JOB_TIMEOUT = 300  # Parselmouth analysis of a few-second recording

# Fail-fast Redis handling (issue #68). Mirrors security/ratelimit.py: a short
# connect timeout keeps the in-process fallback fast, and the cooldown stops
# repeated attempts against a down Redis. Each module keeps its own cooldown
# state — sharing it would couple the worker layer to the HTTP middleware.
_REDIS_CONNECT_TIMEOUT_SECONDS = 0.5
_REDIS_DOWN_COOLDOWN_SECONDS = 60

_redis: redis.Redis | None = None
_redis_down_until = 0.0


def _get_connection() -> redis.Redis | None:
    """Return a cached Redis connection, or None while in the failure cooldown.

    Constructed lazily — nothing connects at import; the first operation
    surfaces availability. A short connect timeout means a down Redis fails
    fast instead of stalling the request.
    """
    global _redis, _redis_down_until
    if time.time() < _redis_down_until:
        return None
    if _redis is None:
        _redis = redis.Redis.from_url(
            settings.redis_url, socket_connect_timeout=_REDIS_CONNECT_TIMEOUT_SECONDS
        )
    return _redis


def _get_queue() -> Queue | None:
    """Return the RQ queue, or None while Redis is in the failure cooldown."""
    connection = _get_connection()
    if connection is None:
        return None
    return Queue(ANALYSIS_QUEUE_NAME, connection=connection)


def enqueue_analysis(session_id: int) -> bool:
    """Enqueue an analysis job on the RQ queue.

    Returns True when the job was queued; False when Redis is unreachable so
    the caller can fall back to in-process execution (dev/tests).
    """
    global _redis, _redis_down_until
    connection = _get_connection()
    if connection is None:
        return False
    try:
        # Establish the connection with a single bounded attempt BEFORE RQ's
        # multi-operation enqueue, so a down Redis costs one connect timeout
        # (~0.5s) instead of one per RQ operation.
        connection.ping()
        Queue(ANALYSIS_QUEUE_NAME, connection=connection).enqueue(
            run_analysis, session_id, job_timeout=ANALYSIS_JOB_TIMEOUT
        )
        return True
    except RedisError:
        # Drop the cached connection and enter the cooldown so subsequent
        # calls use the in-process fallback without re-attempting Redis.
        _redis = None
        _redis_down_until = time.time() + _REDIS_DOWN_COOLDOWN_SECONDS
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
