# Issue: #27 — Rate limiting on upload/analyze

> **Parent spec:** [`plans/voice-toolbox-spec.md`](voice-toolbox-spec.md) — §9 (Privacy & Security) · M2 §12 (deferred hardening) · [`plans/mvp_plans/m2-backend-api.md`](mvp_plans/m2-backend-api.md)
> **Issue:** [#27](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/27)<br>
> **Board:** Size (S), Priority (P — mirror the board; the board is the source of truth, this line is for spec readers)<br>
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*<br>
> **Agents:** read this issue via `gh issue view 27` — never fetch the URL (private repo)

## 1. Summary

Add two-layer per-user rate limiting to the authenticated API: specific fixed-window buckets on the expensive/abuse-prone routes (upload, analyze, session creation) plus a general per-user catch-all as a backstop for aggregate abuse. Enforced by a FastAPI middleware that returns `429` with `Retry-After` / `X-RateLimit-*` headers; backed by Redis (Valkey in prod) with an in-memory fallback for dev/tests. No frontend changes — the API client already surfaces `detail`.

## 2. Scope

### 2.1 In scope

- Fixed-window counter store: Redis `INCR` + `EXPIRE` (EXPIRE only when INCR returns 1), keyed `rate:{bucket}:{user_id}`; in-memory dict fallback when Redis is unreachable (mirrors `enqueue_analysis`).
- FastAPI middleware enforcing, per authenticated request: the **general bucket first, then the path-specific bucket** (when one matches).
- Buckets (from the issue body):

  | Bucket | Route | Limit | Window |
  |---|---|---|---|
  | `upload` | `POST /sessions/{id}/recordings` | 10 | 10 min |
  | `analyze` | `POST /sessions/{id}/analyze` | 10 | 1 hour |
  | `session` | `POST /sessions` | 10 | 1 hour |
  | `requests` (general) | all authenticated endpoints | 600 | 1 hour |

- `429` body `{"detail": "Rate limit exceeded. Try again in N seconds."}`; headers `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- Config surface `VOICE_TOOLBOX_RATE_LIMIT_*` in `config.py` + `.env.example`.
- Tests (in-memory store) covering the issue's promised list.
- `backend/README.md` documentation.

### 2.2 Out of scope / deferred

- Auth endpoint brute-force limits (`/auth/login`, `/auth/register`, `/auth/refresh`) — deferred follow-up (per-user + per-IP).
- Per-user storage quotas — separate backlog item (M2 §12).
- Worker CPU-saturation protection — separate backlog item (M2 §12).
- Sliding-window refinement; IP-based limits for authenticated traffic — future.
- Frontend changes — none needed.

## 3. Approach

### D1 — Pure ASGI middleware, not `BaseHTTPMiddleware`

The rate limiter only needs to inspect the request scope (method, path, `Authorization` header) and either short-circuit with a 429 or pass through. A **pure ASGI middleware** (a class with `__call__(scope, receive, send)`) is chosen over `BaseHTTPMiddleware` because:

- `BaseHTTPMiddleware` has known interactions with `BackgroundTasks` and streaming responses; the app uses `background_tasks.add_task(run_analysis, ...)` in `trigger_analysis` ([`sessions.py`](../backend/src/voice_toolbox/api/sessions.py:216)) — a pure ASGI middleware never touches the response body, so background tasks are unaffected.
- No request/response body buffering — the middleware is a thin scope check.

Response headers are added by wrapping `send` to intercept the `http.response.start` message and merge the `X-RateLimit-*` headers.

### D2 — New module `backend/src/voice_toolbox/security/ratelimit.py`

Two public pieces:

- `RateLimitStore` — the counter backend. `check(bucket, user_id, limit, window_seconds) -> RateLimitResult(allowed, remaining, reset_epoch)`. Tries Redis first; on `RedisError` falls back to the in-memory dict (per-process, documented — same contract as `enqueue_analysis`) and enters a **cooldown** (`_REDIS_DOWN_COOLDOWN_SECONDS = 60`) so the fallback stays fast. Exposes `reset()` for tests.
  - **Redis path:** `INCR rate:{bucket}:{user_id}`; if the result is `1`, `EXPIRE` the key to `window_seconds`; `remaining = max(0, limit - count)`; `reset_epoch = now + TTL` (read back via `TTL` so the header reflects the real expiry). The connection uses a short `socket_connect_timeout` (0.5 s) so a filtered/hanging port fails fast.
  - **Memory path:** `dict[key -> (count, window_start_epoch)]` guarded by a `threading.Lock`; on check, if `now - window_start >= window`, reset the count to 0 and restart the window; `reset_epoch = window_start + window`.
  - **Cooldown rationale:** the middleware runs on every authenticated request, so without a cooldown a down Redis would stall each request on the connect timeout (and the in-memory fallback would be slow). The cooldown makes the fallback effectively free after the first failure (dev/tests); in production Redis is up from the start, so it never trips. This is a deliberate refinement over `enqueue_analysis` (which is called rarely and retries each time).
- `RateLimitMiddleware` — the ASGI middleware. Reads `settings` **at request time** (so tests can monkeypatch limits), decodes the JWT via `decode_access_token` ([`security/auth.py`](../backend/src/voice_toolbox/security/auth.py:42)), and enforces buckets.

### D3 — Middleware flow

1. If `not settings.rate_limit_enabled` → pass through.
2. If `scope["type"] != "http"`, method is `OPTIONS` (preflight), or path is `/api/health` → pass through.
3. Extract the bearer token from the `Authorization` header; `decode_access_token` → `user_id`. On any decode failure → **pass through** (the endpoint's own `get_current_user` returns 401; rate limiting applies to authenticated traffic only — this also naturally exempts the cookie-authenticated `/auth/refresh` and `/auth/logout`, which carry no bearer token).
4. Determine the path-specific bucket (if any) from the method + path; check the **general bucket first, then the specific bucket**. Each check: if `not allowed` → respond `429` with the tripped bucket's headers and `Retry-After = reset_epoch - now` (ceil, min 1).
5. Pass through, adding `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset` for the most-restrictive bucket checked (the specific bucket when one matched, else the general bucket).

### D4 — Bucket mapping

Regex on the request path (session ids are ints), matched against the `/api` prefix:

| Method | Path regex | Bucket |
|---|---|---|
| `POST` | `^/api/sessions$` | `session` |
| `POST` | `^/api/sessions/\d+/recordings$` | `upload` |
| `POST` | `^/api/sessions/\d+/analyze$` | `analyze` |
| any | (no match) | general only |

The general bucket applies to **every** authenticated request, including the three specific routes (checked first, per the issue: "checks the general bucket, then the path-specific bucket").

### D5 — Config surface (`config.py`, `VOICE_TOOLBOX_` prefix)

- `rate_limit_enabled: bool = True`
- `rate_limit_upload_limit: int = 10` / `rate_limit_upload_window_seconds: int = 600`
- `rate_limit_analyze_limit: int = 10` / `rate_limit_analyze_window_seconds: int = 3600`
- `rate_limit_session_limit: int = 10` / `rate_limit_session_window_seconds: int = 3600`
- `rate_limit_requests_limit: int = 600` / `rate_limit_requests_window_seconds: int = 3600`

All mirrored as commented entries in `.env.example`.

### D6 — Test isolation

The store is a module-level singleton; the `client` fixture resets the DB per test but **not** the rate-limit store, so counts would accumulate across tests (the `auth_headers` fixture reuses the same email → same `user_id`). The `client` fixture in `conftest.py` calls `RateLimitStore.reset()` (via the module singleton) so each test starts with empty buckets. Tests monkeypatch `settings.rate_limit_*` to small values to trip limits without issuing 10+ requests.

## 4. Changes by area

### 4.1 Backend

- **New** `backend/src/voice_toolbox/security/ratelimit.py` — `RateLimitStore`, `RateLimitMiddleware`, bucket regex table.
- `backend/src/voice_toolbox/api/app.py` — `app.add_middleware(RateLimitMiddleware)` in `create_app()`.
- `backend/src/voice_toolbox/config.py` — the D5 settings.
- `backend/tests/conftest.py` — reset the rate-limit store in the `client` fixture.
- **New** `backend/tests/test_ratelimit.py` — see §6.
- `backend/README.md` — rate limiting section (buckets, headers, dev in-memory fallback).

### 4.2 Frontend

None — the API client already surfaces `detail` ([`client.ts`](../frontend/src/api/client.ts:115)).

### 4.3 Data / migration

None — counters live in Redis / memory, not the database.

## 5. Deviations from the master spec

None — M2 §12 deferred "rate limiting on upload/analyze" to hardening; this ticket implements it as specified in the issue body.

## 6. Test plan

| Area | Approach |
|---|---|
| 429 at limit+1 per bucket | For each of `upload` / `analyze` / `session` / `requests`: monkeypatch the limit to a small value (e.g. 2), hit the route `limit` times → 2xx, then once more → 429 with `{"detail": "Rate limit exceeded. Try again in N seconds."}` |
| `Retry-After` correctness | On the 429, assert `Retry-After` is an integer ≥ 1 and `X-RateLimit-Reset` is a future epoch; `X-RateLimit-Remaining` is 0; `X-RateLimit-Limit` equals the configured limit |
| Per-user isolation | User A trips a bucket; user B (different account) is still allowed on the same route |
| General catch-all trips independently | Set `rate_limit_requests_limit` low; spread requests across different endpoints (e.g. `GET /sessions`, `GET /stimuli`, `GET /dashboard`) so no specific bucket trips, then assert the general bucket 429s |
| Health / OPTIONS exempt | Repeated `GET /api/health` and `OPTIONS` preflight requests never 429, even past the general limit |
| Disabled flag | `rate_limit_enabled = False` → no 429s regardless of request count |
| Window reset | Set a 1-second window, trip the limit, wait ~1.1 s, assert the next request is allowed again |
| Existing suite unaffected | Full `pytest -q` green (store reset per test in the `client` fixture) |

## 7. Definition of done

- [ ] `security/ratelimit.py` exposes `RateLimitStore` (Redis + in-memory fallback, `reset()`) and `RateLimitMiddleware`; wired into `create_app()`.
- [ ] Buckets enforced per the issue table; general bucket checked first, then path-specific; health/OPTIONS exempt; invalid JWT passes through to the endpoint's 401.
- [ ] 429 body + `Retry-After` / `X-RateLimit-*` headers correct.
- [ ] `config.py` + `.env.example` carry the D5 settings.
- [ ] `conftest.py` resets the store per test; `test_ratelimit.py` covers the full §6 table.
- [ ] `backend/README.md` documents rate limiting and the dev in-memory fallback.
- [ ] Backend `pytest -q` green; issue #27 Spec reference updated; PR description ends with `Closes #27`.

## 8. Open questions / deferred

- Auth brute-force limits, storage quotas, worker CPU protection, sliding-window/IP limits — explicitly out of scope in the issue; tracked as follow-ups.
- Redis is not in `infra/docker-compose.yml` (dev compose has only `db` + `s3`); dev/tests therefore always use the in-memory fallback, which is the intended behavior. Production uses the DO Managed Valkey URL already configured via `VOICE_TOOLBOX_REDIS_URL` — no infra change.
