"""Per-user rate limiting (issue #27).

Two-layer scheme: specific fixed-window buckets on the expensive/abuse-prone
routes (upload, analyze, session creation) plus a general per-user catch-all
as a backstop for aggregate abuse. Enforced by a pure ASGI middleware so it
never touches the response body (BackgroundTasks and streaming are unaffected).

Mechanism: a hand-rolled fixed-window counter — atomic ``INCR`` + ``EXPIRE``
(EXPIRE set only when INCR returns 1), keyed ``rate:{bucket}:{user_id}``.
Storage reuses ``VOICE_TOOLBOX_REDIS_URL`` (Valkey in prod — no infra change);
when Redis is unreachable it falls back to an in-memory dict, mirroring the
``enqueue_analysis`` fallback (per-process — fine for dev/tests; documented).
"""

from __future__ import annotations

import json
import re
import threading
import time
from dataclasses import dataclass

import redis
from redis.exceptions import RedisError

from voice_toolbox.config import settings
from voice_toolbox.security.auth import decode_access_token

# Bucket names (also the Redis key segment after ``rate:``).
BUCKET_UPLOAD = "upload"
BUCKET_ANALYZE = "analyze"
BUCKET_SESSION = "session"
BUCKET_REQUESTS = "requests"  # general catch-all

# Path-specific bucket mapping (method, path regex) -> bucket. Session ids are
# ints, so the regexes are precise. The general bucket applies to every
# authenticated request regardless of match.
_SPECIFIC_BUCKETS: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("POST", re.compile(r"^/api/sessions$"), BUCKET_SESSION),
    ("POST", re.compile(r"^/api/sessions/\d+/recordings$"), BUCKET_UPLOAD),
    ("POST", re.compile(r"^/api/sessions/\d+/analyze$"), BUCKET_ANALYZE),
)

# Exempt paths (exact match) and methods. Health probes and CORS preflight are
# not authenticated traffic and must never be rate limited.
_EXEMPT_PATHS = {"/api/health"}
_EXEMPT_METHODS = {"OPTIONS"}


@dataclass(frozen=True)
class RateLimitResult:
    """Outcome of a single bucket check."""

    allowed: bool
    remaining: int
    reset_epoch: int  # unix seconds when the window resets


# After a Redis failure, don't retry the connection for this long. This runs on
# every authenticated request, so without a cooldown a down Redis would stall
# each request on the connect timeout (and the in-memory fallback would be
# slow). A cooldown makes the fallback effectively free after the first failure
# (dev/tests); in production Redis is up from the start, so it never trips.
_REDIS_DOWN_COOLDOWN_SECONDS = 60


class RateLimitStore:
    """Fixed-window counter backend: Redis with an in-memory fallback.

    ``check`` tries Redis first; on any ``RedisError`` it falls back to the
    in-memory dict (per-process — the same contract as ``enqueue_analysis``)
    and enters a short cooldown so the fallback stays fast. ``reset`` clears
    the in-memory counters (test seam; the Redis keys expire on their own).
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        # key -> (count, window_start_epoch)
        self._counters: dict[str, tuple[int, float]] = {}
        self._redis: redis.Redis | None = None
        self._redis_down_until = 0.0

    def _get_redis(self) -> redis.Redis | None:
        """Return a cached Redis connection, or None while in the cooldown.

        A short connect timeout keeps the in-memory fallback fast: this runs on
        every authenticated request, so a filtered/hanging port must not stall
        the request while the connection attempt times out.
        """
        if time.time() < self._redis_down_until:
            return None
        if self._redis is None:
            self._redis = redis.Redis.from_url(
                settings.redis_url, socket_connect_timeout=0.5
            )
        return self._redis

    def _check_redis(self, key: str, limit: int, window: int) -> RateLimitResult | None:
        """Atomic INCR + EXPIRE. Returns None on RedisError (caller falls back)."""
        client = self._get_redis()
        if client is None:
            return None
        try:
            count = client.incr(key)
            if count == 1:
                client.expire(key, window)
            ttl = client.ttl(key)
            remaining = max(0, limit - count)
            reset_epoch = int(time.time()) + ttl
            return RateLimitResult(
                allowed=count <= limit,
                remaining=remaining,
                reset_epoch=reset_epoch,
            )
        except RedisError:
            # Drop the cached connection and enter the cooldown so the next
            # calls use the in-memory fallback without re-attempting Redis.
            self._redis = None
            self._redis_down_until = time.time() + _REDIS_DOWN_COOLDOWN_SECONDS
            return None

    def _check_memory(self, key: str, limit: int, window: int) -> RateLimitResult:
        with self._lock:
            now = time.time()
            count, window_start = self._counters.get(key, (0, now))
            if now - window_start >= window:
                count, window_start = 0, now
            count += 1
            self._counters[key] = (count, window_start)
            remaining = max(0, limit - count)
            reset_epoch = int(window_start + window)
            return RateLimitResult(
                allowed=count <= limit,
                remaining=remaining,
                reset_epoch=reset_epoch,
            )

    def check(self, bucket: str, user_id: int, limit: int, window: int) -> RateLimitResult:
        """Increment the bucket counter and report whether the request is allowed."""
        key = f"rate:{bucket}:{user_id}"
        result = self._check_redis(key, limit, window)
        if result is not None:
            return result
        return self._check_memory(key, limit, window)

    def reset(self) -> None:
        """Clear in-memory counters (test seam)."""
        with self._lock:
            self._counters.clear()


# Module-level singleton so the middleware and tests share one store.
rate_limit_store = RateLimitStore()


class RateLimitMiddleware:
    """Pure ASGI middleware enforcing the two-layer per-user rate limits.

    Reads ``settings`` at request time so tests can monkeypatch limits. Exempts
    non-HTTP scopes, OPTIONS preflight, and ``/api/health``. Decodes the JWT to
    ``user_id``; on any decode failure it passes through (the endpoint's own
    ``get_current_user`` returns 401 — rate limiting applies to authenticated
    traffic only, which also naturally exempts the cookie-authenticated
    ``/auth/refresh`` and ``/auth/logout``).
    """

    def __init__(self, app, store: RateLimitStore | None = None) -> None:
        self.app = app
        self.store = store or rate_limit_store

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if not settings.rate_limit_enabled:
            await self.app(scope, receive, send)
            return

        method = scope["method"]
        path = scope["path"]
        if method in _EXEMPT_METHODS or path in _EXEMPT_PATHS:
            await self.app(scope, receive, send)
            return

        user_id = self._extract_user_id(scope)
        if user_id is None:
            await self.app(scope, receive, send)
            return

        check_order, report_bucket = self._buckets_for(method, path)
        report_result: RateLimitResult | None = None
        report_limit = 0
        for bucket in check_order:
            limit, window = self._limits_for(bucket)
            result = self.store.check(bucket, user_id, limit, window)
            if bucket == report_bucket:
                report_result, report_limit = result, limit
            if not result.allowed:
                await self._send_429(send, result, limit)
                return

        # Pass through, adding X-RateLimit-* headers for the reported bucket.
        assert report_result is not None
        await self.app(scope, receive, self._wrap_send(send, report_result, report_limit))

    def _extract_user_id(self, scope) -> int | None:
        """Decode the bearer JWT to a user id, or None when absent/invalid."""
        headers = dict(scope.get("headers") or [])
        auth = headers.get(b"authorization")
        if not auth:
            return None
        try:
            scheme, _, token = auth.decode("utf-8").partition(" ")
            if scheme.lower() != "bearer" or not token:
                return None
            return decode_access_token(token)
        except Exception:
            return None

    def _buckets_for(self, method: str, path: str) -> tuple[list[str], str]:
        """Return (check_order, report_bucket).

        The general bucket is always checked first, then the path-specific
        bucket when one matches. The reported bucket is the specific one when
        matched (it is the more restrictive), else the general bucket.
        """
        specific = None
        for m, pattern, bucket in _SPECIFIC_BUCKETS:
            if method == m and pattern.fullmatch(path):
                specific = bucket
                break
        check_order = [BUCKET_REQUESTS]
        if specific is not None:
            check_order.append(specific)
        return check_order, specific or BUCKET_REQUESTS

    def _limits_for(self, bucket: str) -> tuple[int, int]:
        """Return (limit, window_seconds) for a bucket from settings."""
        if bucket == BUCKET_UPLOAD:
            return settings.rate_limit_upload_limit, settings.rate_limit_upload_window_seconds
        if bucket == BUCKET_ANALYZE:
            return settings.rate_limit_analyze_limit, settings.rate_limit_analyze_window_seconds
        if bucket == BUCKET_SESSION:
            return settings.rate_limit_session_limit, settings.rate_limit_session_window_seconds
        return settings.rate_limit_requests_limit, settings.rate_limit_requests_window_seconds

    async def _send_429(self, send, result: RateLimitResult, limit: int) -> None:
        retry_after = max(1, result.reset_epoch - int(time.time()))
        body = json.dumps(
            {"detail": f"Rate limit exceeded. Try again in {retry_after} seconds."}
        ).encode("utf-8")
        headers = [
            (b"content-type", b"application/json"),
            (b"retry-after", str(retry_after).encode("ascii")),
            (b"x-ratelimit-limit", str(limit).encode("ascii")),
            (b"x-ratelimit-remaining", b"0"),
            (b"x-ratelimit-reset", str(result.reset_epoch).encode("ascii")),
        ]
        await send({"type": "http.response.start", "status": 429, "headers": headers})
        await send({"type": "http.response.body", "body": body})

    def _wrap_send(self, send, result: RateLimitResult, limit: int):
        """Wrap ``send`` to add X-RateLimit-* headers to the response start."""

        async def send_with_headers(message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                headers.extend(
                    [
                        (b"x-ratelimit-limit", str(limit).encode("ascii")),
                        (b"x-ratelimit-remaining", str(result.remaining).encode("ascii")),
                        (b"x-ratelimit-reset", str(result.reset_epoch).encode("ascii")),
                    ]
                )
                message = {**message, "headers": headers}
            await send(message)

        return send_with_headers