# Issue #33 — Scheduled purge sweep (replace lazy purge)

Issue: #33
Area: `area:infrastructure`
Source: M5 §4.3 (review) · [plans/m5-privacy-hardening.md](mvp_plans/m5-privacy-hardening.md) · M7 §5.4 (worker) · [plans/m7-deployment.md](mvp_plans/m7-deployment.md)

## Problem

M5 purges soft-deleted recordings **lazily on access**: [`_purge_expired_recordings()`](../backend/src/voice_toolbox/api/sessions.py) runs inside recording-touching endpoints (report, contour, delete, undelete). At scale this means a soft-deleted recording that is **never accessed again** keeps its audio object and row indefinitely — the undo window is honored, but the purge never fires. The issue asks for a **periodic server task** that sweeps expired recordings, as a natural fit with the M7 worker-queue work.

## Scope

**In scope**

- A periodic purge sweep that removes soft-deleted recordings past the grace period (audio object + row), independent of API access.
- The sweep runs in the **RQ worker process** (the natural home for background work, matching M7 §5.4), scheduled with **APScheduler** `BackgroundScheduler`.
- The purge logic is extracted into a pure, reusable function so the scheduler, the API's lazy purge, and tests all share one implementation.
- The **lazy purge stays as defense-in-depth** (matches the repo's recovery-sweep pattern): accessed data is purged sooner, and dev-without-worker still purges on access.
- A config setting for the sweep interval, `.env.example` entry, and README documentation (including how to run the sweep in dev).

**Out of scope**

- Celery migration (the queue interface stays the seam; Celery beat would replace the scheduler later).
- Any new App Platform component (App Platform has no native cron; the sweep lives in the existing `worker` component).
- Changing the grace period semantics or the soft-delete/undelete API contract.
- Frontend changes.

## Decisions

### D1 — The sweep runs in the RQ worker process

The worker is the natural home for background work and is always running in production (the `worker` component on DO App Platform). No new component is needed. In dev the worker is not started by default, so the *automatic* sweep does not fire there — the lazy purge (D2) covers dev. Running the worker in dev (`python -m voice_toolbox.workers.rq_worker`) enables the sweep locally; this is documented in the READMEs.

### D2 — Keep the lazy purge as defense-in-depth

The scheduled sweep becomes the **primary, guaranteed** mechanism (purges even never-accessed data). The lazy purge stays in the API endpoints as a defense-in-depth optimization: it purges accessed data sooner and keeps dev-without-worker and the existing `test_deletion.py` tests working unchanged. Both paths call the same pure function, so behavior is consistent and idempotent.

### D3 — APScheduler `BackgroundScheduler`, not rq-scheduler

APScheduler is the well-maintained, standard scheduler named in the issue, and it runs in a background thread inside the worker process — no separate process, no new App Platform component. rq-scheduler is a companion to RQ but is less maintained and typically runs as its own process. The "Celery-painless" seam is preserved: the purge function is pure and lives in the workers module, so a future Celery beat swap touches only the scheduler wiring.

### D4 — Sweep interval is configurable, default 5 minutes

The grace period is 15 minutes; a 5-minute sweep guarantees a purge within ~20 minutes of deletion. The interval is a config setting (`VOICE_TOOLBOX_PURGE_SWEEP_INTERVAL_MINUTES`) so it can be tuned without a code change.

## Implementation

### 1. New module — `backend/src/voice_toolbox/workers/purge.py`

- Move the grace-period constant and purge logic out of `sessions.py` into a pure, reusable module:
  - `SOFT_DELETE_GRACE_MINUTES = 15` (moved from `sessions.py`).
  - `purge_expired_recordings(db: Session) -> int` — the pure work function: query `Recording` rows with `deleted_at` older than the cutoff, delete each audio object via `get_storage().delete(audio_ref)`, delete the row (cascades to the feature vector), commit, return the count purged. Takes a caller-provided session so the API can pass its request session and tests can pass a fixture session.
  - `run_purge_sweep() -> int` — opens its own `SessionLocal`, calls `purge_expired_recordings`, closes the session. This is the scheduler's job target (mirrors `recover_stuck_analyses` in `queue.py`).

### 2. Update `backend/src/voice_toolbox/api/sessions.py`

- Remove the local `_purge_expired_recordings` and `SOFT_DELETE_GRACE_MINUTES`; import `purge_expired_recordings` from `voice_toolbox.workers.purge`.
- Replace each `_purge_expired_recordings(db)` call with `purge_expired_recordings(db)` (the lazy purge stays as defense-in-depth, D2).

### 3. Add the dependency and config

- `backend/pyproject.toml`: add `apscheduler>=3.10`.
- `backend/src/voice_toolbox/config.py`: add `purge_sweep_interval_minutes: int = 5`.
- `.env.example`: add a commented `VOICE_TOOLBOX_PURGE_SWEEP_INTERVAL_MINUTES` entry.

### 4. Start the sweep in the worker — `backend/src/voice_toolbox/workers/rq_worker.py`

- In `main()`, build and start an APScheduler `BackgroundScheduler` with an interval job calling `run_purge_sweep` every `settings.purge_sweep_interval_minutes` minutes, then start the RQ worker. The scheduler runs in a background thread alongside `worker.work()`.
- Keep the module importable/testable: expose a `build_scheduler()` helper that returns a configured (not-yet-started) scheduler, so tests can assert the job registration without starting threads.

### 5. Tests — `backend/tests/test_deletion.py` (or a new `test_purge_sweep.py`)

- **Direct:** create a soft-deleted recording past the grace period (reuse `_backdate_deleted_at`), call `purge_expired_recordings(db)`, assert the audio object and row are gone; assert a within-grace recording is **not** purged.
- **Standalone runner:** call `run_purge_sweep()` and assert it purges an expired recording (opens its own session).
- **Scheduler wiring:** assert `build_scheduler()` registers a job targeting `run_purge_sweep` with the configured interval.
- Existing lazy-purge tests (`test_undelete_after_purge_404`, `test_purge_removes_audio_and_row`) continue to pass unchanged (D2).

### 6. Docs

- `backend/README.md` (Analysis worker / background section): document the scheduled purge sweep, the interval setting, and **how to run the sweep in dev** (start the worker: `python -m voice_toolbox.workers.rq_worker`; otherwise the lazy purge covers accessed data).
- `infra/README.md` (worker section): note the sweep runs in the `worker` component and that its logs appear there.

## Definition of done

- [ ] `workers/purge.py` exposes `purge_expired_recordings(db)` and `run_purge_sweep()`; `sessions.py` uses the shared function (lazy purge kept as defense-in-depth).
- [ ] `rq_worker.py` starts an APScheduler `BackgroundScheduler` running `run_purge_sweep` on the configured interval; `build_scheduler()` is testable.
- [ ] `apscheduler` added to `pyproject.toml`; `purge_sweep_interval_minutes` added to `config.py` and `.env.example`.
- [ ] Backend tests cover the direct purge, the standalone runner, and the scheduler wiring; existing `test_deletion.py` tests still pass.
- [ ] `backend/README.md` and `infra/README.md` document the sweep, including how to run it in dev.
- [ ] Backend pytest green.