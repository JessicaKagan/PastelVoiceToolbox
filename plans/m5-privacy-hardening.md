# M5 Ticket — Privacy & Hardening (Raw-Audio Opt-In, Encryption, Deletion, Consent, Auth)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §8.2 (Deletion), §9 (Privacy & Security), §13 (Milestones)
**Depends on:** M1–M4 complete
**Milestone:** M5 of 6

---

## 1. Summary

The privacy & hardening milestone. Raw audio becomes **opt-in** (deleted after analysis by default, encrypted when kept), deletion becomes **undo-friendly**, consent becomes **versioned**, and auth moves to **httpOnly-cookie refresh tokens** with the access token in memory. Ops hardening (quotas, rate limiting, worker protection) is deferred to post-MVP.

---

## 2. Scope

### 2.1 In scope

- **Raw-audio opt-in** — per-session choice; not opted in → FLAC deleted after analysis (features kept)
- **Encryption at rest** — AES-256-GCM in the storage layer for raw audio
- **Migration** — delete all existing stored raw audio (features stay)
- **Deletion paths** — soft-delete recordings (10–15 min undo, then purge); `DELETE /users/me` (immediate, confirm dialog)
- **Consent versioning** — `user_consents` table; version in code; re-consent on bump
- **Auth hardening** — access token in memory, refresh token in httpOnly cookie (rotating); client refreshes on 401
- **Stricter passwords** — min 12 chars (client + backend)

### 2.2 Out of scope (deferred)

- Per-user storage quotas, rate limiting, worker protection (ops hardening — post-MVP)
- KMS-backed key management (noted for production; env var for dev)
- Guest mode, real-time feedback, additional goal types

---

## 3. Deviations from the master spec (decided 2026-10-12)

| Spec reference | Spec says | M5 does | Rationale |
|---|---|---|---|
| §9 "stored encrypted" | Encrypted raw audio | **AES-256-GCM in the storage layer**, key from env var (dev) / KMS (prod) | One place for encryption; the storage interface stays stable for the M6 MinIO swap |
| §8.2 "undo-friendly deletion" | Grace period for deletion | **Soft-delete recordings** (10–15 min undo, then purge) + immediate account deletion | Matches "never use a warning when an undo is possible" |
| §9 "explicit opt-in at session time" | Raw-audio opt-in | **Per-session opt-in**; not opted in → FLAC deleted after analysis | Features are the product; raw audio is a convenience |
| §9 "self-hosted auth" | Short-lived JWTs | **Access in memory + rotating refresh token in httpOnly cookie** | XSS-resistant (no localStorage) and CSRF-resistant (refresh endpoint is the only cookie-authenticated route) |
| §9 consent | Plain-language explanation | **Versioned consent** (`user_consents` table, version in code) | Tracks which text version was accepted; re-consent on bump |

---

## 4. Backend additions

### 4.1 Storage encryption

- `LocalStorageBackend.save()` encrypts (AES-256-GCM, random nonce per object, nonce stored with ciphertext); `load()` decrypts.
- Config: `encryption_key` (32-byte, env var `VOICE_TOOLBOX_ENCRYPTION_KEY`). KMS noted for production.
- The worker and contour endpoint read via `storage.load()` — decryption is automatic.

### 4.2 Raw-audio opt-in

- `CreateSessionRequest` gains `raw_audio_opt_in: bool = False`.
- The worker deletes the stored FLAC after analysis when the session is **not** opted in (features remain).
- **Migration:** delete all existing stored raw audio (the `data/audio/` objects); feature vectors and rows stay. Run once at M5 deploy.

### 4.3 Deletion paths

- `Recording` gains `deleted_at: datetime | None`.
- `DELETE /recordings/{id}` → soft delete (set `deleted_at`), returns 204.
- `POST /recordings/{id}/undelete` → clears `deleted_at` (within the grace period).
- **Purge:** recordings with `deleted_at` older than 15 min are purged (audio object + row) — a background sweep (or lazily on access).
- `DELETE /users/me` → removes all data including audio (immediate; the frontend confirms first).

### 4.4 Consent versioning

- `user_consents` table: `user_id`, `consent_version`, `accepted_at`.
- Consent text version lives in code (`CONSENT_VERSION = 1`).
- `POST /users/me/consent` records the current version; `GET /users/me` returns the user's latest accepted version.
- Re-consent is prompted when the user's version < current version.

### 4.5 Auth (Pattern B)

- **Login/register** return the access token in the response body (held in memory by the client) and set the refresh token as an **httpOnly, SameSite=Lax, Secure** cookie.
- `POST /auth/refresh` — validates the refresh cookie, issues a new access token + **rotates** the refresh token (new cookie, old invalidated). Refresh tokens stored hashed in a `refresh_tokens` table.
- `POST /auth/logout` — clears the refresh cookie + invalidates the token.
- **CSRF:** SameSite=Lax + the refresh endpoint checks the Origin header (same-origin only).
- Access token expiry stays 15 min; refresh token ~30 days.

### 4.6 Passwords

- `RegisterRequest.password` min length 8 → **12** (backend). Update the register test.

---

## 5. Frontend

### 5.1 Auth refactor

- `AuthContext` holds the access token **in memory** (state only — no localStorage).
- The API client attaches the Bearer header from memory; on a 401, it calls `/auth/refresh` **once** (concurrent 401s queue behind a single refresh), retries the original request, and on refresh failure redirects to `/login`.
- `token.ts` (localStorage) is removed; the M4 401 UX becomes the refresh-then-retry path.
- Login/register screens unchanged in shape; the token now comes from the response body.

### 5.2 Raw-audio opt-in

- The session flow gains a consent step before recording: "Keep a copy of my recordings" toggle (default off), with the plain-language explanation.
- The session is created with `raw_audio_opt_in` from the toggle.

### 5.3 Report screen — unavailable contour

- When the session was not opted in (or the audio was purged), the contour endpoint returns 404; the report screen shows "Contour unavailable — raw audio was not retained" instead of the chart.

### 5.4 Deletion UX

- The report screen gains a per-recording **Delete** action → soft delete → "Deleted — Undo" affordance (no warning dialog).
- A minimal **settings screen** (`/settings`) with account deletion (confirm dialog) and the raw-audio opt-in explanation.

### 5.5 Consent re-prompt

- Onboarding checks the user's consent version vs. the current version; re-consent is shown when they differ.

### 5.6 Passwords

- Register screen validation: min 12 chars (matches backend).

---

## 6. Test plan

| Area | Approach |
|---|---|
| Encryption | save → stored bytes are not plaintext; load → original bytes; wrong key fails |
| Opt-in | not opted in → FLAC deleted after analysis, features remain; opted in → FLAC kept |
| Migration | existing audio objects removed, feature rows stay |
| Soft delete | delete → hidden; undelete within window restores; purge after window removes |
| Account deletion | removes all data including audio |
| Consent versioning | accept records version; re-consent prompted on bump |
| Auth | login sets refresh cookie + returns access; refresh rotates; 401 → refresh → retry; refresh failure → login |
| Passwords | min 12 enforced client + backend |

---

## 7. Definition of done

- [ ] Storage encryption implemented + tested
- [ ] Raw-audio opt-in flow (session + worker) + migration deletes existing audio
- [ ] Soft-delete + undo + purge + account deletion
- [ ] Versioned consent + re-consent prompt
- [ ] Auth: access in memory, rotating refresh cookie, refresh-on-401
- [ ] Password min 12 (client + backend)
- [ ] Backend suite passes; frontend Vitest passes
- [ ] E2E smoke check passes (updated for the new auth + opt-in)

---

## 8. Decisions (resolved 2026-10-12)

- **Scope:** privacy core + auth hardening + stricter passwords in M5; ops hardening (quotas, rate limiting, worker protection) deferred to post-MVP.
- **Migration:** delete existing raw audio (privacy-conservative); features stay.
- **Encryption:** AES-256-GCM in the storage layer; key from env var (dev) / KMS (prod).
- **Deletion:** soft-delete recordings (10–15 min undo, then purge) + immediate account deletion (confirm dialog).
- **Consent versioning:** `user_consents` table + version in code; re-consent on version bump.
- **Auth:** Pattern B — access token in memory, rotating refresh token in httpOnly cookie; client refreshes on 401.
- **Passwords:** min 12 chars only (non-repetition refers to password-manager usage, out of scope).