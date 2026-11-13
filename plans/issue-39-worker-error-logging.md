# Issue #39 — Worker error logging (log exception before marking session failed)

Issue: #39
Area: `area:dev-support`
Source: M3 e2e (review) · [plans/m3-frontend-recording-flow.md](mvp_plans/m3-frontend-recording-flow.md)

## Problem

The analysis worker's `except Exception` block in
[`run_analysis()`](../backend/src/voice_toolbox/workers/analysis.py) swallows
failures silently: it rolls back, marks the session `failed`, and returns —
with **no traceback logged anywhere**. There is currently no logging
infrastructure in the backend at all.

Because `run_analysis` catches the exception internally, neither of the two
execution paths surfaces it:

- **RQ worker** (production): RQ's own job-failure logging never fires because
  the job "succeeds" (returns `None`); the session is marked `failed` inside
  the function.
- **In-process `BackgroundTasks`** (dev/tests, no Redis): Starlette's
  background-task error logging never fires for the same reason.

The result: a failed session is opaque to developers. This ticket adds explicit
error logging before the session is marked failed, documents how developers
read those logs (local + DO App Platform), and adds a minimal user-facing
failure state on the report screen.

## Scope

**In scope**

- Log the exception (full traceback) in `run_analysis` before marking the
  session `failed`.
- A backend test asserting the exception is logged.
- Documentation of how developers access the logs, for both local development
  and the hosted DO App Platform instance.
- A contained user-facing failure state on the report screen when
  `status === "failed"` (suppress the empty measurement/contour cards).

**Out of scope**

- Storing the raw exception on the session row (would leak internal details
  through the API; see Decision D1).
- Making `SessionFlow` poll session status after triggering analysis and show a
  failure state before "done" (a broader UX gap — there is currently no
  polling at all; tracked separately).
- Any log aggregation / retention beyond what App Platform provides by default.

## Decisions

### D1 — Log, don't store the exception on the session

The issue offers "log the exception (or store it on the session)". We log.
Storing a traceback in the DB would require a migration and would expose
internal error details through the API. If a user-facing reason is ever needed,
store a **generic** message, never the traceback.

### D2 — Use the standard `logging` module, no new config

`logger.exception(...)` logs at ERROR level, which the root logger prints to
stderr by default — no logging config is required for the fix to be visible in
both the uvicorn terminal (in-process path) and the RQ worker terminal, and in
App Platform's captured container stderr. No new settings/env vars are added.

### D3 — Contained user feedback on the report screen

When `report.status === "failed"`, the report screen shows a clear
"Analysis failed" card and suppresses the empty Quality / Measurements /
Contour cards. `SessionFlow` polling is explicitly out of scope (see Scope).

## Implementation

### 1. Backend — log the exception in `run_analysis`

File: [`backend/src/voice_toolbox/workers/analysis.py`](../backend/src/voice_toolbox/workers/analysis.py)

- Add `import logging` and a module-level `logger = logging.getLogger(__name__)`.
- In the `except Exception:` block (currently around line 191), call
  `logger.exception("Analysis failed for session %s", session_id)` **before**
  the rollback / mark-failed logic, so the traceback is captured regardless of
  the subsequent DB writes.

### 2. Backend — test that the failure is logged

File: `backend/tests/test_sessions.py` (or a new `test_workers.py`)

- Use pytest's `caplog` fixture to assert that when analysis raises (e.g. a
  storage load failure or an invalid stimulus), the `voice_toolbox.workers.analysis`
  logger records an ERROR record containing the session id, and the session is
  still marked `failed`.

### 3. Docs — local log access

File: [`backend/README.md`](../backend/README.md) (Analysis worker section)

- Note that analysis failures are logged to stderr of whichever process runs
  the analysis: the uvicorn terminal (in-process `BackgroundTasks` path, the
  dev default without Redis) or the separate RQ worker terminal
  (`python -m voice_toolbox.workers.rq_worker`). Include a short example of
  the log line.

### 4. Docs — DO App Platform log access

File: [`infra/README.md`](../infra/README.md) (Troubleshooting / worker section)

- Note that analysis failures appear in the **worker** component's logs,
  accessible via the console (App → worker → **Logs**) or
  `doctl apps logs <app-id> worker --type run`. Extend the existing worker-log
  troubleshooting row.

### 5. Frontend — report-screen failure state

File: [`frontend/src/report/ReportScreen.tsx`](../frontend/src/report/ReportScreen.tsx)

- When `report.status === "failed"`, render a prominent "Analysis failed"
  card (with a retry hint) and return early, suppressing the empty Quality /
  Measurements / Contour cards.

### 6. Frontend — test the failure state

File: `frontend/src/report/ReportScreen.test.tsx`

- Add a case where the report returns `status: "failed"` and assert the failure
  card renders and the measurement cards do not.

## Definition of done

- [ ] `run_analysis` logs the exception (full traceback) before marking the
      session `failed`.
- [ ] Backend test asserts the failure is logged (caplog) and the session is
      marked `failed`.
- [ ] `backend/README.md` documents local log access (uvicorn / RQ worker
      stderr).
- [ ] `infra/README.md` documents DO worker log access (console Logs /
      `doctl apps logs`).
- [ ] Report screen shows a clear failure state when `status === "failed"` and
      suppresses empty cards.
- [ ] Frontend test covers the report failure state.
- [ ] Backend pytest, frontend vitest/tsc/lint all green.