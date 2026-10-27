# M4 Ticket — Frontend Reporting (Session Report, Dashboard, Goal Management)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §6 (Progress Model), §7.1 (API), §10 (Frontend Design)
**Depends on:** M1–M3 complete (backend API + analysis flow + frontend recording flow)
**Milestone:** M4 of 6 (vertical slice complete at M4)

---

## 1. Summary

Build the **reporting layer**: the session report screen, the composite dashboard (F0 gauge, resonance trends, dual-track overlay), and the goal management screen. This is the milestone where the user sees the product's core promise — objective acoustic measurements tied to their goals, alongside their subjective experience. Also includes the 401 session-expiry UX (M4 candidate from the backlog).

---

## 2. Scope

### 2.1 In scope

- **Backend additions:**
  - `GET /dashboard/trends` — per-session aggregated features for the time series (F0 gauge + resonance trends)
  - `GET /sessions/{id}/contour` — per-frame F0 contour from the stored FLAC (on-demand extraction)
  - Direction-aware scoring for `resonance_trend` (direction config on the goal type)
- **Frontend:**
  - Session report screen (features, quality, baseline comparison, pitch contour chart)
  - Dashboard screen (F0 gauge vs. target, resonance trends, dual-track overlay, re-baseline control)
  - Goal management screen (view/edit components, weights, F0 range, direction; re-baseline)
  - Recharts (charting library, confirmed M3 §5.5)
  - 401 session-expiry UX (clear token → redirect to login with message)
- Tests: backend (pytest) + frontend (Vitest)

### 2.2 Out of scope (later milestones)

- Real-time feedback (future)
- Raw-audio opt-in / retention UX (M5)
- httpOnly cookie auth / refresh tokens (M5)
- Guest mode (spec §3.2)
- Directional resonance targets beyond the v1 `resonance_trend` direction config (post-MVP)
- Additional goal types (post-MVP)

---

## 3. Deviations from the master spec (decided 2026-10-06)

| Spec reference | Spec says | M4 does | Rationale |
|---|---|---|---|
| §10 report | "pitch contour" | **Backend contour endpoint + Recharts line chart** | Contours need per-frame F0, which isn't stored; extract on demand from the stored FLAC |
| §10 dashboard | "resonance trend chart" | **Direction-aware scoring added** | The v1 trend shape is magnitude-only (can't tell "brighter" from "darker"); M4 adds a direction config so the goal score reflects the user's intent |
| §7.1 `/dashboard` | "composite progress data" | **Split: `/dashboard` (summary) + `/dashboard/trends` (time series)** | Scoped invalidation — after a new session, only the trends key refetches (TanStack Query); the F0 gauge combines goal config (dashboard) + F0 series (trends) |
| §9.4 report | "comparison to baseline (delta per feature)" | **Frontend computes it** | The baseline is per-goal; the frontend fetches the baseline session's report and computes deltas client-side — no backend change |
| §10 dashboard | "re-baseline control" | **Included** | Backend `POST /goals/{id}/baseline` already exists |

---

## 4. Backend additions

### 4.1 `GET /dashboard/trends`

Per-session aggregated features for analyzed sessions, ordered by date. Powers the F0 gauge and resonance trends.

```json
GET /api/dashboard/trends
→ {
  "sessions": [
    {
      "id": 1,
      "created_at": "2026-10-06T12:00:00",
      "features": {"f0_mean_sustained": 200.1, "f1_a": 700.2, "f2_a": 1200.5, "f3_a": 2800.0}
    }
  ]
}
```

- Only `analyzed` sessions; features median-aggregated per session (reuse the worker's aggregation logic).
- Feature set: the union of features the user's goals require (f0_mean_sustained, f1_a, f2_a, f3_a for v1 goals).

### 4.2 `GET /sessions/{id}/contour?recording_id={id}`

Per-frame F0 contour for one recording, extracted on demand from the stored FLAC (not stored).

```json
GET /api/sessions/{id}/contour?recording_id=5
→ {"recording_id": 5, "times": [0.0, 0.01, ...], "f0": [198.2, 201.4, ...]}
```

- Reuse the M1 pitch extraction (`features/pitch.py` `_pitch_values`).
- Ownership enforced (same as other session routes).

### 4.3 Direction-aware `resonance_trend`

- `resonance_trend` config gains a `direction` field: `{"direction": "brighter" | "darker"}`.
- The trend shape scores the tracked feature's change **in the configured direction**; movement the wrong way scores 0 (not the magnitude).
- **DECIDED (2026-10-08):** the tracked feature switches from `f1_a` to **`f2_a`** — F2 is the primary perceived-brightness cue (F1 tracks vowel height, not brightness). The goal type already requires f1_a/f2_a/f3_a, so all three remain extracted and charted; only the *score* becomes F2-based. `"brighter"` = F2 up, `"darker"` = F2 down. Update M2 tests that feed `f1_a` to the trend goal to use `f2_a`.
- Update `goals/types.py`, `db/seed.py` (config_schema), `goals/shapes.py` (trend shape), and tests.

### 4.4 Tests

- `test_dashboard.py`: trends returns analyzed sessions with features, ordered by date; ownership.
- `test_contour.py`: contour returns per-frame F0 for a recording; 404 for other users' sessions.
- `test_goal_layer.py`: trend shape with direction — correct direction scores magnitude, wrong direction scores 0.

---

## 5. Frontend

### 5.1 Package structure

```
src/
├── api/
│   ├── dashboard.ts      # getDashboard, getTrends
│   ├── sessions.ts       # + getReport, getContour
│   └── goals.ts          # + updateComponent, removeComponent, reBaseline
├── report/
│   └── ReportScreen.tsx  # session report
├── dashboard/
│   └── DashboardScreen.tsx
├── goals/
│   └── GoalManagementScreen.tsx
└── components/           # shadcn/ui + custom (gauge, chart wrappers)
```

**Dependency:** `recharts` (add to package.json).

### 5.2 Session report screen (`/sessions/:id/report`)

- Feature values per stimulus (from `GET /sessions/{id}/report`)
- Quality report (PASS/FLAG/REJECT per check)
- **Pitch contour chart** (Recharts line chart from `GET /sessions/{id}/contour`)
- **Baseline comparison** — per-feature deltas vs. the goal's baseline session (frontend computes: fetch baseline report + current report)

### 5.3 Dashboard screen (`/dashboard`)

- **F0 gauge** — current F0 vs. target range (from goal config + trends). Gauge design: a horizontal bar with a target-zone band (Recharts has no native gauge; a custom SVG/div gauge or radial bar).
- **Resonance trends** — F1/F2/F3 over time (Recharts line chart from trends)
- **Dual-track overlay** — objective (F0 or resonance) + subjective (self_rating) on one chart (dual Y-axes or normalized)
- **Re-baseline control** — button per goal → `POST /goals/{id}/baseline` (confirm dialog; re-baseline is a significant action)
- Links to recent sessions' reports

### 5.4 Goal management screen (`/goals`)

- List goals with components
- Edit component config (F0 range, weight, resonance direction)
- Add/remove components (backend CRUD exists)
- Re-baseline control
- Reached from the dashboard; the wizard (M3) remains the creation path

### 5.5 401 session-expiry UX

- In `api/client.ts`: on a 401 response, clear the token and redirect to `/login` with a "Your session expired — please log in again" message (via a callback the AuthContext registers, or a query param).
- Note: tokens expire 15 min after issuance with no refresh on activity (static JWT); refresh tokens are M5.

### 5.6 Routing

- `/dashboard` (RequireAuth) — dashboard
- `/sessions/:id/report` (RequireAuth) — report
- `/goals` (RequireAuth) — goal management
- Home screen for logged-in users → dashboard (replaces the "all set" placeholder)

---

## 6. Test plan

| Area | Approach |
|---|---|
| Trends endpoint | analyzed sessions only, features present, ordered by date, ownership |
| Contour endpoint | per-frame F0 shape, ownership 404 |
| Trend direction | correct direction scores magnitude; wrong direction scores 0 |
| Report screen | features + quality render; baseline deltas computed correctly |
| Dashboard | gauge shows F0 vs. target; trends chart data; dual-track overlay |
| Goal management | edit component → PATCH reflected; re-baseline → baseline_session_id updates |
| 401 UX | mock 401 → token cleared, redirect to /login |

---

## 7. Definition of done

- [ ] `GET /dashboard/trends` + `GET /sessions/{id}/contour` implemented and tested
- [ ] `resonance_trend` direction config implemented and tested
- [ ] Report screen: features, quality, pitch contour, baseline comparison
- [ ] Dashboard: F0 gauge, resonance trends, dual-track, re-baseline
- [ ] Goal management: edit components, re-baseline
- [ ] 401 session-expiry UX works
- [ ] Backend suite passes (84 + new); frontend Vitest passes
- [ ] E2E smoke check still passes

---

## 8. Decisions (resolved 2026-10-06)

- **Pitch contour:** include — backend contour endpoint (per-frame F0 from stored FLAC) + Recharts line chart.
- **Goal management screen:** include — view/edit components (weights, F0 range, direction) + re-baseline.
- **Direction-aware resonance scoring:** include — `resonance_trend` gains a `direction` config so the goal score reflects direction (e.g., brighter = higher F2). The trend chart itself shows direction visually regardless.
- **Dashboard data:** separate `GET /dashboard/trends` endpoint (per-session aggregated features) — scoped TanStack Query invalidation; `/dashboard` stays lean.
- **Report baseline comparison:** frontend computes it (fetch baseline report + current report, compute deltas client-side).
- **401 session-expiry UX:** include (clear token → redirect to login with message).
- **Re-baseline control:** include on the dashboard and goal management screens.