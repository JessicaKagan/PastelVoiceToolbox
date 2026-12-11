# Issue #79 — Improve the handling of orphaned and incomplete recording sessions

Issue: #79
Area: `area:product` + `area:frontend`
Source: M3 §9 (session flow) · M5 §4.3 (soft-delete/purge) · M7 §5.4 (worker sweep) · [issue body #79](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/79)

## Problem

A session is created eagerly at `POST /sessions` with `status="pending"`, *before* any audio
exists ([`create_session()`](../backend/src/voice_toolbox/api/sessions.py)). If a user reloads the
page or loses connection mid-flow, the session stays `pending` forever. It shows up in the
dashboard's "Recent sessions" ([`get_dashboard()`](../backend/src/voice_toolbox/api/dashboard.py))
and is clickable straight into a meaningless or incomplete report. Two consequences:

- **UX:** a `pending` session looks like a reportable session with (at best) a partial trial set, or
  (at worst) nothing — never a valid comparison.
- **Storage:** `_delete_audio_if_not_opted_in()` only runs at a terminal state
  ([`analysis.py`](../backend/src/voice_toolbox/workers/analysis.py)), so a `pending` session's
  stored FLACs are never cleaned; the purge sweep only handles soft-deleted recordings
  ([`purge.py`](../backend/src/voice_toolbox/workers/purge.py)).

Additionally, `upload_recording` has **no status guard** — a client can upload to an already
`analyzed`/`failed` session (the issue's "submit after we wrote it off" edge case).

**Chosen direction (approved):** resume-as-restart as the primary UX, plus a complementary
automated cleanup layer and an upload guard as defense-in-depth.

## Scope

**In scope**

- **Resume-as-restart**: a `pending` session can be resumed under the same session number by
  discarding its prior trials and re-recording all three. Resuming re-runs the config step to
  re-pick a stimulus (the session model does not store the chosen stimulus). Discarding prior
  trials honors the issue's core assumption that audio recorded in a later sitting won't match the
  voice condition of earlier trials.
- **Cancel**: a `pending` session can be canceled, which **hard-deletes** the session row + its
  stored audio so it vanishes from "Recent sessions" immediately.
- **Upload guard**: reject uploads to a session that is no longer `pending` (`409`).
- **Automated cleanup**: a scheduled sweep that hard-deletes `pending` sessions older than a
  configurable TTL (row + audio), as defense-in-depth for permanently abandoned sessions.
- **Frontend UX**: "Continue last session" entry point, Continue/Cancel actions on pending rows,
  and resume wiring in the session flow.
- **Tests** across backend + frontend, and the `.env.example` + config for the TTL.

**Out of scope**

- Refactoring the create-then-populate session flow (the issue explicitly scopes this out; the
  owner confirmed populating a session over time is acceptable).
- Storing the chosen stimulus on the `Session` model (deferred — only needed for resume-as-continue,
  which we are not doing).
- Any new status value — cancel and the sweep hard-delete, so the status enum stays
  `pending|analyzing|analyzed|failed` unchanged.
- Changing the soft-delete/purge grace-period semantics.

## Decisions

### D1 — Resume-as-restart, not resume-as-continue

Resuming discards prior trials and re-records all three under the same session number. This honors
the voice-condition assumption in the issue and avoids a schema change (no `stimulus_id` on
`Session`), because on resume the user re-picks the stimulus in the config step. Resume-as-continue
was rejected: it would mix old + new voice samples in one comparison and require storing the chosen
stimulus to continue the same one.

### D2 — Cancel and the stale sweep hard-delete (no `canceled` status)

Both user-initiated Cancel and the automated stale-pending sweep **hard-delete** the `pending`
session (row + audio). A `pending` session is never referenced as a goal baseline (baselines are
only assigned to analyzed sessions), so hard-deleting violates no FK constraints. This keeps the
status enum unchanged and means a deleted session simply 404s on the report screen — no new
terminal-state rendering needed.

### D3 — Cleanup is defense-in-depth with a long TTL (24h default)

Resume-as-restart is the primary recovery path, so the automated sweep targets only *long-abandoned*
`pending` sessions. Default TTL is 24 hours (not the 1 hour suggested in the issue's approach 1),
giving a generous resume window. The TTL is a config setting
(`VOICE_TOOLBOX_PENDING_SESSION_TTL_HOURS`). The sweep runs in the RQ worker (the same APScheduler
`BackgroundScheduler` as the existing purge sweep, issue #33) with a lazy hook in `GET /dashboard`
as defense-in-depth, mirroring the repo's purge pattern.

### D4 — Upload guard rejects non-`pending` sessions

`upload_recording` returns `409` when the session status is not `pending`. This closes the "submit
data after we've written it off" hole (e.g. resuming a session the sweep already deleted) and keeps
uploads strictly in the pre-analysis phase.

## Implementation

### Backend

1. **Config** — [`config.py`](../backend/src/voice_toolbox/config.py): add
   `pending_session_ttl_hours: int = 24`; add a commented `VOICE_TOOLBOX_PENDING_SESSION_TTL_HOURS`
   entry to `.env.example`.
2. **Upload guard** — [`api/sessions.py`](../backend/src/voice_toolbox/api/sessions.py)
   `upload_recording`: after ownership check, return `409` unless `session.status == "pending"`.
3. **Reset** — `POST /sessions/{id}/reset` (ownership-checked): delete each recording's stored audio
   via `get_storage().delete`, delete the recording rows (cascades feature vectors), clear
   `self_rating`, keep `user_session_number` / `created_at`, leave status `pending`. Return the
   refreshed session. Only allowed when the session is `pending` (a `pending`-only guard; otherwise
   `409`).
4. **Cancel** — `POST /sessions/{id}/cancel` (ownership-checked): delete each recording's stored
   audio, then hard-delete the session row. Return `204`. Only allowed when `pending` (otherwise
   `409`).
5. **Stale-pending sweep** — [`workers/purge.py`](../backend/src/voice_toolbox/workers/purge.py):
   add `delete_stale_pending_sessions(db) -> int` — query `Session` rows with
   `status == "pending"` and `created_at` older than `now - pending_session_ttl_hours`, delete each
   recording's audio, delete the rows, commit, return the count. Wire it into `run_purge_sweep()`
   (so one scheduler job runs both the soft-delete purge and the stale-pending cleanup). Add a lazy
   `delete_stale_pending_sessions(db)` call in [`api/dashboard.py`](../backend/src/voice_toolbox/api/dashboard.py)
   `get_dashboard` as defense-in-depth.

### Frontend

6. **API client** — [`api/sessions.ts`](../frontend/src/api/sessions.ts): add `resetSession(id)`
   (`POST /sessions/{id}/reset`) and `cancelSession(id)` (`POST /sessions/{id}/cancel`).
7. **Dashboard** — [`dashboard/DashboardScreen.tsx`](../frontend/src/dashboard/DashboardScreen.tsx):
   - Derive the latest `pending` session from `dashboard.sessions`; when one exists, change the
     "Start a session" button to "Continue last session" linking to `/session?resume=<id>`.
   - In "Recent sessions", render a `pending` row with compact **Continue** (`/session?resume=<id>`)
     and **Cancel** (mutation → `cancelSession`, then invalidate the dashboard query) buttons — no
     report link. Analyzed/failed rows keep the report link as today.
8. **Session flow** — [`session/SessionFlow.tsx`](../frontend/src/session/SessionFlow.tsx): read the
   `resume` query param; in `handleStartSession`, when resuming call `resetSession(id)` instead of
   `createSession` and use the existing `sessionId`. Config still re-picks the stimulus.

### Tests

9. **Backend** — [`tests/test_sessions.py`](../backend/tests/test_sessions.py): upload guard
   (409 on a non-pending session), reset (discards audio + rows, keeps session number, 409 when not
   pending), cancel (204, deletes audio + row, 409 when not pending, ownership). Extend
   [`tests/test_purge_sweep.py`](../backend/tests/test_purge_sweep.py): stale `pending` sessions past
   the TTL are hard-deleted with their audio; fresh ones are kept; `run_purge_sweep` runs both
   operations; `build_scheduler` still registers the `purge_sweep` job.
10. **Frontend** — [`dashboard/DashboardScreen.test.tsx`](../frontend/src/dashboard/DashboardScreen.test.tsx):
    Continue button label/link when a pending session exists, pending row renders Continue/Cancel and
    no report link, cancel mutation invalidates the query.
    [`session/SessionFlow.test.tsx`](../frontend/src/session/SessionFlow.test.tsx): resume param
    calls `resetSession` instead of `createSession`.

### Docs

11. This spec; update the issue #79 "Spec reference" line and move the board Status to **In progress**
    (→ **In review** on PR). `backend/README.md` notes the stale-pending sweep if not already covered
    by the issue #33 sweep documentation.

## Definition of done

- [ ] `config.py` + `.env.example` expose `pending_session_ttl_hours` (default 24).
- [ ] `upload_recording` rejects non-`pending` sessions with `409`.
- [ ] `POST /sessions/{id}/reset` discards trials + audio, keeps session number, `pending`-only.
- [ ] `POST /sessions/{id}/cancel` hard-deletes the `pending` session + audio, `204`, `pending`-only.
- [ ] `delete_stale_pending_sessions` hard-deletes stale `pending` sessions + audio; wired into
      `run_purge_sweep` and a lazy `GET /dashboard` hook.
- [ ] Frontend dashboard + session flow implement the resume/cancel UX; tests cover it.
- [ ] Backend `pytest -q` green; frontend vitest green (PowerShell), `tsc -b` + lint clean.
- [ ] Issue #79 Spec reference updated to this file; board Status updated.