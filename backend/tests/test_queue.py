"""Tests for the analysis queue's fail-fast Redis handling (issue #68).

The queue must degrade to the in-process fallback quickly when Redis is
unreachable: a down Redis should cost milliseconds, not the ~4s connect
attempt that made every ``POST /analyze`` test slow.
"""

from __future__ import annotations

import time

import pytest

from voice_toolbox.config import settings
from voice_toolbox.workers import queue as queue_mod
from voice_toolbox.workers.queue import enqueue_analysis

# A port nothing listens on: connection refused is immediate on localhost, and
# the 0.5s socket_connect_timeout caps it in any environment.
DEAD_REDIS_URL = "redis://127.0.0.1:1/0"


@pytest.fixture(autouse=True)
def _isolate_queue_state():
    """Reset the module-level connection + cooldown between tests."""
    queue_mod._redis = None
    queue_mod._redis_down_until = 0.0
    yield
    queue_mod._redis = None
    queue_mod._redis_down_until = 0.0


def test_enqueue_returns_false_fast_when_redis_down(monkeypatch):
    """A dead Redis must not stall the analyze path (issue #68)."""
    monkeypatch.setattr(settings, "redis_url", DEAD_REDIS_URL)

    start = time.perf_counter()
    queued = enqueue_analysis(1)
    elapsed = time.perf_counter() - start

    assert queued is False
    assert elapsed < 1.0, f"enqueue_analysis took {elapsed:.2f}s with Redis down"


def test_enqueue_does_not_reconnect_during_cooldown(monkeypatch):
    """After a failure, subsequent calls skip Redis entirely (cooldown)."""
    monkeypatch.setattr(settings, "redis_url", DEAD_REDIS_URL)
    assert enqueue_analysis(1) is False  # first attempt fails, enters cooldown

    calls = {"n": 0}
    real_from_url = queue_mod.redis.Redis.from_url

    def counting_from_url(*args, **kwargs):
        calls["n"] += 1
        return real_from_url(*args, **kwargs)

    monkeypatch.setattr(queue_mod.redis.Redis, "from_url", counting_from_url)

    start = time.perf_counter()
    assert enqueue_analysis(2) is False
    elapsed = time.perf_counter() - start

    assert calls["n"] == 0, "cooldown should prevent a new connection attempt"
    assert elapsed < 0.5, f"cooldown path took {elapsed:.2f}s"
