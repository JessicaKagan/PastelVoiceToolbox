# Pastel Voice Toolbox — Future Backlog (Post-M6 Triage)

**Purpose:** Track features and decisions deferred during M1–M3 spec work. Items here are **not committed** to any milestone — they're candidates for future triage. When a milestone is specced, review this list for items that should be pulled in.

**How to use:** each item notes where it was originally raised (source) and any suggested milestone/trigger. Triage = decide whether an item moves into a milestone ticket, stays deferred, or is dropped.

---

## Product features

| Item | Notes | Source |
|---|---|---|
| **Real-time feedback** | Live pitch/resonance meter during practice. Major goal for later versions. Requires low-latency audio streaming, continuous feature extraction, careful UX. Treat as a separate feature from offline analysis. | spec §12 |
| **Mobile clients** | Thin clients of the same API; Parselmouth cannot run natively on iOS/Android. | spec §12 |
| **Additional goal types** | Singers (formant tuning, singer's formant ~3 kHz, vibrato), public speaking (projection, stability), accent modification, vocal health. Each is a GoalType plugin. | spec §12 |
| **Full reading passage** | For measuring vocal endurance over longer connected speech. Goal-type extension. | spec §5.2, §12 |
| **Coach/clinical view** | Shareable reports for coaches. | spec §12 |
| **Guided exercise content / coaching curriculum** | Measurement and tracking only in v1; curriculum is a later product direction. | spec §2.2 |
| **Volume/pitch-variation goal components** | Stereotypically masculine = volume emphasis; feminine = pitch variation. Feature Catalog already supports the inputs (intensity mean/SD, F0 SD). | spec §6.1 |
| **Zone goal type (androgyny) exposed in wizard** | The `zone` shape is implemented; no v1 goal type uses it. Harris's androgyny goal will likely use `all_required` composition. | M2 §2.2, §7.3 |
| **Guest mode without account** | Spec §3.2: guest can try without an account; account required to save baseline/progress. Deferred: build account framework first. | spec §3.2, M2 §2.2 |
| **Direct goal editing / goal management screen** | Wizard is the M3 creation path; direct component editing (weights/configs) is a frontend-only addition alongside the dashboard. | M3 §8 |
| **Goal-alignment self-rating anchors** | Likert anchors tied to "how close am I to my target" — for users later in the process with a clearer sense of their target. | M3 §12 |
| **Stimulus examples for newer users** | Post-MVP: show what each stimulus sounds like (e.g., an /a/ audio example, how the IPA vowel is used in a word) before recording. Most helpful for users unfamiliar with phonetic terms. | M3 §9 (review) |
| **Raw-audio opt-in preference (options screen)** | M5 makes raw-audio opt-in a per-session choice. Future: a user-level default (on/off) in an options screen that pre-fills the session toggle, so users don't re-choose every session. | M5 §5.2 (review) |
| **Opt-in to retain audio on failed sessions** | M5 deletes non-opted-in raw audio at any terminal state (analyzed or failed), honoring the opt-out. Future: allow users to explicitly opt into retaining audio when analysis fails, to help debugging/support. | M5 §4.2 (review) |
| **Noise detection and reduction** | Post-MVP: Warn the user if their recordings are noisy enough to interfere with voiced frame or formant confidence checks et al. Future: Investigate automated noise reduction using Parselmouth | M5 (added by developer)

---

## Measurement / analysis

| Item | Notes | Source |
|---|---|---|
| **F0 reference ranges (published)** | Wizard uses a 180–220 Hz placeholder; needs published references for clinically valid suggestions. Revisit in a later milestone. | spec §14, M3 §12 |
| **Self-rating scale design (validated instrument)** | v1 uses a simple Likert 1–7; a validated instrument is a later decision. | spec §14, M2 §3 |
| **Formant ceiling per user group** | `maximum_formant` default 5500 Hz; transmasculine users may need ~5000 Hz for reliable F3. Override mechanism exists. | M1 §10 |
| **Pitch floor per user group** | 75 Hz default may miss very low voices; consider 50 Hz for transmasculine users. Override mechanism exists. | M1 §10 |
| **/i/ required or optional** | M1 implements it; the session-flow question (required vs. optional) is unresolved. | M1 §10, spec §14 |
| **Multi-feature resonance model** | M4 adds a single-feature direction config to `resonance_trend` (tracks f2_a, brighter = F2 up). Future extension: a proper brightness model scoring a weighted F1/F2/F3 shift (new goal type or enhanced config), plus making the tracked feature + direction configurable per component (useful for singers' formant tuning). Fits the pluggable GoalType registry. | M2 §12, M4 §4.3 |
| **Gaussian decay option** | Directional scoring uses linear decay; Gaussian noted as a future option if users want smoother falloff. | M2 §12 |

---

## Auth / security

| Item | Notes | Source |
|---|---|---|
| **httpOnly cookie auth** | JWT in localStorage for v1; httpOnly cookie is the hardening path (XSS-resistant, needs CSRF handling). | M3 §3, §12 |
| **Stricter password requirements** | v1 requires min 8 chars (client + backend). Consider stricter rules (e.g., non-repetition, longer minimum) in M5. | M3 §7 (review) |
| **Refresh tokens** | v1 has short-lived access tokens with no refresh (client re-logs-in). Refresh tokens are a token-lifecycle concern in our code. | M2 §6 |
| **401 session-expiry UX** | Tokens expire 15 min after issuance with NO refresh on activity (static JWT in localStorage). Minimal fix: API client detects 401 → clears token → redirects to /login with "session expired" message. M4 candidate (dashboard sessions exceed 15 min); refresh tokens are the M5 proper fix. | M3 e2e (review) |
| **OAuth2 login** | "Log in with Google" etc. Would use `authlib`, not PyJWT. | M2 §12 |
| **Per-user storage quotas** | Max sessions / max total bytes. Deferred hardening. | M2 §12 |
| **Rate limiting on upload/analyze** | Prevent authenticated abuse. Deferred hardening. | M2 §12 |
| **Worker protection (CPU-saturation DoS)** | A flood of analyze calls saturates the CPU-bound worker. The more realistic DoS vector than upload volume. | M2 §12 |
| **Undo-friendly deletion (grace period)** | 10–15 min undo window for raw-audio deletion. Designed-in, not built. | spec §8.2 |
| **Versioned consent table** | v1 uses a `consent_accepted_at` timestamp; a versioned consent table is the upgrade when the consent text changes. | M3 §12 |

---

## Infrastructure

| Item | Notes | Source |
|---|---|---|
| **Object storage (S3 backend)** | **M7 (resolved):** `S3StorageBackend` (boto3) behind the `StorageBackend` interface; production = DO Spaces, test fixture = SeaweedFS S3 (MinIO/LocalStack archived upstream, 2026-10-21). | M2 §3, §9.2 |
| **Celery/RQ worker queue** | BackgroundTasks in v1; the queue interface is the seam for a real queue. | spec §11.2 |
| **WebSockets status push** | Polling in v1; WebSocket endpoint for instant status pushes is a contained change behind the status-check seam. | spec §7.2 |
| **Presigned-URL direct-to-storage uploads** | Scale path for large uploads; not built in v1. | spec §11.3 |
| **Full Docker Compose stack** | Was M7: API + Postgres + frontend + object storage. M7 resolved to a managed DO App Platform deployment instead (compose stays as the dev/portable blueprint). | spec §13 |
| **Scheduled purge sweep (replace lazy purge)** | M5 purges soft-deleted recordings lazily on access (report/contour/undelete). At scale, a periodic server task (e.g., Celery beat / APScheduler) should sweep expired recordings so purges happen even for never-accessed data. Natural fit with the M6 worker-queue work. | M5 §4.3 (review) |
| **CI downgrade test for migrations** | M7 specs Alembic with migration hygiene rules. Future: a CI job that runs `alembic upgrade head` then `downgrade base` on a scratch DB to catch irreversible migrations before they ship. | M7 (deferred from core) |
| **Backup restore drill** | M7 specs DO Managed Postgres daily backups + PITR. Future: a documented restore exercise — restore a backup to a scratch DB, run the test suite against it, confirm data integrity. A backup never restored is a hope, not a plan. | M7 (deferred from core) |
| **Pre-deploy snapshot step** | M7 release checklist notes a pre-deploy snapshot. Future: automate an on-demand DO snapshot before any deploy that includes a migration, so restore doesn't depend on the daily schedule. | M7 (deferred from core) |
| **Migration-failure runbook** | M7 specs Alembic + backups. Future: a written runbook — stop deploy, assess schema-only vs data-corrupting, `alembic downgrade -1` or PITR restore, verify, re-deploy previous release tag. | M7 (deferred from core) |

---

## Developer / debugging support

| Item | Notes | Source |
|---|---|---|
| **Worker error logging** | The analysis worker's `except Exception` swallows failures silently (session → `failed` with no traceback), which made the M3 e2e bug hard to diagnose. Log the exception (or store it on the session) before marking failed. | M3 e2e (review) |
| **E2E test infrastructure** | `e2e/e2e_check.py` is the baseline smoke test (full API flow through the Vite proxy). Build it out into a proper E2E suite (e.g., Playwright for the browser flow incl. mic) in a later milestone. | M3 e2e (review) |
| **Test hooks (data attributes) for existing components** | The M4 dashboard/report screens now expose `data-testid` + `data-*` attributes so tests assert on the data contract, not copy. The M3 screens (auth, onboarding, session flow) still assert on display text. Retrofit data attributes where possible and update those tests. | M4 §6 (review) |
| **Dev-side stale-audio cleanup tool** | Local dev accumulates orphaned FLACs in `backend/data/audio` (uploads whose DB rows were deleted, failed sessions, manual DB edits). Add a developer-facing script (e.g., `python -m voice_toolbox.storage.cleanup --dry-run`) that lists/removes audio files with no matching `Recording.audio_ref`. Document in backend README. | M7 (added by owner) |

---

## Frontend

| Item | Notes | Source |
|---|---|---|
| **Charts (Recharts)** | M4 report + dashboard: F0 gauge, resonance trends, dual-track overlay. Declarative, React-native. | M3 §5.5 |
| **Zustand** | Upgrade if the M4 dashboard outgrows React context. | M3 §5.5 |
| **TanStack Query** | Adopted in M3 for server state; listed here only as a reminder that it's now a committed dependency. | M3 §5.5 |
| **AudioWorklet recorder** | M3 capture uses ScriptProcessorNode (deprecated but universally supported). AudioWorklet is the modern upgrade — lower latency, no main-thread processing. Post-M6; also relevant if real-time feedback (product backlog) lands. | M3 §9 (review) |
| **Stimulus → UI kind registry** | DECIDED: map backend stimulus `kind` → prompt component via a registry (`{ vowel: VowelPrompt, sentence: SentencePrompt }`), mirroring the backend GoalType registry. M3 SessionFlow hardcodes the vowel prompt inline; extract `StimulusPrompt` + registry and make the trial loop generic before the sentence stimulus becomes active. | M3 §9 (review) |
| **Recording level animation** | No visual feedback while recording. Expose an RMS level callback from `capture.ts`'s onaudioprocess and render a pulsing/level animation in SessionFlow. Supportive-UX win (reassures the user the mic hears them). Post-MVP polish. | M3 e2e (review) |
| **Server-error handling / retry UX** | M5's boot-refresh treats any non-401 refresh failure as "no session" for simplicity. Proper handling of server/network errors (500, unreachable) — retry states, error banners, and an API-level error contract — needs its own spec before building. | M5 §5.1 (review) |
| **Centralized text / i18n** | M6 wires marketing copy in-place. Future: migrate all user-facing strings to a central text module (i18n-ready) so copy lives in one place and translations can be added. Post-MVP. | M6 §10 (review) |

---

## Triage notes

- **M4 candidates:** charts (Recharts), direct goal editing, directional resonance targets (if the dashboard needs them), 401 session-expiry UX.
- **M5 candidates:** httpOnly cookie auth, refresh tokens, per-user quotas, rate limiting, worker protection, undo-friendly deletion, versioned consent table, raw-audio opt-in UX.
- **M7 (resolved 2026-10-20):** DO App Platform deployment — S3 storage backend (Spaces), Alembic migrations, CI (tests on push, deploy on `v*` tags), nginx web container, RQ worker + DO Valkey (required; Redis-compatible — DO no longer offers Redis) with startup recovery sweep as defense-in-depth. See [`plans/m7-deployment.md`](plans/m7-deployment.md). Deferred to post-M7: Celery migration, scheduled purge sweep, presigned URLs, KMS, CI downgrade test, backup restore drill, pre-deploy snapshot automation, migration-failure runbook, dev-side stale-audio cleanup tool.
- **Post-M7 / product direction:** real-time feedback, mobile clients, additional goal types, coach/clinical view, guided exercises, guest mode, recording level animation.
- **Developer/debugging support (ongoing):** worker error logging, E2E test infrastructure, test hooks retrofit.
- **Research-gated:** F0 reference ranges, validated self-rating instrument, formant ceiling / pitch floor per user group, /i/ decision.