# Pastel Voice Toolbox — Product & Technical Specification

**Status:** Draft v0.1
**Date:** 2026-09-16
**Approach:** Spec-anchored development. This document is the single source of truth; implementation work is anchored to its sections.

---

## 1. Overview

### 1.1 Problem statement

Voice training is highly subjective. Learners struggle to know whether their practice is producing real change, and coaches lack objective, longitudinal evidence of progress. Meanwhile, acoustic analysis software (Praat/Parselmouth) can extract precise, well-researched measurements of vocal features — pitch, resonance (formants), intensity, and clarity — but these tools are research-grade and not approachable for most learners without specialized training.

**Thesis:** By tying specific acoustic measurements to a user's voice goals, and tracking them over time, we can make subjective voice training objectively measurable — without removing the human, subjective experience of voice.

### 1.2 Product vision

A web application where users:

1. Set voice goals (initially: gender-affirming voice goals).
2. Complete short, guided recording sessions (under 2 minutes).
3. Receive objective acoustic measurements tied to their goals.
4. Track progress over time via a composite dashboard that pairs objective trends with subjective self-ratings.

### 1.3 Target audience (v1)

**Primary:** People engaged in gender-affirming voice training (transfeminine, transmasculine, and non-binary voice work), self-directed or with a coach.

**Why this slice:** Resonance and pitch are the core of gendered voice perception; Praat-based acoustic protocols are standardized in clinical literature for this population; the subjective→objective mapping is well documented. Beyond pitch and resonance, other trackable dimensions include **volume emphasis** (stereotypically masculine) and **pitch variation** (stereotypically feminine) — both measurable from the fixed sentence (intensity mean/SD, F0 SD) and planned as goal components in later versions.

### 1.4 Long-term vision

Support a wide variety of voice goal types (singers, public speakers, accent modification, vocal health) via a **pluggable goal architecture**. v1 ships one vertical slice (gender-affirming voice) through the full stack, while the architecture is goal-agnostic from day one.

---

## 2. Goals & Non-Goals

### 2.1 v1 goals

- Offline analysis: record a session, then receive a detailed report.
- Target-based F0 tracking with user-set target range.
- Trend-based resonance (formant) tracking.
- Dual-track progress: objective acoustic trends + subjective self-ratings.
- Composite dashboard + per-session report.
- Privacy-first data handling (features always; raw audio opt-in only).

### 2.2 Explicit non-goals (v1)

- Real-time feedback (live pitch/resonance meter) — **major goal for later versions**, noted in §12.
- Mobile clients — later, as thin clients of the same API.
- Guided exercise content / coaching curriculum — measurement and tracking only.
- Full reading-passage protocol — later, as a goal-type extension.
- Multi-goal-type support — later, via the pluggable architecture.

---

## 3. Personas & User Journey

### 3.1 Primary personas

**Alex, 28, transfeminine.** Works with a voice coach monthly; practices daily at home. Wants to know: "Is my pitch actually staying in my target range? Is my resonance getting brighter? Am I making progress between coach sessions?" Comfortable with technology but not with acoustic jargon. Privacy-conscious about voice recordings.

**Jack, 41, transmasculine.** Studying to be a speech therapist; has been on testosterone replacement therapy for 2 years. Comfortable with acoustic jargon, but isn't tech-savvy. Privacy-conscious about voice recordings. Wants to know: "What exercises are best for working on resonance? What other techniques should I use to ensure my voice reads as masculine?" Many of the features Jack wants will be implemented in **later versions**.

**Harris, 22, non-binary.** Recently left a voice coach due to them not understanding their specific voice goals. Wants to know: "How can I cultivate an androgynous voice that's not obviously feminine or masculine? Should I aim for brighter or darker resonance?" Less concerned about recording privacy.

### 3.2 Core user journey

1. **Onboarding:** Guided goal wizard → first recording session (becomes baseline). **Account creation is not a hard barrier to trying the app** — a guest can complete a session and see a report without an account; an account is required only to save a baseline and track progress over time. (Feedback note: build the account framework first, then open guest options as appropriate.)
2. **Session flow:** Record sustained /a/ (×2–3 trials) → record /i/ (optional) → read one fixed sentence → brief self-rating.
3. **Report:** See per-session feature values, pitch contour, formant values, and how this session compares to baseline.
4. **Dashboard:** See composite progress: F0 gauge vs. target, resonance trend chart, dual-track overlay.
5. **Re-baseline:** Explicitly re-baseline after major voice changes (e.g., surgery, long break).

---

## 4. Domain Model

### 4.1 Core architectural principle: measurement layer vs. goal layer

The pluggability of goal types comes from a strict separation:

```
┌─────────────────────────────────────────────────────┐
│  MEASUREMENT LAYER (goal-agnostic)                  │
│  Audio → Feature Catalog: F0, F1-F4, intensity,     │
│  jitter, shimmer, HNR, LTAS, CPP, vibrato, VRP      │
└──────────────────────────┬──────────────────────────┘
                           │ raw feature values per session
┌──────────────────────────▼──────────────────────────┐
│  GOAL LAYER (pluggable)                             │
│  Goal Type = { inputs: [F0, F2...],                 │
│                progress: fn(features) → score }     │
│  e.g. GenderAffirmingVoiceGoal, PitchRangeGoal,     │
│       ResonanceGoal, ClarityGoal                    │
└─────────────────────────────────────────────────────┘
```

- **Feature Catalog:** a named registry of acoustic measures. Goals *reference* features; they never compute them.
- **Goal Type abstraction:** each goal type declares which features it needs and how it turns them into a progress score. New goal type = new plugin, not a rewrite.
- **Goal composition:** a user-facing `Goal` is composed of one or more `GoalComponent`s, each backed by a `GoalType` instance. The Goal's composition strategy defines how component scores combine into an overall progress score (see §4.4).
- **Goal-agnostic data model:** sessions store raw audio (opt-in) + extracted feature vectors. Progress is computed/derived, not stored in a goal-specific way.

### 4.2 Entities

| Entity | Description |
|---|---|
| `User` | Account, auth, privacy preferences |
| `Goal` | A user-facing objective (e.g., "androgynous voice") composed of one or more `GoalComponent`s; holds the composition strategy, baseline reference, and status |
| `GoalComponent` | One measurable dimension of a Goal, backed by a `GoalType` instance with its own config and weight (e.g., F0 zone target, resonance trend) |
| `GoalType` | Registry entry: `id`, `name`, `progress_shape` (`directional` / `zone` / `trend`), `required_features[]`, `progress_fn` (code reference), `config_schema` (JSON Schema) |
| `Stimulus` | Versioned, immutable recording prompt (e.g., "sustained /a/", "fixed sentence v1") |
| `Session` | One recording session: user, timestamp, stimulus set version, self-rating, status |
| `Recording` | One audio capture within a session: stimulus, audio file ref (if retained), quality flags |
| `FeatureVector` | Extracted acoustic features for a recording: JSONB `{feature_id: value}` + provenance (extractor version, params) |
| `SelfRating` | Subjective ratings captured per session (e.g., "how does your voice feel today?") |
| `Baseline` | The session against which progress is computed; re-baselinable |

### 4.3 Feature Catalog (v1)

| Feature ID | Description | Source |
|---|---|---|
| `f0_mean_sustained` | Mean F0 over sustained vowel | Parselmouth direct (`to_pitch_ac` + numpy) |
| `f0_mean_speech` | Mean F0 over fixed sentence | Parselmouth direct |
| `f0_sd_speech` | F0 standard deviation (variability) over sentence | Parselmouth direct |
| `f1_a`, `f2_a`, `f3_a` | Formants on sustained /a/ | Parselmouth direct (`to_formant_burg`) |
| `f1_i`, `f2_i`, `f3_i` | Formants on sustained /i/ (cross-check) | Parselmouth direct |
| `intensity_mean` | Mean intensity over sentence | Parselmouth direct (`to_intensity`) |
| `hnr_a` | Harmonics-to-noise ratio on /a/ | Parselmouth direct (`to_harmonicity_cc`) |
| `jitter_a`, `shimmer_a` | Perturbation measures on /a/ | `praat.call` bridge (not exposed as Python methods) |
| `spectral_centroid` | Spectral center of gravity (brightness proxy) | Parselmouth direct (`Spectrum.get_center_of_gravity`) |

**Spec note:** Each feature has a `source` field — `direct` (Python API) or `praat_call` (bridge via `parselmouth.praat.call`). Jitter/shimmer and pitch mean/SD require the `praat_call` bridge in Parselmouth 0.4.7.

### 4.4 Goal composition

A `Goal` is a user-facing objective composed of one or more `GoalComponent`s. Each component is an instance of a `GoalType` with its own config and weight. The Goal's **composition strategy** (data, not code) defines how component progress scores combine into the overall goal progress:

| Strategy | Behavior | Example |
|---|---|---|
| `weighted_sum` | Weighted average of component scores | Alex's "feminine voice": 0.6 × F0 target + 0.4 × resonance trend |
| `all_required` | Overall progress only advances if all components move | Harris's "androgynous voice": F0 AND resonance AND variability must all converge |
| `any` | Progress if any component moves | Exploration mode: "try anything, see what changes" |
| `custom` | Named composition function, registered like GoalTypes | Future composite goals |

**Progress shapes** (on `GoalType`):

| Shape | Meaning | Example |
|---|---|---|
| `directional` | Move toward a target (raise/lower) | Alex's pitch target |
| `zone` | Converge to / stay within a range | **Harris's androgyny** — the goal is a perceptual middle, not a max |
| `trend` | Direction of change over time | Resonance brightness |

A simple goal (e.g., "raise pitch") is a Goal with a single component. A composite goal (e.g., "androgynous voice") is a Goal with multiple components and a composition strategy. This keeps the GoalType plugin abstraction intact while supporting both simple and composite user objectives.

---

## 5. Acoustic Analysis Protocol

### 5.1 Stimulus set (v1) — versioned and immutable

| Stimulus | Duration | Extracted features |
|---|---|---|
| Sustained /a/ (×2–3 trials) | 3–5 s each | F1, F2, F3, F0, jitter, shimmer, HNR |
| Sustained /i/ (optional) | 3–5 s | F2/F3 cross-check |
| One fixed sentence | 5–8 s | F0 mean, F0 SD, intensity |

**Total session: under 2 minutes.**

**Hard requirement:** The stimulus set is a **versioned, immutable asset**. The same sentence every time is what makes longitudinal comparison valid. Changing a stimulus requires a new version; sessions record which version they used.

**Versioning mechanics:** each stimulus set release gets a monotonically increasing version number (e.g., `v1`, `v2`). The `Stimulus` entity (§4.2) carries the version; a session records the stimulus set version it used. Old versions remain queryable so historical sessions stay comparable. Changing any stimulus text or prompt requires a new version — never an in-place edit.

### 5.2 Rationale

- **Sustained vowels** give the most reproducible formant extraction (stable vocal tract, no coarticulation) — essential for detecting real change over time with low measurement noise.
- **A short fixed sentence** captures real-speech F0, variability, and intensity — the strongest perceptual correlates — at a fraction of the variance of a full reading passage.
- **Clinical precedent:** mirrors the CAPE-V protocol shape (sustained vowels + standardized sentence).
- **Reading passage (future):** a full reading passage may be valuable for measuring vocal endurance over longer connected speech; noted as a goal-type extension in §12.

### 5.3 Feature extraction pipeline

```
Recording (WAV) → Quality checks → Per-stimulus extraction → Aggregation → FeatureVector
```

1. **Quality checks** (reject or flag): sample rate ≥ 44.1 kHz; clipping detection; SNR check; sufficient voiced frames.
2. **Per-stimulus extraction:** run the Parselmouth analyses mapped in §4.3.
3. **Aggregation:** multiple trials per vowel → **median-aggregated** to suppress within-session variance.
4. **Provenance:** store extractor version + parameters with every FeatureVector (re-analysis must be possible if algorithms change).

### 5.4 Parselmouth API mapping (verified against 0.4.7 docs)

| Analysis | API |
|---|---|
| Pitch (F0) | `Sound.to_pitch_ac(time_step, pitch_floor, pitch_ceiling)` |
| Formants | `Sound.to_formant_burg(time_step, max_number_of_formants, maximum_formant, window_length, pre_emphasis_from)` |
| Intensity | `Sound.to_intensity(minimum_pitch, time_step, subtract_mean)` |
| HNR | `Sound.to_harmonicity_cc(time_step, minimum_pitch, silence_threshold, periods_per_window)` |
| Spectral centroid | `Sound.to_spectrum()` → `Spectrum.get_center_of_gravity()` |
| Jitter / shimmer | numpy from pitch/amplitude contours (see note below) |
| Pitch mean / SD | `pitch.selected_array["frequency"]` + numpy (voiced frames only) |

**Jitter/shimmer note:** the `praat.call` bridge was originally planned, but the required Praat command sequence (`To PointProcess (periodicity, cc)` → `Get jitter (local)`) is version-sensitive and failed against the bundled Praat 6.1.38. Implemented as direct numpy computations matching the clinical definitions: jitter = mean(\|ΔT\|)/mean(T) over voiced periods; shimmer = mean(\|ΔA\|)/mean(A) over voiced frame RMS. See M1 ticket §5.4.

### 5.5 Measurement reliability guardrails

- Fixed, versioned stimulus set (immutable once released).
- Minimum recording quality checks before analysis is accepted.
- Multiple trials per vowel, median-aggregated.
- **Microphone calibration note:** absolute formant values vary by microphone. The primary signal is **relative change over time**; the app recommends "same device for consistent tracking" and should surface this in the UI.
- **Microphone switch handling:** if a user switches devices, the app should detect/flag the change (device fingerprint on upload) and recommend re-baselining. Relative trends within a device remain valid; cross-device comparisons are labeled as less reliable. (See §6.3 and §10.3.)

---

## 6. Progress & Scoring Model

### 6.1 Hybrid model

Progress is computed per `GoalComponent` (each backed by a `GoalType` with a `progress_shape`), then combined by the Goal's composition strategy (§4.4):

- **F0: target-based (`directional`).** User sets a target F0 range (via guided wizard, §10.2). Component progress = distance-to-target over time.
- **Resonance: trend-based (`trend`).** Formants are vowel-dependent and harder to target absolutely. Component progress = direction of change in F1/F2/F3 over time, presented as trends.
- **Balance goals (`zone`).** Converge to a perceptual middle — e.g., mid-range F0 with specific formant relationships. Component progress = proximity to the zone, not maximization. This is useful for androgynous voice goals (see Harris's persona in 3.1).
- **Volume & pitch variation.** Stereotypically masculine speech emphasizes volume; stereotypically feminine speech emphasizes pitch variation. Both are trackable: intensity mean/SD and F0 SD over the fixed sentence. (Feedback note: add as goal components in a later version; the Feature Catalog already supports the inputs.)
- **Composite dashboard** combines component scores via the Goal's composition strategy, plus the dual-track subjective overlay.

### 6.2 Dual-track (subjective anchoring)

Each session includes a brief self-rating (e.g., "how does your voice feel/sound today?" on a scale). The dashboard shows objective trends alongside subjective trends, letting users see the correlation between acoustic change and lived experience. This validates the objective measures and honors the subjectivity of voice.

### 6.3 Baseline

- **First completed session = baseline** (no special "baseline session" required).
- User can **re-baseline** at any time (e.g., after voice change, surgery, long break).
- Progress is always computed relative to the current baseline.
- **Microphone/device switch:** absolute values are device-dependent. If a user switches devices, the app should flag the change and recommend re-baselining; relative trends within a device remain valid. (See §5.5 and §10.3.)

---

## 7. API Design

### 7.1 Endpoints (v1)

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Authenticate (JWT) |
| GET | `/goals` | List user's goals |
| POST | `/goals` | Create goal (via wizard payload: components + composition strategy) |
| GET | `/goals/{id}` | Goal detail + progress |
| POST | `/goals/{id}/components` | Add a GoalComponent to a goal |
| PATCH | `/goals/{id}/components/{cid}` | Update component config / weight |
| DELETE | `/goals/{id}/components/{cid}` | Remove a component |
| POST | `/goals/{id}/baseline` | Re-baseline |
| GET | `/stimuli` | List current stimulus set (versioned) |
| POST | `/sessions` | Create session (records stimulus set version) |
| POST | `/sessions/{id}/recordings` | Upload recording (WAV) |
| POST | `/sessions/{id}/ratings` | Submit self-ratings |
| POST | `/sessions/{id}/analyze` | Trigger analysis (async) |
| GET | `/sessions/{id}` | Session detail + report |
| GET | `/sessions/{id}/report` | Per-session report (features, pitch contour, formants) |
| GET | `/dashboard` | Composite progress data (F0 gauge, resonance trends, dual-track) |
| DELETE | `/recordings/{id}` | Delete raw audio (deletable-by-design) |

### 7.2 Analysis flow (async)

1. Client uploads recordings → `POST /sessions/{id}/recordings`.
2. Client submits ratings → `POST /sessions/{id}/ratings`.
3. Client triggers → `POST /sessions/{id}/analyze` → enqueues analysis job.
4. Worker: quality checks → extraction → aggregation → FeatureVector → progress computation.
5. Client polls `GET /sessions/{id}` until status = `analyzed`.

**Polling vs. WebSockets:** polling is the v1 choice — simple, stateless, and perfectly adequate at v1 scale. A WebSocket endpoint (`/ws/sessions/{id}/status`) is a viable later enhancement for instant status pushes; pros are lower latency and no polling overhead, cons are connection management and reconnection logic. The spec treats this as a contained change behind the status-check seam.

---

## 8. Data Model & Storage

### 8.1 Database: PostgreSQL

- **Feature vectors:** JSONB `{feature_id: value}` — goal-agnostic, no migrations for new features.
- **Goal configs:** JSON — new goal types are data, not schema.
- **Relational integrity:** users, goals, sessions, recordings, baselines.

### 8.2 Audio storage

- **Raw audio: opt-in only.** Stored encrypted (S3-compatible object storage — DO Spaces from M7).
- **Deletable-by-design:** every recording has a delete path; deletion removes the object and its references.
- **Undo-friendly deletion:** when a user deletes raw audio, offer a grace period (e.g., 10–15 minutes) during which deletion can be undone, rather than an immediate irreversible delete. Never use a warning when an undo is possible. (Feedback note: not needed for MVP, but designed in from the start.)
- **Features always stored** (they are the product); raw audio is a convenience.

### 8.3 Schema sketch

```
users(id, email, password_hash, created_at)
goals(id, user_id, name, composition JSONB, baseline_session_id, status, created_at)
goal_components(id, goal_id, goal_type, config JSONB, weight, created_at)
goal_types(id, name, progress_shape, required_features JSONB, config_schema JSONB)
stimuli(id, version, kind, prompt_text, created_at)
sessions(id, user_id, stimulus_set_version, self_rating JSONB, status, created_at)
recordings(id, session_id, stimulus_id, audio_ref, quality_flags JSONB, created_at)
feature_vectors(id, recording_id, features JSONB, extractor_version, params JSONB, created_at)
```

**Entity relationship sketch:**

```
User 1───* Goal 1───* GoalComponent *───1 GoalType
User 1───* Session *───1 Stimulus (versioned)
Session 1───* Recording 1───1 FeatureVector
Goal *───1 Baseline (references a Session)
```

---

## 9. Privacy & Security

- **Voice recordings are biometric data.** Treat with the highest care.
- **Features always, raw audio opt-in only** — encrypted, user-controlled retention, deletable-by-design.
- **Self-hosted auth** (argon2 password hashing, short-lived JWTs) — no third-party identity flow, minimizing data exposure for a sensitive population.
- **Consent:** explicit opt-in for raw audio storage at session time; clear, plain-language privacy explanation.
- **Retention:** user-controlled deletion; account deletion removes all data including audio.
- **Encryption at rest** for audio objects; TLS in transit.

---

## 10. Frontend Design

### 10.1 Stack

React + TypeScript (Vite). Web Audio API / MediaRecorder for recording. Recharts or Chart.js for trends.

### 10.2 Screens

| Screen | Contents |
|---|---|
| Onboarding | Account creation, privacy consent, goal wizard |
| Goal wizard | Direction picker (raise pitch / brighten resonance / balance / both) → wizard builds GoalComponents from the choice → suggested target F0 range from published references → adjustable → confirm composition strategy |
| Session flow | Guided recording: /a/ ×2–3, /i/ (optional), fixed sentence; quality feedback; self-rating |
| Session report | Per-session feature values, pitch contour, formant values per vowel, comparison to baseline |
| Dashboard | F0 gauge vs. target range; resonance trend chart (F1/F2/F3 over time); dual-track overlay (objective vs. subjective); re-baseline control |

### 10.3 UX principles

- No acoustic jargon without plain-language explanation.
- "Same device recommended" guidance for consistent tracking.
- **Device switch:** minimize disruption by making re-baselining easy and by labeling which device each session was recorded on, so users understand why values may shift.
- Progress framing is supportive, not judgmental; the app measures, it does not grade the person.

---

## 11. Architecture & Tech Stack

### 11.1 Stack summary

| Layer | Choice |
|---|---|
| Backend | Python 3.11+, FastAPI, Parselmouth 0.4.x, NumPy, SQLAlchemy |
| Database | PostgreSQL (JSONB for features/goal configs) |
| Frontend | React + TypeScript (Vite) |
| Auth | Self-hosted email/password, argon2, JWT |
| Audio storage | S3-compatible object storage (DO Spaces in v1), encrypted |
| Deployment | DigitalOcean App Platform (web/nginx + API + RQ worker + Postgres + Valkey + Spaces) |

### 11.2 Worker/queue

Parselmouth analysis is CPU-bound and single-threaded. Analysis runs in a **worker**, not inline in the request handler. v1: FastAPI `BackgroundTasks` or a simple in-process worker pool. **The queue interface is a seam** — swapping to Celery/RQ later is a contained change.

### 11.3 Audio upload pattern (v1)

**Upload-to-backend-then-analyze:** browser uploads audio → backend stores temporarily → worker analyzes → features stored → raw audio deleted (or kept if opted in). Simple and sufficient for v1 sessions. **Scale path:** presigned-URL direct-to-storage (noted, not built in v1).

**Audio format:** WAV is large (~10–20 MB per 2-minute session). Use **FLAC (lossless compressed)** for storage and upload — roughly half the size with no quality loss, and Parselmouth reads FLAC natively. Reconsider only if a specific analysis step requires WAV.

### 11.4 Scaling path

- Analysis workers scale horizontally behind the queue.
- Audio uploads move to presigned URLs.
- Mobile clients consume the same API.

---

## 12. Future Extensions

| Extension | Notes |
|---|---|
| **Real-time feedback** | Major goal for later versions. Live pitch/resonance meter during practice. Requires low-latency audio streaming, continuous feature extraction, careful UX. Architecture note: treat as a separate feature from offline analysis. |
| **Mobile clients** | Thin clients of the same API; Parselmouth cannot run natively on iOS/Android. |
| **Additional goal types** | Singers (formant tuning, singer's formant ~3 kHz, vibrato), public speaking (projection, stability), accent modification, vocal health. Each is a GoalType plugin. |
| **Full reading passage** | Goal-type extension; more variance, more ecological validity. |
| **Coach/clinical view** | Shareable reports for coaches. |

---

## 13. Implementation Milestones (Vertical Slice)

1. **M1 — Analysis core:** Parselmouth extraction pipeline (quality checks, per-stimulus extraction, aggregation) with unit tests on synthetic/known audio. No UI.
2. **M2 — Backend API:** Auth, goals, sessions, recordings, analysis job, reports, dashboard endpoints. PostgreSQL schema.
3. **M3 — Frontend recording flow:** Onboarding, goal wizard, session flow with recording + self-rating.
4. **M4 — Frontend reporting:** Session report + composite dashboard (F0 gauge, resonance trends, dual-track).
5. **M5 — Privacy & hardening:** Audio opt-in flow, encryption, deletion paths, consent UX.
6. **M6 — Rebranding:** Brand foundation (tokens, typography, logo/favicon), marketing-copy pass from an owner-written copy catalog, and branding assets (title, meta description, OG tags). Appearance is a pass over the existing screens — theme tokens re-skin the app without a layout redesign; marketing copy is hand-written by the owner and drops into the copy catalog.
7. **M7 — Deployment:** Production launch on DigitalOcean App Platform (managed container host): containerized backend + frontend (nginx), S3-compatible audio storage (DO Spaces) behind the `StorageBackend` seam, Alembic migrations, CI (tests on push, deploy on `v*` tags via DO Container Registry), analysis worker extraction (minimal queue interface, RQ + DO Valkey [Redis-compatible], with a startup recovery sweep as defense-in-depth), and production config/secrets. See [`plans/m7-deployment.md`](plans/m7-deployment.md).

Each milestone is independently verifiable; the vertical slice is complete at M4 (user can set a goal, record, and see progress).

---

## 14. Open Questions (to resolve during implementation)

- Fixed sentence text: offer a small set of phonetically balanced sentences so users can choose one that feels comfortable; each is versioned (§5.1).
- Published reference ranges for target F0 suggestions and starting goal recommendations (source citations needed).
- Self-rating scale design (validated instrument vs. simple Likert).
- Whether /i/ is required or optional in v1.
- Formant ceiling settings for transmasculine vs. transfeminine users (maximum_formant parameter).
- Device fingerprinting approach for detecting microphone switches (§5.5).
- Guest-mode scope: which features are available without an account (§3.2).