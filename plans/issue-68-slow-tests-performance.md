# Issue: #68 — Speed up slow backend tests

> **Parent spec:** [`plans/mvp_plans/m7-deployment.md`](plans/mvp_plans/m7-deployment.md) — §5.4 analysis queue
> #### Required (the section(s) this ticket touches or extends):
> **Issue:** [#68](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/68)<br>
> **Board:** Size 3, Priority P2 — mirror the board; the board is the source of truth, this line is for spec readers<br>
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*<br>
> **Agents:** read this issue via `gh issue view 68` — never fetch the URL (private repo)

## 1. Summary *(required)*

The backend test suite runs slow (>1 min) because every `POST /analyze` blocks
~4 seconds on a Redis connection attempt in `enqueue_analysis` before falling
back to in-process analysis. Instrumentation proved Parselmouth is *not* the
bottleneck (full pipeline = 0.27s/recording). This ticket fail-fasts the Redis
attempt (mirroring the rate limiter's proven pattern) and codifies
test-duration logging so slow tests surface automatically.

## 2. Scope *(required)*

### 2.1 In scope

- **Fail-fast Redis handling in the analysis queue** ([`backend/src/voice_toolbox/workers/queue.py`](backend/src/voice_toolbox/workers/queue.py)):
  add `socket_connect_timeout` + a failure cooldown to `enqueue_analysis`, so a
  down Redis costs milliseconds instead of ~4s per call. This is the dominant
  fix: the slowest tests (2× `/analyze`) go from ~8.9s to well under 1s.
- **Test-duration logging (issue requirement):** add `--durations` to the
  pytest `addopts` in [`backend/pyproject.toml`](backend/pyproject.toml) so the
  slowest tests are reported on every run by default.
- **Regression test** proving the fail-fast + cooldown behavior of
  `enqueue_analysis` when Redis is unreachable.
- **Commit a trimmed perf-instrumentation script** (evolution of the temporary
  `backend/validate_slow_tests.py`) as a dev tool under
  `backend/scripts/bench_analysis.py`, so the fix and future measurement work
  (e.g., Parselmouth caching) have a reproducible baseline.

### 2.2 Out of scope / deferred

- **Redundant Parselmouth analyses** (8× `to_pitch_ac` + 4× `to_formant_burg`
  per /a/ recording). Real (~0.26s of the 0.27s pipeline) but *not* a test-run
  cost driver; it is a production measurement-latency issue → follow-up ticket.
- **Transaction-based DB isolation** to replace the per-test
  `drop_all`/`create_all`/`seed` (0.14s × 156 tests ≈ 22s). Bigger refactor →
  follow-up ticket.
- **`pytest-xdist` parallelism** — blocked by the shared test DB + per-test
  `drop_all`; revisit with the DB-isolation work.
- **`time.sleep(1.1)`** in `test_ratelimit.py::test_window_resets` (1.1s once
  per suite) — leave as-is; a fake clock is a bigger change than we want here.
- **Rate limiter's first-attempt Redis cost** (~0.5–1s per 60s cooldown
  window) — already bounded by its own cooldown. **Decision: each module keeps
  its own cooldown state** (the queue gets its own in this ticket). Sharing
  `rate_limit_store._redis_down_until` with `queue.py` was rejected: it would
  make the worker layer depend on the HTTP-security middleware, let one
  subsystem's health verdict (a poor proxy — the two fail independently in
  practice) govern another's critical path, and entangle the per-test
  `rate_limit_store.reset()` seam with queue behavior. Savings would be
  < 1s per suite run — not worth the coupling. If dedup is ever wanted,
  extract a shared fail-fast Redis connection *helper* (code reuse, no shared
  mutable state) used by both modules — recorded as a follow-up below.

## 3. Approach *(required)*

**`enqueue_analysis` fail-fast (load-bearing decision).** `queue.py` gets the
same pattern `ratelimit.py` already ships:

- Module-level cached connection `_redis: redis.Redis | None` and a
  `_redis_down_until: float` cooldown timestamp (constants
  `_REDIS_CONNECT_TIMEOUT_SECONDS = 0.5`, `_REDIS_DOWN_COOLDOWN_SECONDS = 60`,
  mirroring [`ratelimit.py`](backend/src/voice_toolbox/security/ratelimit.py:64)).
- `_get_connection()` returns `None` while in the cooldown → `enqueue_analysis`
  returns `False` immediately (in-process `BackgroundTasks` fallback, unchanged
  contract).
- On `RedisError`: drop the cached connection, set `_redis_down_until`, return
  `False`.

*Rejected:* sharing the rate limiter's store/connection — the store exposes
INCR/EXPIRE semantics, not queueing, and coupling the queue (a worker concern)
to the middleware store is the wrong layering. The proven pattern is copied,
not shared.

**Contract unchanged.** Redis up → `enqueue_analysis` returns `True` and the
job queues as today; Redis down → returns `False` fast and the existing
in-process fallback runs [`run_analysis`](backend/src/voice_toolbox/workers/analysis.py:106).

**Duration logging.** [`backend/pyproject.toml`](backend/pyproject.toml) →
`[tool.pytest.ini_options]` → `addopts = "-q --durations=15"` (was `"-q"`).
Satisfies the issue's requirement: slowest 15 tests are printed on every run.

**Bench script.** Trim `backend/validate_slow_tests.py` → keep the Sound
timing proxy, the API-flow timing section, and the enqueue timing; move to
`backend/scripts/bench_analysis.py`; delete the temporary root file. It is a
dev tool only — not collected by pytest.

## 4. Changes by area

### 4.1 Backend

- [`backend/src/voice_toolbox/workers/queue.py`](backend/src/voice_toolbox/workers/queue.py) —
  connect timeout + cooldown on `_get_connection`/`enqueue_analysis`.
- [`backend/pyproject.toml`](backend/pyproject.toml) — `--durations=15` in `addopts`.
- [`backend/tests/test_queue.py`](backend/tests/test_queue.py) *(new)* — fast-fail
  and cooldown regression tests.
- [`backend/scripts/bench_analysis.py`](backend/scripts/bench_analysis.py) *(new)* —
  trimmed dev tool; delete `backend/validate_slow_tests.py`.
- [`backend/README.md`](backend/README.md) — note the bench script and the
  fast-fail behavior (README requires updating on architectural changes).

### 4.2 Frontend

None.

### 4.3 Data / migration

None.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| None | — | — | No behavior or API change; the fallback contract is unchanged |

## 6. Test plan *(required)*

| Area | Approach |
|---|---|
| Queue fast-fail | New `tests/test_queue.py`: with Redis unreachable (monkeypatched `settings.redis_url` to a dead port), `enqueue_analysis` returns `False` and completes in < 1s (wall-clock assertion). |
| Cooldown | Second test: after the first failure, a second call does not re-attempt a connection (assert connection-creation count via monkeypatched `_get_connection`). |
| Regression | Full existing backend suite (`python -m pytest -q`) — 156 tests green; verify by timings that the formerly-slow tests (`test_contour`, `test_dashboard`, `test_ratelimit`, `test_deletion`, `test_purge_sweep`) dropped to < 1s each. |
| Duration logging | Run the suite; confirm the durations table prints on every run. |
| Bench script | `python scripts/bench_analysis.py` reproduces the pipeline/enqueue split from the diagnosis. |

## 7. Definition of done *(required)*

- [ ] `enqueue_analysis` fails fast (< 1s) when Redis is unreachable; contract unchanged
- [ ] Regression tests for fast-fail + cooldown in `tests/test_queue.py`
- [ ] `--durations=15` in pytest `addopts`; durations table prints on every run
- [ ] Full backend suite green; formerly-slow tests each < 1s (timings captured in the PR description)
- [ ] `bench_analysis.py` committed under `backend/scripts/`; `validate_slow_tests.py` deleted
- [ ] `backend/README.md` updated (bench script + fast-fail note)
- [ ] Spec + code shipped in one PR ending with `Closes #68`; issue Spec reference updated

## 8. Open questions / deferred

- Follow-up: cache Parselmouth `Pitch`/`Formant` objects per recording (8×
  `to_pitch_ac`, 4× `to_formant_burg` → 1× each) — production measurement
  latency win, independent of test runtime.
- Follow-up: transaction-based test DB isolation + `pytest-xdist`.
- Follow-up: extract a shared fail-fast Redis connection helper (code reuse,
  no shared mutable state) for `queue.py` and `ratelimit.py` if the pattern
  appears a third time.