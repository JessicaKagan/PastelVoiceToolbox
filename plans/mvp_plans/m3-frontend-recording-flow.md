# M3 Ticket — Frontend Recording Flow (Onboarding, Goal Wizard, Session Flow)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §3.2 (User Journey), §10 (Frontend Design)
**Depends on:** M1 (analysis core), M2 (backend API) — both complete, 73 tests passing
**Milestone:** M3 of 6 (vertical slice complete at M4)

---

## 1. Summary

Build the **frontend recording flow**: the React + TypeScript web app covering onboarding (account creation + privacy consent), the goal wizard, and the guided session recording flow (audio capture, upload, self-rating). This is the first milestone that touches the browser and connects to the M2 backend.

**The report and dashboard screens are M4** — M3 ends at "session analyzed."

---

## 2. Scope

### 2.1 In scope

- React + TypeScript (Vite) frontend scaffold
- Auth: register/login screens, JWT in localStorage, authenticated API client
- Onboarding: account creation, privacy consent, goal wizard
- Goal wizard: direction picker → one Goal with components → confirm
- Session flow: mic permission gate → per-trial record/upload → client-side basics → self-rating → trigger analysis
- Backend additions: `GET /stimuli`, `/api` route prefix, WAV→FLAC transcode on upload
- Tests: frontend unit tests (Vitest) for the wizard, session flow, and API client

### 2.2 Out of scope (later milestones)

- Session report screen (M4)
- Dashboard screen (M4)
- Charting (Recharts/Chart.js — M4)
- Direct goal editing / goal management screen (M4)
- Guest mode without account (spec §3.2)
- httpOnly cookie auth (M5 hardening)
- Raw-audio opt-in / retention UX (M5)
- Real-time analysis (future)

---

## 3. Deviations from the master spec (decided 2026-09-28)

| Spec reference | Spec says | M3 does | Rationale |
|---|---|---|---|
| §10.1 | "Web Audio API / MediaRecorder" | **Web Audio API + JS WAV encoding** | MediaRecorder produces lossy Opus; Parselmouth's Opus support is uncertain. WAV keeps the measurement chain lossless and matches the M1 pipeline |
| §11.3 | "FLAC for storage and upload" | **WAV upload, backend transcodes to FLAC for storage** | FLAC encoding in the browser is immature; the backend (Parselmouth) saves FLAC natively, preserving the storage savings |
| §9 | (implicit) | **JWT in localStorage** for v1 | Simple, first-party code, no injection surface; httpOnly cookie noted as M5 hardening |
| §10.2 | Wizard offers "balance" | **No balance option in v1** | The `zone` shape has no v1 goal type; the wizard only offers what the goal layer can compute |
| §10.2 | Wizard "suggested target F0 range" | **Placeholder ranges** | Published reference ranges are an open question (§14); placeholders are adjustable in-wizard |
| §7.1 | `GET /stimuli` endpoint | **Added to backend** | Was in the spec but missed in M2; the frontend needs it to discover stimulus IDs |

---

## 4. Backend additions (small, bundled into M3)

### 4.1 `GET /stimuli`

Read-only, auth-protected endpoint returning the seeded stimulus set:

```json
GET /api/stimuli
→ [{"id": 1, "kind": "vowel", "prompt_text": "Sustain /a/", "version": 1}, ...]
```

The frontend uses this to render the session flow (which prompts, in which order) and to upload with correct `stimulus_id`s. **Never hardcode stimulus IDs in the frontend** — they depend on DB seeding order.

### 4.2 `/api` route prefix

All backend routes move under `/api` (e.g., `/api/auth/register`, `/api/goals`). This matches the Vite proxy path and the conventional API shape. Update the M2 tests accordingly.

### 4.3 WAV → FLAC transcode on upload

When a recording is uploaded, the backend transcodes the WAV to FLAC before storing (Parselmouth `SoundFileFormat.FLAC`). The `audio_ref` points at the FLAC. The analysis worker reads FLAC natively (M1 pipeline supports it).

---

## 5. Package structure

```
frontend/
├── package.json
├── vite.config.ts          # proxy /api → http://localhost:8000
├── tsconfig.json
├── index.html
├── src/
│   ├── main.tsx            # app entry, router
│   ├── api/
│   │   ├── client.ts       # TanStack Query client: base URL, JWT header, error handling
│   │   ├── auth.ts         # register/login mutations
│   │   ├── goals.ts        # goal queries/mutations
│   │   └── sessions.ts     # session + upload + analyze mutations
│   ├── audio/
│   │   ├── capture.ts      # Web Audio API capture (AudioContext)
│   │   └── wav.ts          # PCM → WAV encoder
│   ├── auth/
│   │   ├── token.ts        # localStorage get/set/clear
│   │   ├── AuthContext.tsx # React context: token, current user
│   │   ├── LoginScreen.tsx
│   │   └── RegisterScreen.tsx
│   ├── onboarding/
│   │   ├── ConsentScreen.tsx
│   │   └── GoalWizard.tsx
│   ├── session/
│   │   ├── SessionFlow.tsx # guided recording sequence
│   │   └── SelfRating.tsx  # Likert 1–7
│   └── components/         # shadcn/ui components + custom (buttons, cards, forms)
└── tests/                  # Vitest unit tests
```

**Dependencies:** `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod`, `shadcn/ui` (Tailwind + Radix primitives). Dev: `vite`, `typescript`, `vitest`, `@testing-library/react`, `eslint`, `prettier`.

---

## 5.5 Frontend tech stack (decided 2026-09-29)

| Concern | Choice | Notes |
|---|---|---|
| Styling / components | **shadcn/ui** (Tailwind + Radix primitives) | Accessible primitives, fast to start, not opinionated about the overall look |
| Forms | **React Hook Form** | The React standard; integrates with shadcn/ui form primitives |
| Validation | **Zod** | TS-first schemas; the same schema validates API responses |
| HTTP / server state | **TanStack Query** | Adopted early for consistency; queries/mutations from the start |
| Client state | **React context + hooks** | Small client state (token, session, wizard step); Zustand noted as the M4 upgrade if the dashboard outgrows it |
| Linting / formatting | **ESLint + Prettier** | Standard TS/React configs; run in CI and on save |
| Charts (M4 note) | **Recharts** | Declarative, React-native; fits the F0 gauge + resonance trends; confirmed in the M4 ticket |

---

## 6. Dev setup

- **Vite dev server** on port 5173, proxying `/api/*` → `http://localhost:8000` (matches production topology where a reverse proxy does the same).
- **Backend** runs on port 8000 (`uvicorn voice_toolbox.api.app:app`).
- **No CORS config** — the proxy makes the browser see one origin.
- The `/api` prefix (backend §4.2) makes the proxy path clean.

---

## 7. Auth + onboarding flow

1. **Register screen** → `POST /api/auth/register` → JWT → store in localStorage.
2. **Login screen** → `POST /api/auth/login` → JWT → store in localStorage.
3. **Consent screen** → plain-language privacy explanation (spec §9). The raw-audio opt-in toggle is M5; M3 shows the consent text and records acceptance.
4. **Goal wizard** (next section).
5. **First session** → becomes baseline (spec §6.3).

**API client** (`api/client.ts`): a fetch wrapper that attaches `Authorization: Bearer <jwt>` from localStorage, parses JSON, and surfaces errors. All API calls go through it.

---

## 8. Goal wizard

**Always creates exactly one Goal** (M3 decision). The direction picker determines the components:

| Selection | Goal components | Composition |
|---|---|---|
| Raise pitch | `f0_target` (suggested range, adjustable) | weighted_sum |
| Brighten resonance | `resonance_trend` | weighted_sum |
| Both | `f0_target` + `resonance_trend` | weighted_sum |

**Flow:** direction picker → suggested F0 range (placeholder, adjustable) → confirm → `POST /api/goals` with the components.

**Constraints:**
- No "balance" option (no v1 zone goal type).
- F0 ranges are placeholders pending §14 reference data; the user can adjust them.
- The wizard is the M3 goal-creation path; direct component editing is M4.

---

## 9. Session recording flow

```
1. Request mic access (permission gate; graceful denial path)
2. Fetch stimulus set (GET /api/stimuli)
3. For each trial in the stimulus set:
   a. Show prompt ("Sustain /a/ — trial 1 of 3")
   b. Record (Web Audio API) → stop
   c. Encode WAV (JS) → client-side basics (duration ≥ min, not silent)
   d. Upload (POST /api/sessions/{id}/recordings?stimulus_id=...)
   e. Next trial
4. Self-rating (Likert 1–7) → POST /api/sessions/{id}/ratings
5. Trigger analysis (POST /api/sessions/{id}/analyze)
6. "Analyzing…" → done (report is M4)
```

**Key points:**
- **Each trial is a separate upload** — the backend expects one recording per stimulus trial.
- **Client-side checks are basic only** (duration, silence). The authoritative quality assessment is server-side (M4 report).
- **The frontend guides and captures; the backend measures.**

---

## 10. Test plan

| Area | Approach |
|---|---|
| WAV encoder | encode known PCM → verify RIFF header + sample bytes |
| API client | mock fetch → verify JWT header, error handling |
| Goal wizard | direction → expected components; "both" → two components, one goal |
| Session flow | mock capture/upload → verify per-trial sequence, self-rating, analyze trigger |
| Auth | register/login → token stored; logout → token cleared |
| Backend additions | `GET /stimuli` returns seeded set; `/api` prefix works; WAV→FLAC transcode produces valid FLAC |

**Frontend tests:** Vitest + Testing Library. **Backend additions:** pytest (extend M2 suite).

---

## 11. Definition of done

- [ ] Frontend scaffold boots (Vite dev server, proxy to backend)
- [ ] Register/login screens work; JWT stored in localStorage; API client attaches it
- [ ] Consent screen shows privacy text
- [ ] Goal wizard creates one Goal with correct components (raise/brighten/both)
- [ ] Session flow: mic gate → per-trial record/encode/upload → self-rating → analyze
- [ ] Backend: `GET /stimuli` added; routes under `/api`; WAV→FLAC transcode on upload
- [ ] Frontend unit tests pass (Vitest)
- [ ] Backend test suite still passes (73 + new additions)
- [ ] `frontend/README.md` with run instructions

---

## 12. Decisions (resolved 2026-09-29)

- **F0 reference ranges:** **180–220 Hz placeholder** for the "raise pitch" direction, clearly labeled as adjustable and not clinically validated. **Revisit in a later milestone** when spec §14 published references are resolved.
- **Privacy UX — layered approach:** onboarding shows a **high-level privacy summary** ("here's what happens with your voice data"); each specific consent appears **contextually when relevant** — mic permission before recording, feature-storage explanation at analysis, raw-audio opt-in at session time (M5). This is the standard layered-notice pattern; it avoids onboarding overload while ensuring no surprise later.
- **Trial count defaults:** **×3 /a/ trials always** — median of 3 is more robust than 2, and protocol consistency across sessions matters more than the small friction of one extra trial.
- **Self-rating scale labels:** Likert 1–7 with **comfort anchors** (1 = "very uncomfortable" ↔ 7 = "very comfortable"), matching the felt "how does your voice feel today?" question. **Goal-alignment anchors noted as a potential expansion** for later versions when users have a clearer sense of their target.
- **WAV encoder library:** **hand-rolled ~40-line encoder** — zero deps, fully understood, trivially testable (verify RIFF header + sample bytes). A dependency is a maintenance surface for something simple.
- **Consent acceptance storage:** a **nullable `consent_accepted_at` timestamp on the `users` row** — sufficient for v1 (single static consent text). A **versioned consent table is the M5 upgrade** when the consent text changes (alongside the raw-audio opt-in).