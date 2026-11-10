# Issue: #59 — Add the missing transmasculine goals (lower resonance, lower both pitch and resonance)

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §12 (Future Extensions: "Additional goal types … Each is a GoalType plugin"); §4.4 (Goal composition / progress shapes), §6.1 (F0: target-based `directional`), §10.2 (Goal wizard direction picker)
**Issue:** [#59 — Add the missing transmasculine goals (lower resonance, lower both pitch and resonance)](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/59)
**Board:** Size / Priority — see board (project 3); not mirrored here (no board access at spec time)
**Status:** In progress

## 1. Summary

Issue #48 added the lower-pitch direction to the `f0_target` goal type and a "Lower pitch" wizard option. The resonance goal type (`resonance_trend`) already supports a `direction` config (`"brighter"` | `"darker"`, default `"brighter"`) in the backend, so the remaining transmasculine goals — **lower resonance** and **lower both pitch and resonance** — are wizard-only additions. This ticket adds two new wizard directions:

- `darker_resonance` ("Lower resonance") → a single `resonance_trend` component with `config: { direction: "darker" }`.
- `darker_both` ("Lower both") → an `f0_target` component with `config: { target_f0_range, direction: "lower" }` **plus** a `resonance_trend` component with `config: { direction: "darker" }`.

**No backend, API, schema, dashboard, or management-screen changes.** The backend is complete: the `trend` shape scores F2 decreases when `direction` is `"darker"` ([`shapes.py`](backend/src/voice_toolbox/goals/shapes.py:56)), the config schema advertises it ([`types.py`](backend/src/voice_toolbox/goals/types.py:106), [`seed.py`](backend/src/voice_toolbox/db/seed.py:44)), CRUD stores config as JSONB passthrough, and the e2e script already PATCHes a `darker` direction ([`e2e_check.py`](e2e/e2e_check.py:275)).

## 2. Scope

### 2.1 In scope

- Wizard: `darker_resonance` and `darker_both` directions in [`GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx) — `Direction` type, `DIRECTIONS` entries (label + description), `DIRECTION_NAMES` entries, `needsF0` / `handleConfirmWithoutF0` wiring, and `buildGoal` component mapping.
- `darker_both` resets the F0 form to the lower default range (100–140 Hz, same placeholder as `lower_pitch` from #48).
- Consistency change: the existing `brighten_resonance` and `raise_both` directions now emit an explicit `direction: "brighter"` in the `resonance_trend` config (previously `config: {}`, relying on the backend default). Behavior is unchanged — the shape, editor, and seed all default to `"brighter"` — but the wizard output becomes self-describing, matching the #48 "direction records intent" philosophy and the e2e script's explicit `"brighter"`.
- Tests: wizard tests for the two new directions; updated expectations for the two existing brighten variants; a backend CRUD round-trip test for `direction: "darker"`; a management-screen PATCH test for a darker-resonance component.

### 2.2 Out of scope / deferred

- **Reorganizing how goals are displayed in the `GoalWizard`** — explicitly out of scope in the issue body; the two new options are appended to the existing list without reordering or redesign.
- No backend code changes (the `resonance_trend` goal type already supports `"darker"`).
- No new goal type, no rename, no data migration, no API or schema change (`goal_components.config` is JSONB).
- No dashboard change — the F0 gauge reads `target_f0_range` (direction-agnostic) and the resonance chart plots F1/F2/F3 regardless of direction.
- No goal-management change — [`ResonanceComponentEditor`](frontend/src/goals/GoalManagementScreen.tsx:125) already exposes a brighter/darker select and preserves `direction` on save.
- No e2e script change — it already exercises a `darker` resonance direction.

## 3. Approach

**Decision — wizard-only; no backend work.** The issue body states the backend is done ("The resonance goal type (`resonance_trend`) already exists in the backend, so we should be able to knock out the extra transmasc goal types in one PR"). Verified: the `trend` shape scores decreases when `direction` is `"darker"` (with wrong-direction movement scoring 0.0, M4 ticket §4.3), the config schema advertises the enum, CRUD round-trips config as JSONB, and the e2e script already PATCHes `darker`. The two missing transmasc goals are purely wizard surface: two new `Direction` values that build the existing components.

**Naming — `darker_resonance` / `darker_both`.** The internal values parallel the existing `brighten_resonance` / `raise_both` and match the backend `direction` enum value (`"darker"`). User-facing labels use the issue's language: "Lower resonance" and "Lower both".

**Direction → component mapping** (after this ticket):

| Direction (value) | Label | f0_target component | resonance_trend component |
|---|---|---|---|
| `raise_pitch` | Raise pitch | `{target_f0_range, direction: "raise"}` | — |
| `lower_pitch` | Lower pitch | `{target_f0_range, direction: "lower"}` | — |
| `brighten_resonance` | Brighten resonance | — | `{direction: "brighter"}` (was `{}`) |
| `darker_resonance` *(new)* | Lower resonance | — | `{direction: "darker"}` |
| `raise_both` | Raise both | `{target_f0_range, direction: "raise"}` | `{direction: "brighter"}` (was `{}`) |
| `darker_both` *(new)* | Lower both | `{target_f0_range, direction: "lower"}` | `{direction: "darker"}` |

**Wizard changes** in [`GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx):

- Extend `type Direction = 'raise_pitch' | 'brighten_resonance' | 'lower_pitch' | 'raise_both' | 'darker_resonance' | 'darker_both'`; add `DIRECTIONS` entries (`darker_resonance`: label `'Lower resonance'`, description `'Shift resonance toward a darker, more masculine-typical placement'`; `darker_both`: label `'Lower both'`, description `'Work on lowering pitch and darkening resonance together'`); add `DIRECTION_NAMES.darker_resonance = 'Lower resonance'` and `DIRECTION_NAMES.darker_both = 'Lower pitch + darker resonance'` (the `Record<Direction, string>` type enforces exhaustiveness).
- `needsF0` gains `darker_both` (it needs the F0 range form like `lower_pitch` / `raise_both`).
- `buildGoal`: the f0 component is pushed for `raise_pitch` / `lower_pitch` / `raise_both` / `darker_both` with `direction: 'lower'` for `lower_pitch` / `darker_both` and `'raise'` otherwise; the resonance component is pushed for `brighten_resonance` / `raise_both` / `darker_resonance` / `darker_both` with `config: { direction: 'darker' }` for the darker variants and `config: { direction: 'brighter' }` for the brighten variants.
- The F0-form reset effect covers `darker_both`: `direction === 'lower_pitch' || direction === 'darker_both'` → `DEFAULT_LOWER_F0_RANGE` (100–140 Hz placeholder, same status as the #48 lower range).
- The standalone "Create goal" button (no F0 form) shows for `brighten_resonance` **or** `darker_resonance`.

**Backend** — no code change. Add a CRUD round-trip test mirroring the #48 lower-f0 test ([`test_goals.py`](backend/tests/test_goals.py:59)): POST a `resonance_trend` component with `config: {"direction": "darker"}` and assert the config round-trips through GET.

**Goal management** — no code change. Add a test that editing a darker-resonance component PATCHes `config: { direction: 'darker' }` (the editor's select already supports it).

## 4. Changes by area

### 4.1 Frontend — [`frontend/src/onboarding/GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx)

- `Direction` type, `DIRECTIONS`, `DIRECTION_NAMES`: add `darker_resonance` and `darker_both`.
- `needsF0`: include `darker_both`.
- `buildGoal`: map the two new directions; emit explicit `direction` on every `resonance_trend` config (`"brighter"` / `"darker"`).
- F0-form reset effect: include `darker_both` in the lower-default branch.
- Standalone create button: show for `brighten_resonance` or `darker_resonance`.

### 4.2 Frontend — [`frontend/src/onboarding/GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx)

- New: "creates a resonance_trend goal with direction darker for 'lower resonance'" — click "Lower resonance" → no F0 form → Create goal → `createGoal` called with `{ name: 'Lower resonance', composition: { strategy: 'weighted_sum' }, components: [{ goal_type: 'resonance_trend', config: { direction: 'darker' }, weight: 1 }] }`.
- New: "creates one goal with two components for 'lower both'" — click "Lower both" → F0 form shows 100/140 defaults → Create goal → `createGoal` called with `{ name: 'Lower pitch + darker resonance', composition: { strategy: 'weighted_sum' }, components: [{ goal_type: 'f0_target', config: { target_f0_range: [100, 140], direction: 'lower' }, weight: 1 }, { goal_type: 'resonance_trend', config: { direction: 'darker' }, weight: 1 }] }`.
- Update: existing "brighten resonance" and "raise both" tests expect `config: { direction: 'brighter' }` on the `resonance_trend` component (was `config: {}`).

### 4.3 Backend — [`backend/tests/test_goals.py`](backend/tests/test_goals.py)

- New: `test_create_goal_with_darker_resonance` — POST `resonance_trend` with `config: {"direction": "darker"}` → 201; GET round-trips `direction == "darker"`. (No backend code change.)

### 4.4 Frontend — [`frontend/src/goals/GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx)

- New: editing a `resonance_trend` component with `direction: 'darker'` PATCHes `config: { direction: 'darker' }` (select already supports it; confirms the editor path for the new goal types).

### 4.5 No changes

- [`backend/src/voice_toolbox/goals/types.py`](backend/src/voice_toolbox/goals/types.py), [`shapes.py`](backend/src/voice_toolbox/goals/shapes.py), [`composition.py`](backend/src/voice_toolbox/goals/composition.py), [`progress.py`](backend/src/voice_toolbox/goals/progress.py), [`api/goals.py`](backend/src/voice_toolbox/api/goals.py), [`api/dashboard.py`](backend/src/voice_toolbox/api/dashboard.py), [`db/seed.py`](backend/src/voice_toolbox/db/seed.py)
- [`frontend/src/api/goals.ts`](frontend/src/api/goals.ts) (`config` is `Record<string, unknown>`)
- [`frontend/src/dashboard/DashboardScreen.tsx`](frontend/src/dashboard/DashboardScreen.tsx)
- [`frontend/src/goals/GoalManagementScreen.tsx`](frontend/src/goals/GoalManagementScreen.tsx)
- [`e2e/e2e_check.py`](e2e/e2e_check.py)

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §10.2 (Goal wizard) | Direction picker: "raise pitch / brighten resonance / balance / both" | Adds "Lower resonance" and "Lower both" options | Extension anticipated by §12 (additional goal types); the backend `resonance_trend` already supports the `"darker"` direction, so no new goal type is needed. The spec's "balance" option remains unimplemented (no zone goal type) — untouched. |

## 6. Test plan

| Area | Approach |
|---|---|
| Wizard — lower resonance | Click "Lower resonance" → no F0 form → Create goal → `createGoal` called with a single `resonance_trend` component, `config: { direction: 'darker' }` (extend [`GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx)) |
| Wizard — lower both | Click "Lower both" → F0 form shows the lower defaults (100/140) → Create goal → `createGoal` called with `f0_target` (`direction: 'lower'`) + `resonance_trend` (`direction: 'darker'`) components (extend [`GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx)) |
| Wizard — existing directions | Update the "brighten resonance" / "raise both" tests to expect `config: { direction: 'brighter' }` on the `resonance_trend` component; all other existing tests unchanged |
| Backend CRUD | POST `resonance_trend` with `direction: "darker"` → 201; config round-trips through GET (extend [`backend/tests/test_goals.py`](backend/tests/test_goals.py)) |
| Management — darker editor | Editing a `resonance_trend` component with `direction: 'darker'` PATCHes `config: { direction: 'darker' }` (extend [`GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx)) |
| Regression | Existing raise-pitch / lower-pitch / brighten / raise-both wizard tests stay green (modulo the explicit `brighter` config); backend suite green; e2e unchanged |

## 7. Definition of done

- [ ] Wizard offers "Lower resonance" (`darker_resonance`) creating a `resonance_trend` component with `direction: "darker"`
- [ ] Wizard offers "Lower both" (`darker_both`) creating `f0_target` (`direction: "lower"`) + `resonance_trend` (`direction: "darker"`) components, with the F0 form defaulting to 100–140 Hz
- [ ] Existing brighten variants emit explicit `direction: "brighter"` in the `resonance_trend` config (behavior unchanged)
- [ ] No backend, API, schema, dashboard, management-screen, or e2e changes
- [ ] Backend `pytest -q` green; frontend Vitest green (run via PowerShell per AGENTS.md), `tsc -b` and `eslint` clean
- [ ] This spec ships in the same PR; issue #59 "Spec reference" updated

## 8. Open questions / deferred

- **Board Size/Priority** not mirrored here (no board access at spec time) — confirm at triage.
- **Wizard display reorganization** is explicitly out of scope (issue body); the two new options are appended to the existing list.
- **Explicit `"brighter"` config** on the existing brighten variants is a consistency change only — the shape, editor, and seed all default to `"brighter"`, so no behavior change.
- **Lower F0 range 100–140 Hz** remains a placeholder (same status as #48); published reference ranges remain a backlog item (spec §14).
