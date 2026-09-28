# M2 Ticket — Backend API (Auth, Goals, Sessions, Analysis Orchestration)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §6 (Progress & Scoring), §7 (API Design), §8 (Data Model & Storage), §9 (Privacy & Security), §11 (Architecture)
**Depends on:** M1 (analysis core) — complete, 32 tests passing
**Milestone:** M2 of 6 (vertical slice complete at M4)

---

## 1. Summary

Build the **backend API layer**: the FastAPI service that exposes auth, goals, sessions, recordings, analysis, reports, and dashboard endpoints, backed by PostgreSQL. This milestone also implements the **goal layer** (GoalTypes, progress shapes, composition strategies) for the first time, and wires the M1 analysis core into an async analysis flow.

**No frontend** in this milestone (M3–M4).

---

## 2. Scope

### 2.1 In scope

- FastAPI application with the §7.1 endpoint set
- PostgreSQL persistence (SQLAlchemy ORM) matching §8.3
- Auth: self-hosted email/password, argon2 hashing, JWT (spec §9)
- Goal layer: GoalType registry, progress shapes (`directional` / `trend` / `zone`), composition strategies (`weighted_sum` / `all_required` / `any` / `custom`)
- v1 goal types: F0 directional target + resonance trend
- Analysis orchestration: upload → BackgroundTasks worker → FeatureVectors → progress → report
- Storage backend interface (local filesystem implementation)
- Self-ratings (dual-track, simple Likert 1–7)
- Baseline: first completed session = baseline; re-baseline endpoint
- Tests: API, goal layer, analysis flow, auth

### 2.2 Out of scope (later milestones)

- Frontend (M3–M4)
- MinIO object storage (M6 — local filesystem behind the interface in M2)
- Guest mode without account (spec §3.2 — account framework first)
- WebSockets status push (polling in v1, spec §7.2)
- `zone` goal type exposed in the wizard (shape implemented; goal type ships later)
- Volume/pitch-variation goal components (spec §6.1 — later version)
- Reading-passage protocol (future)
- Real-time analysis (future)

---

## 3. Deviations from the master spec (decided 2026-09-22)

| Spec reference | Spec says | M2 does | Rationale |
|---|---|---|---|
| §8.2 | MinIO (S3-compatible) in v1 | **Local filesystem** behind a `StorageBackend` interface | M2's job is the API + analysis flow; the interface is the seam, MinIO swaps in at M6 |
| §11.2 | FastAPI `BackgroundTasks` or in-process pool | **FastAPI `BackgroundTasks`** | Matches spec; queue interface is the seam for Celery/RQ later |
| §3.2 | Guest tryout without account | **Out of scope** | Feedback: build account framework first, open guest options later |
| §14 | Self-rating scale TBD | **Simple Likert 1–7** | Pragmatic v1; validated instrument decision deferred |
| §6.1 | `zone` shape listed | Shape **implemented** in goal layer; **not exposed** as a v1 goal type | Harris's androgyny goal is a later goal type, not a later shape |

---

## 4. Package structure

Extends the M1 package:

```
backend/src/voice_toolbox/
├── __init__.py
├── models.py               # M1: domain dataclasses (unchanged)
├── stimuli.py              # M1: stimulus set (unchanged)
├── pipeline.py             # M1: analysis pipeline (unchanged)
├── features/               # M1: FeatureCatalog + extractors (unchanged)
├── quality/                # M1: quality checks (unchanged)
├── api/                    # NEW: FastAPI application
│   ├── __init__.py
│   ├── app.py              # app factory, router registration
│   ├── deps.py             # auth/DB dependencies
│   ├── auth.py             # POST /auth/register, /auth/login
│   ├── goals.py            # goal + component + baseline routes
│   ├── sessions.py         # session + recordings + ratings + analyze + report
│   └── dashboard.py        # GET /dashboard
├── db/
│   ├── __init__.py
│   ├── base.py             # SQLAlchemy engine/session factory
│   ├── models.py           # ORM models (§8.3)
│   └── seed.py             # seed goal_types + stimuli
├── goals/
│   ├── __init__.py
│   ├── types.py            # GoalType registry (v1: F0Target, ResonanceTrend)
│   ├── shapes.py           # progress shape implementations
│   ├── composition.py      # composition strategies
│   └── progress.py         # compute_progress(goal, feature_vectors) → scores
├── security/
│   ├── __init__.py
│   └── auth.py             # argon2 hashing, JWT encode/decode
├── storage/
│   ├── __init__.py
│   ├── base.py             # StorageBackend ABC
│   └── local.py            # LocalStorageBackend (dev)
└── workers/
    ├── __init__.py
    └── analysis.py         # run_analysis(session_id) — BackgroundTasks target
```

**New dependencies:** `fastapi`, `uvicorn`, `sqlalchemy`, `psycopg[binary]`, `pydantic-settings`, `passlib[bcrypt]` (or `argon2-cffi`), `PyJWT`, `python-multipart`. Dev: `httpx` (API tests), `pytest`.

---

## 5. Data model & schema

SQLAlchemy ORM models matching spec §8.3. JSONB columns use `sqlalchemy.dialects.postgresql.JSONB`.

```
users(id, email unique, password_hash, created_at)
goals(id, user_id FK, name, composition JSONB, baseline_session_id FK nullable, status, created_at)
goal_components(id, goal_id FK, goal_type, config JSONB, weight float, created_at)
goal_types(id, name unique, progress_shape, required_features JSONB, config_schema JSONB)
stimuli(id, version, kind, prompt_text, created_at)
sessions(id, user_id FK, stimulus_set_version, self_rating JSONB nullable, status, created_at)
recordings(id, session_id FK, stimulus_id FK, audio_ref, quality_flags JSONB, created_at)
feature_vectors(id, recording_id FK, features JSONB, extractor_version, params JSONB, created_at)
```

**Notes:**

- **`goals.composition`** holds the composition strategy config, e.g. `{"strategy": "weighted_sum"}`.
- **`goal_components.config`** holds the per-component config, e.g. `{"target_f0_range": [180, 220]}` for a directional F0 target.
- **`goal_types`** is seeded data (not code): v1 seeds `f0_target` (directional) and `resonance_trend` (trend). The `zone` shape is registered as a capability but no `zone` goal type is seeded in v1.
- **`sessions.status`**: `pending` → `analyzing` → `analyzed` | `failed`.
- **`recordings.audio_ref`**: opaque reference into the `StorageBackend` (e.g., a relative path for local).
- **`stimuli`** is seeded from M1's `STIMULUS_SET_V1` at startup (idempotent).

---

## 6. Auth (spec §9)

- **Register:** `POST /auth/register` — email + password; validate email format, password length ≥ 8; hash with argon2; return JWT.
- **Login:** `POST /auth/login` — verify credentials; return JWT.
- **JWT:** short-lived access token (e.g., 15 min) with `sub` = user id. No refresh token in v1 (client re-logs-in); noted as a later enhancement.
- **Dependency:** `get_current_user` reads the `Authorization: Bearer` header, decodes JWT, loads the user. All non-auth routes require it.
- **Password hashing:** argon2 via `passlib` or `argon2-cffi`. Never store plaintext.

---

## 7. Goal layer

### 7.1 GoalType registry (`goals/types.py`)

```python
@dataclass
class GoalType:
    name: str
    progress_shape: Literal["directional", "trend", "zone"]
    required_features: list[str]
    config_schema: dict          # JSON Schema for component config
    progress_fn: Callable[[dict, list[FeatureVector]], float]
```

Registry maps `name → GoalType`. v1 seeds:

| GoalType | Shape | Required features | Config |
|---|---|---|---|
| `f0_target` | directional | `f0_mean_speech` | `{"target_f0_range": [lo, hi]}` |
| `resonance_trend` | trend | `f1_a`, `f2_a`, `f3_a` | `{}` (no config) |

### 7.2 Progress shapes (`goals/shapes.py`)

- **`directional`:** progress = proximity of the current feature value to the target range. Define a concrete scoring function, e.g. 1.0 inside the range, decaying linearly to 0.0 at a configurable distance outside it. Must be deterministic and testable.
- **`trend`:** progress = direction of change relative to baseline (e.g., slope of the feature over sessions, or current-vs-baseline delta). v1: current-vs-baseline delta normalized to a 0–1 score.
- **`zone`:** progress = proximity to a perceptual middle (converge, not maximize). Implemented as a capability; no v1 goal type uses it yet.

### 7.3 Composition strategies (`goals/composition.py`)

- **`weighted_sum`:** Σ(weight_i × component_score_i) / Σ(weight_i).
- **`all_required`:** overall progress advances only if all components move (e.g., min of component scores).
- **`any`:** progress if any component moves (e.g., max of component scores).
- **`custom`:** named function, registered like GoalTypes (no v1 usage).

**MVP composition strategy: `weighted_sum`.** All v1 goals use it:

- **Alex's "feminine voice"** (F0 target + resonance trend): weighted_sum rewards progress on either component while weighting importance (e.g., 0.6 F0 + 0.4 resonance). `all_required` would hide F0 progress when resonance stalls (too strict); `any` would let a user ignore resonance entirely (too loose).
- **Jack's resonance-only goal** (single component): weighted_sum degenerates to the component score — no special case needed.

`all_required` and `any` are implemented but reserved for future goal types (e.g., Harris's androgyny goal will likely use `all_required`, since androgyny requires F0 AND resonance AND variability to converge together). The goal wizard's default is `weighted_sum` with per-component weights; `all_required`/`any` are selectable via the API but not offered as MVP defaults.

### 7.4 Progress computation (`goals/progress.py`)

`compute_progress(goal, feature_vectors) -> dict`:
1. For each component, look up its GoalType, run `progress_fn(config, feature_vectors)` → component score.
2. Combine via the goal's composition strategy → overall score.
3. Return `{component_id: score, overall: score}`.

**Baseline:** progress is computed relative to the goal's `baseline_session_id` (first completed session, or re-baselined). If no baseline exists, the first analyzed session becomes it (spec §6.3).

---

## 8. API design

All endpoints from spec §7.1. Request/response bodies use Pydantic schemas.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | — | Create account → JWT |
| POST | `/auth/login` | — | Authenticate → JWT |
| GET | `/goals` | ✓ | List user's goals |
| POST | `/goals` | ✓ | Create goal (components + composition) |
| GET | `/goals/{id}` | ✓ | Goal detail + progress |
| POST | `/goals/{id}/components` | ✓ | Add a GoalComponent |
| PATCH | `/goals/{id}/components/{cid}` | ✓ | Update component config / weight |
| DELETE | `/goals/{id}/components/{cid}` | ✓ | Remove a component |
| POST | `/goals/{id}/baseline` | ✓ | Re-baseline |
| GET | `/stimuli` | ✓ | List current stimulus set (versioned) |
| POST | `/sessions` | ✓ | Create session (records stimulus set version) |
| POST | `/sessions/{id}/recordings` | ✓ | Upload recording (FLAC/WAV) |
| POST | `/sessions/{id}/ratings` | ✓ | Submit self-ratings |
| POST | `/sessions/{id}/analyze` | ✓ | Trigger analysis (async) |
| GET | `/sessions/{id}` | ✓ | Session detail + status |
| GET | `/sessions/{id}/report` | ✓ | Per-session report (features, quality, comparison to baseline) |
| GET | `/dashboard` | ✓ | Composite progress (F0 gauge, resonance trends, dual-track) |
| DELETE | `/recordings/{id}` | ✓ | Delete raw audio (deletable-by-design) |

**Ownership:** every route scopes queries to `get_current_user` — a user can only access their own goals/sessions/recordings.

---

## 9. Analysis orchestration

### 9.1 Flow (spec §7.2)

1. `POST /sessions` → creates session with `status=pending`, records `stimulus_set_version`.
2. `POST /sessions/{id}/recordings` → saves audio via `StorageBackend`, creates `Recording` rows (one per stimulus trial).
3. `POST /sessions/{id}/ratings` → stores `self_rating` JSONB.
4. `POST /sessions/{id}/analyze` → sets `status=analyzing`, schedules `workers.analysis.run_analysis(session_id)` via FastAPI `BackgroundTasks`.
5. Worker: loads recordings → runs M1 `analyze_session` → stores `FeatureVector` rows → computes progress for the user's goals → sets `status=analyzed` (or `failed` with error detail).
6. Client polls `GET /sessions/{id}` until `status=analyzed`.

### 9.2 Storage backend (`storage/`)

```python
class StorageBackend(ABC):
    def save(self, data: bytes, key: str) -> str: ...   # returns audio_ref
    def load(self, audio_ref: str) -> bytes: ...
    def delete(self, audio_ref: str) -> None: ...
```

`LocalStorageBackend` writes to a configurable directory (e.g., `./data/audio/`). MinIO implementation arrives in M6 behind the same interface.

### 9.3 Audio format

Accept FLAC and WAV uploads (spec §11.3 — FLAC preferred, ~half the size). Validate content type and size limit (e.g., ≤ 25 MB per recording).

### 9.4 Report (`GET /sessions/{id}/report`)

Per-session: feature values per stimulus, quality report (PASS/FLAG/REJECT per check), and comparison to baseline (delta per feature). The report is the data backing the M4 frontend.

---

## 10. Test plan

| Area | Approach |
|---|---|
| Auth | register → login → JWT works; wrong password rejected; missing/invalid token rejected |
| Goals | create goal with components; add/update/remove component; re-baseline; ownership isolation (user A cannot touch user B's goal) |
| Goal layer | directional score inside/outside target range; trend score vs. baseline; weighted_sum/all_required/any composition |
| Sessions | create; upload recordings; submit ratings; analyze; poll to `analyzed`; report contents |
| Analysis flow | end-to-end: upload synthetic audio → analyze → FeatureVectors stored → progress computed |
| Storage | save/load/delete round-trip; delete removes the object |
| Ownership | every route rejects cross-user access (403) |

**Test DB:** use a separate test database (Postgres) or SQLite-in-memory for unit tests where JSONB is not exercised; use Postgres for integration tests that need JSONB. Decide during implementation; the ORM should make this a config change.

---

## 11. Definition of done

- [ ] FastAPI app boots; all §8 endpoints implemented and auth-protected
- [ ] PostgreSQL schema created via SQLAlchemy; `goal_types` and `stimuli` seeded
- [ ] Auth: register/login with argon2 + JWT; ownership enforced on all routes
- [ ] Goal layer: `f0_target` (directional) and `resonance_trend` (trend) goal types; all four composition strategies; `zone` shape implemented
- [ ] Analysis flow: upload → BackgroundTasks worker → FeatureVectors → progress → `analyzed`
- [ ] Report and dashboard endpoints return correct data
- [ ] Storage backend interface + local implementation; delete path works
- [ ] Test suite passes (auth, goals, sessions, analysis, storage, ownership)
- [ ] `backend/README.md` updated with API usage

---

## 11.5 Windows Smart App Control note (resolved 2026-09-28)

The Postgres driver (`psycopg[binary]`) bundles a native `libpq` DLL. On
Windows, Smart App Control / WDAC may block this DLL, causing
`ImportError: no pq wrapper available` when importing the database layer.
This is a **platform-specific setup requirement, not a code issue** — we do
not assume Windows-only development. Windows developers may need to allow
the DLL or disable Smart App Control for development (Windows Security →
App & browser control → Smart App Control settings). Documented in
`backend/README.md`. macOS and Linux are unaffected.

---

## 12. Decisions (resolved 2026-09-23)

- **Test DB strategy:** single **Postgres test database** for all M2 tests (unit + integration). One test setup, JSONB fidelity, fewer moving parts. Dev Postgres is already in Docker; the test DB is a second database in the same instance.
- **Directional scoring curve:** **linear decay** — score 1.0 inside the target range, decaying linearly to 0.0 at a configurable `decay_hz` past the range edge. Gaussian noted as a future option if users want smoother falloff.
- **Trend scoring:** **`full_progress_delta`** — score = `clamp(|current − baseline| / full_progress_delta, 0, 1)`, default 50 Hz for formants. Direction-agnostic in v1 (direction becomes config when directional resonance targets exist).
- **JWT library:** **`PyJWT`** — actively maintained, simple API. `python-jose`'s extras (JWE/JWK) are unlikely to be needed; OAuth2 login (if ever) would use `authlib`, and refresh tokens are a token-lifecycle concern handled in our code.
- **Password hashing:** **`argon2-cffi` directly** — actively maintained, spec-compliant argon2. `passlib` is stale (1.7.4, 2020) and adds an unnecessary abstraction layer.
- **Upload size limit:** **25 MB per recording** — ~2.5× the worst-case 2-minute WAV (~10 MB). **Deferred hardening (M5/M6):** per-user storage quotas, rate limiting on upload/analyze, and worker protection against CPU-saturation DoS. Auth-gating is the current mitigation (uploads require a valid account).
- **Session status transitions:** **re-analyze allowed, not concurrent** — `failed` → retry; `analyzed` → re-run replaces prior FeatureVectors; `analyzing` → 409 Conflict.