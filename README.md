# Voice Toolbox

Objective, longitudinal voice training — tying acoustic measurements to a user's voice goals.

Voice training is highly subjective. Voice Toolbox makes it measurable by pairing **acoustic analysis** (via [Praat](http://www.praat.org) / [Parselmouth](https://parselmouth.readthedocs.io/)) with **user-set goals**, tracking progress over time without removing the human, subjective experience of voice.

## Architecture at a glance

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
- **Goal layer** (later milestones): user-facing goals composed of goal components, each backed by a goal type. Pluggable.
- **Web app** (later milestones): browser recording → API → analysis → dashboard.

## Repository layout

```
voice-toolbox/
├── README.md                ← you are here
├── backend/                 ← Python analysis core + API (M1: analysis core only)
│   └── README.md            ← backend install/run/test instructions
├── frontend/                ← web app (later milestones)
├── infra/                   ← Docker Compose, CI (later milestones)
└── plans/                   ← spec + milestone tickets
    ├── voice-toolbox-spec.md
    ├── voice-toolbox-spec-feedback.md
    └── m1-analysis-core.md
```

## Quickstart (M1 — analysis core)

Requires Python 3.11+ (developed on 3.14).

```bash
# from the repository root
pip install -e backend/
cd backend && pytest
```

> **Note:** the Parselmouth package on PyPI is named **`praat-parselmouth`** — the plain `parselmouth` name is an unrelated Google Ads library. Install with `pip install praat-parselmouth`.

## Documentation

- [Product & technical specification](plans/voice-toolbox-spec.md)
- [M1 ticket — analysis core](plans/m1-analysis-core.md)

## Status

**M1 in progress** — analysis core (feature extraction pipeline). No UI, no API, no database yet. See the [spec](plans/voice-toolbox-spec.md) §13 for the milestone plan.