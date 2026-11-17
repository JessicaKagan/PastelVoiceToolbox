# Pastel Voice Toolbox

Pastel is _your_ voice toolbox that lets you call the shots. Choose your goals and start tracking your practice today!

Voice training is highly subjective. Too many apps have the same design mistake - they try to label your voice without actually understanding your goals. 

For instance:
* Pop singers need different approaches to handling breath, resonance, vocal strain than Western classical singers (or Chinese opera, Bulgarian folk, etc)
* Trans folks trying to modify how their voice is gendered deserve better analytics than to be told their voice is X% female/Y% male based on their average pitch

Pastel focuses primarily on audio analytics - it's built on [Praat](http://www.praat.org), which is a research-grade speech analysis tool that's been in steady development since the 1990s. Everything else is up to the user; you can choose which goals to work on and track how you feel about your voice.

## Status

Pastel is still in *alpha*. The `plans` directory contains a broad outline of how the initial vertical slice (which focuses on transfeminine voice training) was developed. Many core app features are still in development.

See the [spec](plans/voice-toolbox-spec.md) §13 for the milestone plan.

## Backlog & planning

Backlog and planning are tracked in **GitHub Issues + Projects**
([project 3](https://github.com/users/JessicaKagan/projects/3)): every deferred
item is an issue with an `area:*` label, Priority (P0–P3) and Size (1/2–20)
fields, and a board Status. The former [`plans/backlog.md`](plans/backlog.md)
is archived (no longer updated); per-milestone specs in `plans/` remain the
source of truth for implementation.

## Architecture at a glance

As of 10/20/2026, Pastel is a web app deployed to **DigitalOcean App Platform** (and runnable locally for development), with the following layers:
* [Praat](http://www.praat.org) / [Parselmouth](https://parselmouth.readthedocs.io/) for audio analysis; Parselmouth is a Python wrapper for Praat.
* A **Uvicorn** web server, using **FastAPI** for frontend/backend communication and a **Postgres** database.
* A frontend built on a standard **Typescript**/**React**/**Tailwind** stack.

A few notes about the app structure follow.

```
┌─────────────────────────────────────────────────────┐
│  MEASUREMENT LAYER (goal-agnostic)                  │
│  Audio → Feature Catalog: F0, F1-F4, intensity,     │
│  jitter, shimmer, HNR, spectral centroid            │
└──────────────────────────┬──────────────────────────┘
                           │ raw feature values per session
┌──────────────────────────▼──────────────────────────┐
│  GOAL LAYER (pluggable)                             │
│  Goal = GoalComponents → GoalTypes                  │
│  progress: fn(features) → score                     │
└─────────────────────────────────────────────────────┘
```

- **Measurement layer** (`backend/src/voice_toolbox/`): extracts acoustic features from audio recordings. Goal-agnostic.
- **Goal layer**: user-facing goals composed of goal components, each backed by a goal type. Pluggable.
- **Web app**: browser recording → API → analysis → dashboard.

## Repository layout

```
voice-toolbox/
├── README.md                ← you are here
├── backend/                 ← Python analysis core + API (M1: analysis core only)
│   └── README.md            ← backend install/run/test/migration instructions
├── frontend/                ← web app (M3+)
├── e2e/                     ← end-to-end smoke check
├── infra/                   ← Docker Compose (dev), DO App Platform spec, CI workflows
└── plans/                   ← spec + milestone tickets
    ├── voice-toolbox-spec.md
    ├── m1…m7-*.md           ← per-milestone tickets
    └── backlog.md
```

## Quickstart

To install everything, first make sure your OS has the following:
* Python 3.11+ (developed on 3.14).
* Docker Engine (+ CLI/desktop for your orchestration needs)
* Node 24

Then run these command bundles.
```bash
# from the repository root
pip install -e backend/
cd backend && pytest
```
```bash
# from the repository root
docker compose -f infra/docker-compose.yml up -d
```
```bash
# from the repository root
cd frontend
npm install
```

See the following READMEs for more details:
* [Frontend](frontend/README.md)
* [Backend](backend/README.md)
* [E2E Testing](e2e/README.md)
* [Deployment](infra/README.md)

## Deployment (M7)

Pastel deploys to **DigitalOcean App Platform**. See
[`plans/m7-deployment.md`](plans/m7-deployment.md) for the full spec and
[`infra/app-spec.yml`](infra/app-spec.yml) for the blueprint (web/nginx + API +
RQ worker + managed Postgres/Redis + DO Spaces).

**Release process (deliberately tag-only):**

```text
1. Bump the version in backend/pyproject.toml
2. Commit + push to main (CI runs tests on every push)
3. Tag the release:  git tag v0.1.0 && git push origin v0.1.0
4. The release workflow builds both images, pushes them to DO Container
   Registry, and updates the App Platform app
```

- **Emergency hotfixes are releases too** — branch off the release tag, fix,
  bump the patch version, tag. There is no deploy-on-main.
- The release workflow **fails fast if the tag doesn't match the app version**.
- First deploy requires the owner to provision: DO App Platform app, Spaces
  bucket, and the secrets in `infra/app-spec.yml` (S3 keys, JWT secret,
  encryption key) — see the M7 ticket's definition of done.

**Local audio storage note:** in development (and tests) audio is stored on the
local filesystem under `backend/data/audio` with the `local` storage backend.
Production uses DO Spaces (`storage_backend=s3`). Both backends implement the
same contract — see [`backend/README.md`](backend/README.md).

## AI Disclosure
As of 09/21/2026, this is an agentic codebase. This repo contains lots of code and spec-work generated by Deepseek V4 (Flash). More details as this project continues; in the mean time, check out the [agents](AGENTS.md) file if you're looking to contribute AI-assisted development to Pastel.