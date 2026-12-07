# Pastel Voice Toolbox — Backend (Analysis Core)

The **measurement layer** of Pastel: a goal-agnostic acoustic feature
extraction pipeline built on [Parselmouth](https://parselmouth.readthedocs.io/)
(Praat in Python). It takes audio recordings, validates their quality,
extracts the v1 feature set, aggregates repeated trials, and emits
`FeatureVector`s with full provenance.

This is M1 of the [product spec](../plans/voice-toolbox-spec.md) — see the
[M1 ticket](../plans/m1-analysis-core.md) for scope and definition of done.

## Install

Requires Python 3.11+ (developed on 3.14).

```bash
# from the repository root
pip install -e "backend/[dev]"
```

> **Note:** the Parselmouth package on PyPI is named **`praat-parselmouth`** —
> the plain `parselmouth` name is an unrelated Google Ads library.

> **Windows note (Smart App Control):** the Postgres driver (`psycopg[binary]`)
> bundles a native `libpq` DLL. On Windows, Smart App Control / WDAC may
> block this DLL, causing `ImportError: no pq wrapper available` when
> importing the database layer. If you hit this, allow the DLL or disable
> Smart App Control for development (Windows Security → App & browser
> control → Smart App Control settings). This is Windows-specific; macOS and
> Linux are unaffected.

## Run tests

```bash
cd backend
pytest
```

Tests use synthetic audio with known ground-truth values (sine waves for F0,
source-filter synthesized vowels for formants, jittered tones for
perturbation), so assertions are exact and deterministic.

## Usage

### Analysis core (M1)

```python
from voice_toolbox import analyze_recording, analyze_session
from voice_toolbox.stimuli import get_stimulus

# Analyze a single recording for one stimulus.
vector = analyze_recording("recording.wav", get_stimulus("a_v1"))
print(vector.features)   # {"f0_mean_sustained": ..., "f1_a": ..., ...}
print(vector.quality)    # QualityReport (PASS/FLAG/REJECT per check)

# Analyze a session: repeated trials of the same stimulus are
# median-aggregated per feature.
vectors = analyze_session([
    ("trial1.wav", get_stimulus("a_v1")),
    ("trial2.wav", get_stimulus("a_v1")),
    ("sentence.wav", get_stimulus("sentence_v1")),
])
```

### API (M2)

Requires the Postgres container running (`docker compose -f infra/docker-compose.yml up -d`).

```bash
# from the repository root
uvicorn voice_toolbox.api.app:app --reload
```

The API is documented interactively at `http://localhost:8000/docs` (OpenAPI).

**Typical flow:**

1. `POST /auth/register` → JWT
2. `POST /goals` with components (e.g., `f0_target` + `resonance_trend`)
3. `POST /sessions` → session id
4. `POST /sessions/{id}/recordings?stimulus_id={sid}` (multipart audio upload)
5. `POST /sessions/{id}/ratings` (optional self-rating)
6. `POST /sessions/{id}/analyze` → async analysis
7. `GET /sessions/{id}` → poll until `status == "analyzed"`
8. `GET /sessions/{id}/report` → per-session features
9. `GET /dashboard` → composite progress

All routes except register/login require `Authorization: Bearer <jwt>`.

## Audio storage (M7)

Raw audio is stored through the `StorageBackend` interface
(`voice_toolbox/storage/`), selected by `VOICE_TOOLBOX_STORAGE_BACKEND`:

- **`local`** (dev default) — filesystem under `VOICE_TOOLBOX_AUDIO_STORAGE_DIR`
  (`./data/audio` by default). Recordings are encrypted at rest
  (AES-256-GCM) before being written, so the files on disk are ciphertext.
  Audio files accumulate in this directory during development; a cleanup
  script for stale/orphaned files is a backlogged item.
- **`s3`** (production) — S3-compatible object storage (DO Spaces on App
  Platform) via `boto3`. Encrypts before upload and decrypts after download,
  identical to `local`.

Both backends are exercised by the same contract suite
(`tests/test_storage_backends.py`) so they cannot drift. To run the S3 leg
locally, start the SeaweedFS fixture and set the test env vars:

```powershell
docker compose -f infra/docker-compose.yml up -d s3
$env:VOICE_TOOLBOX_TEST_S3_ENDPOINT = "http://localhost:8333"
$env:VOICE_TOOLBOX_TEST_S3_REGION = "us-east-1"
$env:VOICE_TOOLBOX_TEST_S3_BUCKET = "ci"
pytest tests/test_storage_backends.py
```

The S3 settings are read from `VOICE_TOOLBOX_S3_*` env vars (see
[`.env.example`](../.env.example)); production fills these from a DO Spaces
bucket.

## Database migrations (M7)

The schema is managed with **Alembic** (no more `create_all` at startup):

- **Dev:** the app runs `alembic upgrade head` automatically at startup (the
  "dev auto-migrate hook") — nothing to do. Existing pre-Alembic dev databases
  are stamped once the first time the app boots.
- **Production:** migrations run explicitly at deploy time via the container
  entrypoint (`docker-entrypoint.sh` runs `alembic upgrade head` before the
  server starts); the app itself never auto-migrates a production database.

Common commands (from `backend/`):

```bash
alembic upgrade head        # apply pending migrations
alembic downgrade -1        # revert the last migration
alembic revision --autogenerate -m "describe change"   # new migration
```

Migration files are date-prefixed (`YYYYMMDD_<revision>_<slug>.py`, set in
`alembic.ini`) so a directory listing sorts chronologically. Follow migration
hygiene: additive-first changes (nullable column → backfill → NOT NULL in a
second migration), and keep destructive operations separate from data
changes.

## Analysis worker (M7)

`POST /sessions/{id}/analyze` enqueues analysis on the RQ queue
(`voice_toolbox/workers/queue.py`) when Redis is available; without Redis
(dev/tests) it falls back to in-process `BackgroundTasks`, so the API contract
is identical either way. The enqueue attempt fails fast when Redis is down
(issue #68): a 0.5s connect timeout plus a 60s failure cooldown, so a dead
Redis costs milliseconds instead of blocking each analyze request.

To run the worker separately:

```bash
python -m voice_toolbox.workers.rq_worker
```

### Scheduled purge sweep (issue #33)

Soft-deleted recordings (M5 §4.3) are purged (audio object + row) after a
15-minute grace period. The RQ worker runs a periodic sweep via APScheduler
(`voice_toolbox/workers/purge.py` + `rq_worker.py`) every
`VOICE_TOOLBOX_PURGE_SWEEP_INTERVAL_MINUTES` minutes (default 5), so expired
recordings are purged even when never accessed again. The API also purges
lazily on access as defense-in-depth, so dev-without-worker still purges
accessed data.

**Running the sweep in dev:** the sweep runs inside the worker process, so
start the worker to enable it locally:

```bash
python -m voice_toolbox.workers.rq_worker
```

Without the worker, the lazy purge still removes expired recordings whenever a
recording-touching endpoint is hit (report/contour/delete/undelete).

### Reading analysis-failure logs (issue #39)

When analysis of a session fails, `run_analysis`
(`voice_toolbox/workers/analysis.py`) logs the full exception **before**
marking the session `failed`. The record goes to **stderr of whichever process
runs the analysis**:

- **In-process path (dev default, no Redis):** the uvicorn terminal you started
  with `uvicorn voice_toolbox.api.app:app --reload`.
- **RQ worker path:** the terminal running
  `python -m voice_toolbox.workers.rq_worker`.

The log line looks like:

```
ERROR    voice_toolbox.workers.analysis:analysis.py:... Analysis failed for session 42
Traceback (most recent call last):
  ...
```

The session's `status` is `failed` (visible via `GET /sessions/{id}`), so you
can correlate a failed session id with its traceback in the terminal. On the
hosted DO App Platform instance, the same record appears in the **worker**
component's logs — see [`infra/README.md`](../infra/README.md).

## Rate limiting (issue #27)

Authenticated requests are rate limited per user with a two-layer scheme:
specific fixed-window buckets on the expensive/abuse-prone routes plus a
general catch-all as a backstop for aggregate abuse. Enforced by a pure ASGI
middleware (`voice_toolbox/security/ratelimit.py`).

| Bucket | Route | Limit | Window |
|---|---|---|---|
| `upload` | `POST /sessions/{id}/recordings` | 10 | 10 min |
| `analyze` | `POST /sessions/{id}/analyze` | 10 | 1 hour |
| `session` | `POST /sessions` | 10 | 1 hour |
| `requests` (general) | all authenticated endpoints | 600 | 1 hour |

On exceed the API returns `429` with
`{"detail": "Rate limit exceeded. Try again in N seconds."}` and the headers
`Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
`/api/health` and OPTIONS preflight are exempt; auth endpoints (register/login/
refresh/logout) are not rate limited (deferred follow-up).

Counters live in Redis (Valkey in prod) via `VOICE_TOOLBOX_REDIS_URL` — no
infra change. When Redis is unreachable (dev without Redis, tests) the
middleware falls back to an **in-memory store** (per-process, mirroring the
`enqueue_analysis` fallback) and enters a short cooldown so the fallback stays
fast — dev/tests behave identically. Limits are configurable via
`VOICE_TOOLBOX_RATE_LIMIT_*` (see `.env.example`); set
`VOICE_TOOLBOX_RATE_LIMIT_ENABLED=false` to disable.

## Package layout

```
src/voice_toolbox/
├── models.py            # CheckResult, QualityReport, FeatureVector, Stimulus
├── stimuli.py           # versioned, immutable stimulus sets (v1, v2)
├── quality/checks.py    # sample rate, duration, clipping, SNR, voiced
│                        # frames, formant confidence, device change
├── features/
│   ├── catalog.py       # FeatureCatalog registry + extractor signature
│   ├── pitch.py         # F0 mean / SD
│   ├── formants.py      # F1-F3 on sustained vowels
│   ├── intensity.py     # mean intensity
│   ├── harmonicity.py   # HNR
│   ├── spectral.py      # spectral centroid (brightness proxy)
│   └── perturbation.py  # jitter / shimmer (numpy from pitch/amplitude)
└── pipeline.py          # load → check → extract → aggregate
```

## Design notes

- **Extractor signature:** extractors take `(parselmouth.Sound, params) ->
  float`. The pipeline loads audio once and shares the `Sound` across all
  extractors — loading is the expensive operation, and Parselmouth's
  algorithms are methods on `Sound`. See `features/catalog.py`.
- **Stimulus versioning:** stimuli are immutable and versioned. Changing a
  prompt requires a new version; never edit in place. See `stimuli.py`.
- **"Stimulus" is code-facing (issue #72):** "stimulus" is a
  speech/linguistics research term; in Pastel it means the entire bundle of
  metadata around a recording prompt (kind, prompt, text, features, version),
  not just an instance of recorded speech. There is no hard rule against ever
  showing the word, but as a rule we only use it in user-facing copy if we
  later write public-facing documentation about Pastel's technical workings.
  UI copy uses friendly terms: "practice prompt", "what you'll record",
  "vowel / sentence / passage".
- **Goal–stimulus coupling (issue #73):** each stimulus advertises the
  features it produces (`GET /stimuli` → `features`, resolved from the code
  registry via `match_stimulus`), and each goal component advertises the
  features it needs to score (`GET /goals` → `required_features`, resolved
  from the goal-type registry; `zone_target` resolves to `config["feature_id"]`).
  The frontend compares the two to compute which stimuli a user may use in a
  session — a stimulus is allowed if it produces **at least one** feature that
  any component of the user's goals requires (union overlap). A goal type
  declares the features it is *about* (e.g. `f0_target` declares both sustained
  and speech pitch), so a pitch goal user can practice sentences/passages
  (issue #72).
- **Quality outcomes:** each check returns PASS / FLAG / REJECT. REJECT stops
  the pipeline; FLAG proceeds with a caveat recorded on the report.
- **Provenance:** every `FeatureVector` records `extractor_version` and the
  params used, so results can be re-derived if extraction logic changes.