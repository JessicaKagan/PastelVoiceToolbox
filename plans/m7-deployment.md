# M7 Ticket — Deployment (Production Launch)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §11 (Deployment), §13 (Milestones)
**Depends on:** M1–M6 complete
**Milestone:** M7 of 7

---

## 1. Summary

Take Pastel from local dev to a **production deployment on DigitalOcean App Platform** (managed container host). This milestone delivers: containerized backend + frontend, S3-compatible audio storage (DO Spaces) behind the existing [`StorageBackend`](backend/src/voice_toolbox/storage/base.py:12) seam, versioned DB migrations (Alembic), CI (tests on push, deploy on version tags), the production configuration/secrets wiring, and the **analysis worker extraction** (minimal queue interface, RQ + Redis) with a **recovery-sweep fallback as defense-in-depth** — see §5.4.

**Why DO App Platform:** managed TLS/routing/health checks remove the ops burden of a self-managed VPS; the CPU-bound Parselmouth analysis worker runs as a separately-scalable component; DO Spaces (S3-compatible) and DO Managed Postgres are first-party managed services. The Dockerfiles and compose file stay portable so a move to another container host (or a VPS) is a config change, not a rewrite.

---

## 2. Scope

### 2.1 In scope

- **Containerization** — `backend/Dockerfile` (API + worker share one image), `frontend/Dockerfile` (multi-stage: build → nginx serving static + `/api` reverse proxy)
- **S3 storage backend** — `S3StorageBackend` (boto3) behind the `StorageBackend` interface, selected by a `storage_backend` config switch; shared contract test suite parametrized over both backends
- **DB migrations** — Alembic initial migration from current models; dev auto-migrate hook; explicit migrations at deploy
- **Analysis worker extraction** — minimal queue interface (RQ + Redis) so analysis survives container recycles and scales independently; plus a startup recovery sweep as defense-in-depth
- **CI** — GitHub Actions: tests on every push; deploy on `v*` tags via DO Container Registry
- **DO App Platform app spec** — `web` (nginx), `api` (FastAPI), `worker` (RQ), and DO Valkey (Redis-compatible); DO Managed Postgres; DO Spaces bucket
- **Production config** — `.env.example` updates, secrets documentation, `cookie_secure`/`allowed_origins` for the prod origin
- **README updates** — deploy docs, release checklist, local-audio-storage documentation
- **E2E smoke check against the deployed stack** — [`e2e/e2e_check.py`](e2e/e2e_check.py) run against the production URL

### 2.2 Out of scope (deferred / never)

- **Celery + Redis migration** — the queue interface (§5.4) is designed so this is painless later; not built in M7
- **Scheduled purge sweep** — lazy purge stays; a periodic sweep is backlogged
- **Presigned-URL direct-to-storage uploads** — scale path, backlogged
- **KMS-backed key management** — encryption key stays an env var; KMS noted for later
- **CI downgrade test, backup restore drill, pre-deploy snapshot automation, migration-failure runbook** — backlogged (see [`plans/backlog.md`](plans/backlog.md))
- **Dev-side stale-audio cleanup tool** — backlogged
- **WebSockets status push** — polling stays
- **Rate limiting / per-user quotas / worker DoS protection** — deferred hardening

---

## 3. Deviations from the master spec (decided 2026-10-20)

| Spec reference | Spec says | M7 does | Rationale |
|---|---|---|---|
| §11.2 worker queue | "BackgroundTasks in v1; the queue interface is the seam for a real queue" | **Minimal queue interface (RQ + Redis) required**, plus a startup recovery sweep as defense-in-depth | Managed platforms recycle containers; in-process BackgroundTasks strand sessions in `analyzing` on restart. The interface keeps the Celery swap painless |
| §11.3 storage | "Audio uploads move to presigned URLs" | **S3 backend now (boto3 + DO Spaces)**; presigned URLs stay deferred | Managed container filesystems are ephemeral; audio must live in object storage. The `StorageBackend` seam was built for this swap |
| §13 milestones | "M7 — Deployment: Docker Compose, CI, production config" | **DO App Platform** (managed container host) instead of a self-hosted compose stack | Owner decision: managed platform for TLS/routing/ops; compose stays as the dev/portable blueprint |

M7 introduces **no API or behavioral changes** to the application code beyond the storage backend selection and the worker extraction. The API contract is unchanged.

---

## 4. Current state inventory (what M7 passes over)

| Surface | Current state | File |
|---|---|---|
| Compose | Postgres only (dev); comment defers full stack to M7 | [`infra/docker-compose.yml`](infra/docker-compose.yml:1) |
| Dockerfiles | None (backend or frontend) | — |
| CI | None (no `.github/workflows`) | — |
| Storage | `LocalStorageBackend` only; `get_storage()` returns it unconditionally | [`backend/src/voice_toolbox/storage/local.py`](backend/src/voice_toolbox/storage/local.py:53) |
| Storage interface | 3-method ABC (`save`/`load`/`delete`); encryption applied in the backend | [`backend/src/voice_toolbox/storage/base.py`](backend/src/voice_toolbox/storage/base.py:12) |
| Schema | `Base.metadata.create_all` at startup | [`backend/src/voice_toolbox/api/app.py`](backend/src/voice_toolbox/api/app.py:21) |
| Config | pydantic-settings, `VOICE_TOOLBOX_` prefix; prod-must-override secrets documented | [`backend/src/voice_toolbox/config.py`](backend/src/voice_toolbox/config.py:13) |
| Frontend API base | Origin-relative `/api` — works behind any reverse proxy | [`frontend/src/api/client.ts`](frontend/src/api/client.ts:32) |
| Frontend build | `tsc -b && vite build` → `dist/` | [`frontend/package.json`](frontend/package.json:8) |
| Analysis worker | In-process `BackgroundTasks` → `run_analysis` | [`backend/src/voice_toolbox/workers/analysis.py`](backend/src/voice_toolbox/workers/analysis.py:102) |
| READMEs | Dev-only workflow (uvicorn + vite + dockerized Postgres) | [`README.md`](README.md:61), [`backend/README.md`](backend/README.md:65), [`frontend/README.md`](frontend/README.md:20) |

---

## 5. Architecture

### 5.1 Target topology (DO App Platform)

```mermaid
flowchart LR
    U[Browser] --> W[web: nginx container]
    W -->|serves static dist| U
    W -->|/api reverse proxy| A[api: FastAPI container]
    A --> P[(DO Managed Postgres)]
    A --> S[(DO Spaces bucket)]
    A -->|enqueue analyze| Q[(DO Valkey)]
    Q --> K[worker: RQ container]
    K --> P
    K --> S
```

- **web** — nginx serving the built frontend and reverse-proxying `/api/*` to the api component. One container, one component.
- **api** — FastAPI (uvicorn). Runs migrations at deploy (explicit), serves the API, enqueues analysis jobs; the recovery sweep re-enqueues stragglers at boot.
- **worker** — RQ worker consuming the analysis queue; scales independently of the API.
- **Managed services** — DO Managed Postgres (daily backups + PITR), DO Spaces bucket (audio), DO Valkey (analysis queue; Redis-compatible).

### 5.2 Containers

**`backend/Dockerfile`** (single image, two entrypoints):
- Base: `python:3.14-slim` (matches dev; Parselmouth/Praat wheels available)
- Install `praat-parselmouth`, `numpy`, and the rest from [`backend/pyproject.toml`](backend/pyproject.toml:11)
- Copy `src/`; install the package (`pip install .`)
- Entrypoints: `api` → `uvicorn voice_toolbox.api.app:app --host 0.0.0.0 --port 8000`; `worker` → `python -m voice_toolbox.workers.rq_worker`

**`frontend/Dockerfile`** (multi-stage):
- Stage 1 (build): `node:24` → `npm ci` → `npm run build` → `dist/`
- Stage 2 (serve): `nginx:alpine` → copy `dist/` + an nginx conf that serves static and proxies `/api` → the api component's internal URL

The nginx conf is the single place the `/api` upstream is defined; the api component's internal hostname is injected via env at deploy.

### 5.3 Storage: S3 backend (required)

- New [`backend/src/voice_toolbox/storage/s3.py`](backend/src/voice_toolbox/storage/s3.py): `S3StorageBackend(StorageBackend)` using boto3 against DO Spaces (S3-compatible endpoint).
- Config switch: `VOICE_TOOLBOX_STORAGE_BACKEND=local|s3` (default `local` for dev/tests). S3 settings: endpoint URL, region, bucket, access key, secret key.
- **Encryption stays in [`crypto.py`](backend/src/voice_toolbox/storage/crypto.py)`** — both backends encrypt at rest with the same AES-256-GCM key. The S3 backend encrypts before upload and decrypts after download, identical to local.
- `get_storage()` selects the backend from config (module-level, as today).
- **Contract test suite (drift prevention):** `tests/test_storage_backends.py` parametrized over both backends — save/load round-trip, delete, missing-object behavior, path-traversal guard, encryption round-trip. The S3 leg runs against the SeaweedFS S3 fixture in CI/compose (and DO Spaces for a prod smoke). This is the hard requirement that keeps the two backends from drifting. *(Fixture choice changed 2026-10-21: MinIO + LocalStack were archived upstream; SeaweedFS is the maintained replacement.)*

### 5.4 Worker: minimal queue interface (required) + recovery sweep (defense-in-depth)

**Decided 2026-10-20:** M7 takes the worker extraction AND builds the recovery sweep as defense-in-depth.

- New [`backend/src/voice_toolbox/workers/queue.py`](backend/src/voice_toolbox/workers/queue.py): a minimal interface — `enqueue_analysis(session_id)` / a worker entrypoint that calls the existing `run_analysis`. First implementation: **RQ + Redis** (protocol; the DO-managed service is Valkey, a drop-in Redis-compatible replacement).
- The API's `trigger_analysis` endpoint enqueues instead of using `BackgroundTasks`; the worker component consumes.
- **Celery-painless design:** the interface is 1–2 functions; `run_analysis` stays the pure work function. Swapping RQ → Celery later touches only `queue.py` and the worker entrypoint.
- **Startup recovery sweep (defense-in-depth):** on API boot, find sessions stuck in `analyzing` (no active worker — e.g., after a container recycle) and re-enqueue them for analysis. Bounds the damage of an interrupted run even with a queue.

**The e2e check must still pass — the API contract (POST `/analyze` → status poll) is unchanged.**

### 5.5 Migrations: Alembic (required)

- Add Alembic; generate an **initial migration** from the current models (the schema as of M6).
- **Dev auto-migrate hook:** when `VOICE_TOOLBOX_ENV=dev` (or equivalent), run `alembic upgrade head` at app startup before serving — dev experience unchanged (start Postgres, run app, schema current). Production runs migrations **explicitly** at deploy time (never auto-migrate prod).
- **Tests unchanged:** the test suite keeps `create_all` on throwaway DBs (fast, isolated) — migrations don't touch the test path.
- **Migration hygiene rules** (documented in the deploy README): additive-first (nullable column → backfill → NOT NULL in a second migration); split destructive ops from data changes; prefer reversible migrations.
- **Backups (core):** DO Managed Postgres daily backups + PITR enabled; documented in the deploy README. *(Restore drill, CI downgrade test, pre-deploy snapshot automation, and the failure runbook are backlogged.)*

### 5.6 CI: tests on push, deploy on tags

**Workflow 1 — `ci.yml` (every push, all branches):**
- Backend: `pip install -e "backend/[dev]"` → `pytest`
- Frontend: `npm ci` → `tsc -b` → `vitest run` → `eslint .`
- Storage contract suite: the S3 leg runs against the SeaweedFS fixture in compose (added to [`infra/docker-compose.yml`](infra/docker-compose.yml) — MinIO was archived upstream and replaced 2026-10-21)

**Workflow 2 — `release.yml` (push of `v*` tags only):**
- Build both images, tag with the release version (`pastel-api:v0.1.0`, `pastel-web:v0.1.0`)
- Push to **DO Container Registry**
- Update the DO App Platform components to the tagged images (via `doctl` or the App Platform API)
- **Tag-reminder mitigation:** the release workflow fails fast if the tag doesn't match the app version (e.g., `v0.1.0` must match the version in [`backend/pyproject.toml`](backend/pyproject.toml:7)); the release checklist (deploy README) documents `git tag vX.Y.Z && git push origin vX.Y.Z`

**Release policy:** **emergency hotfixes are releases too** — a hotfix goes through the same tag → build → deploy path (branch off the release tag, fix, bump patch version, tag). No deploy-on-main, no manual dashboard deploys.

### 5.7 Production config

- `.env.example` gains: `VOICE_TOOLBOX_STORAGE_BACKEND`, S3 settings (endpoint/region/bucket/keys), `VOICE_TOOLBOX_ENV`, and notes that `cookie_secure=true` and `allowed_origins=<prod origin>` are required in prod.
- Secrets (JWT secret, encryption key, DB URL, Spaces keys) are DO App Platform env vars / DO secrets — never in the repo.
- The refresh-cookie flow (M5) requires HTTPS + the prod origin in `allowed_origins` — DO App Platform provides TLS automatically; the app spec sets the origin.

---

## 6. Files to create / modify

| File | Change |
|---|---|
| [`backend/Dockerfile`](backend/Dockerfile) | New — API/worker image |
| [`frontend/Dockerfile`](frontend/Dockerfile) | New — multi-stage build + nginx |
| [`frontend/nginx.conf`](frontend/nginx.conf) | New — static serve + `/api` proxy |
| [`backend/src/voice_toolbox/storage/s3.py`](backend/src/voice_toolbox/storage/s3.py) | New — S3 backend |
| [`backend/src/voice_toolbox/storage/__init__.py`](backend/src/voice_toolbox/storage/__init__.py) | Export `S3StorageBackend`; `get_storage()` selects by config |
| [`backend/src/voice_toolbox/config.py`](backend/src/voice_toolbox/config.py) | `storage_backend`, S3 settings, `env` flag |
| [`backend/src/voice_toolbox/workers/queue.py`](backend/src/voice_toolbox/workers/queue.py) | New — minimal queue interface (RQ) |
| [`backend/src/voice_toolbox/workers/rq_worker.py`](backend/src/voice_toolbox/workers/rq_worker.py) | New — RQ worker entrypoint |
| [`backend/src/voice_toolbox/api/sessions.py`](backend/src/voice_toolbox/api/sessions.py) | `trigger_analysis` → enqueue; recovery sweep at boot |
| [`backend/alembic/`](backend/alembic) | New — Alembic env + initial migration |
| [`backend/pyproject.toml`](backend/pyproject.toml) | Add `boto3`, `alembic`, `rq`, `redis` |
| [`infra/docker-compose.yml`](infra/docker-compose.yml) | Add SeaweedFS S3 service (CI contract-test leg); keep Postgres |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | New — tests on push |
| [`.github/workflows/release.yml`](.github/workflows/release.yml) | New — build/push/deploy on `v*` tags |
| [`infra/app-spec.yml`](infra/app-spec.yml) | New — DO App Platform spec (web, api, worker, managed services) |
| [`.env.example`](.env.example) | New prod settings + secrets notes |
| [`README.md`](README.md) | Deploy section, release checklist, local-audio-storage note |
| [`backend/README.md`](backend/README.md) | Local audio storage documentation (owner request), migration workflow |
| [`frontend/README.md`](frontend/README.md) | Production build/serve note |
| [`e2e/README.md`](e2e/README.md) | Note the e2e check can run against the deployed URL |

---

## 7. Test plan

| Area | Approach |
|---|---|
| Storage contract | `tests/test_storage_backends.py` parametrized over local + S3 (SeaweedFS fixture in CI); encryption round-trip on both |
| Backend suite | Existing pytest must pass unchanged (no API behavior change) |
| Frontend suite | Vitest + tsc + lint must pass unchanged |
| Migrations | `alembic upgrade head` on a fresh DB produces the same schema as `create_all` (verified in CI or a one-off check) |
| E2E | [`e2e/e2e_check.py`](e2e/e2e_check.py) against the deployed production URL — full API flow incl. audio upload → analysis → contour (raw-audio opt-in path) |
| Deploy smoke | After a tagged release: register → consent → goal → session → upload → analyze → report renders in the browser |

**Definition of done:**
- [ ] Both Dockerfiles build; `docker compose` runs the full stack locally (web + api + Postgres + SeaweedFS)
- [ ] S3 backend passes the contract suite; prod uses Spaces, dev uses local
- [ ] Alembic initial migration applies cleanly; dev auto-migrate works; prod migrations run at deploy
- [ ] CI green on push; a `v*` tag triggers a successful build + registry push + App Platform deploy
- [ ] Deployed app: HTTPS, refresh-cookie flow works (secure cookie + allowed origin), audio upload/analysis/report works end-to-end
- [ ] READMEs updated (deploy, release checklist, local audio storage, migration workflow)
- [ ] E2E smoke check passes against the production URL

---

## 8. Open questions (to resolve during implementation)

- **DO App Platform component sizing** — **Resolved (2026-10-20):** both `api` and `worker` start at basic (512 MB / 1 vCPU) — alpha traffic is tiny. The deploy README documents the scale-up path for the worker (professional tier, 1 GB / 2 vCPU, then horizontal) if analysis latency is unacceptable.
- **Spaces bucket region + CORS** — **Resolved (2026-10-20):** region-agnostic — the bucket is created in the region closest to the App Platform region at implementation. CORS is a non-issue for M7: uploads are API-mediated (no direct-to-Spaces), so bucket CORS is only needed when presigned URLs land (post-M7 backlog).
- **Domain** — **Resolved (2026-10-20):** use the DO App Platform default domain (`<appname>.ondigitalocean.app`) for alpha; a custom domain is a later change (updates `allowed_origins`, the M6 `og:image` absolute URL, and app-spec routing). Spec uses the default-domain shape; `allowed_origins` is set to the actual app domain at implementation.
- **Worker extraction** — **Resolved (2026-10-20):** take the queue interface + RQ worker + DO Valkey, AND build the recovery sweep as defense-in-depth.
- **DO Valkey (was Redis)** — **Resolved (2026-10-20, updated 2026-10-22):** in scope — DO's managed Valkey (Redis-compatible; DO no longer offers Redis) backs the analysis queue (required by the worker extraction decision).
- **Backup retention window** — **Resolved (2026-10-20):** keep DO's default (7 daily backups + PITR) — sufficient for alpha. The deploy README documents that extending retention is a one-click managed-database upgrade later.
