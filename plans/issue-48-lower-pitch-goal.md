# Issue: #48 — Lower-pitch goal (F0 decrease) for the wizard

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §12 (Future Extensions: "Additional goal types … Each is a GoalType plugin"); §4.4 (Goal composition / progress shapes), §6.1 (F0: target-based `directional`), §10.2 (Goal wizard direction picker)
**Issue:** [#48 — Lower-pitch goal (F0 decrease) for the wizard](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/48)
**Board:** Size / Priority — see board (project 3); not mirrored here (no board access at spec time)
**Status:** Draft

## 1. Summary

The wizard currently only offers pitch-**raising** (transfeminine): `raise_pitch` → `f0_target`. This ticket adds a **lower-pitch goal** (F0 decrease direction) for transmasculine users by making the existing `f0_target` GoalType handle **both** directions via a new `direction` config field (`"raise"` | `"lower"`, default `"raise"`), and surfacing a new wizard direction option (`lower_pitch`). The `directional` shape is symmetric — 1.0 inside the target range, linear decay outside — so it already computes both raise and lower correctly; the direction is expressed by the target range (e.g., [100, 140] Hz) and the `direction` field records intent. **No new goal type, no migration, no shape change.**

## 2. Scope

### 2.1 In scope

- Add a `direction` config field to the `f0_target` GoalType (`"raise"` | `"lower"`, default `"raise"`) — registry entry + seed row, backward compatible (existing goals without the field default to `"raise"`).
- New wizard direction option `lower_pitch` that builds a single-component `f0_target` goal with `direction: "lower"` and a lower default target range.
- Rename the wizard's `both` direction to `raise_both` (internal value) and clarify its user-facing label/description ("Raise both" — raising pitch + brightening resonance), so it is unambiguous now that a lower-pitch option exists. Transmasculine "both" remains deferred.
- Goal management: the F0 editor preserves `direction` on save (so editing a lower-pitch goal doesn't drop the metadata).

### 2.2 Out of scope / deferred

- **No binding** (the issue's out-of-scope list is binding): no "lower pitch + darker resonance" combo, no transmasculine variant of the `both` direction, no resonance changes.
- No new goal type, no rename of `f0_target`, no data migration.
- No new progress shape, no composition-strategy change, no API or schema change (`goal_components.config` is JSONB; `direction` is an optional field with a default).
- No e2e script change ([`e2e/e2e_check.py`](e2e/e2e_check.py) creates an `f0_target` goal without `direction`, which still defaults to `"raise"`).
- Published reference F0 ranges remain a backlog item (spec §14) — the lower default range is a placeholder, same status as the existing 180–220 Hz placeholder (M3 §12).

## 3. Approach

**Decision — extend `f0_target` with a `direction` config field, not a new goal type.** The issue body frames this as "a GoalType plugin" (§12), but the F0 target goal is direction-agnostic at the shape level, so a separate type would be a near-duplicate. Two candidate approaches:

| | **A: `direction` config on `f0_target`** | **B: rename `f0_target` → `f0_raise_target` + add `f0_lower_target`** |
|---|---|---|
| Backward compat | Existing goals (no `direction`) default to `"raise"` — no breakage | **Breaks existing goals** — `get_goal_type("f0_target")` would KeyError; requires a data migration to rewrite `goal_components.goal_type` |
| Migration | None (config is JSONB; `direction` optional with a default) | Required Alembic data migration touching user data |
| Precedent | Mirrors `resonance_trend`'s `direction: brighter|darker` | No precedent |
| Duplication | Single F0 type | Two near-identical types (same shape, feature, config schema) |
| Diff size | Small (wizard + config schema + editor preserve) | Large (renames across frontend/backend/tests/e2e) |

**Chosen: Approach A.** The `directional` shape ([`shapes.py`](backend/src/voice_toolbox/goals/shapes.py:35)) scores 1.0 inside the range and decays linearly outside on **both** sides, so it already computes raise and lower correctly — the direction is the target range. A separate type would duplicate the shape, feature, and config schema for no behavioral difference, and renaming would break existing goals. Adding a `direction` field makes `f0_target` self-describing (matching `resonance_trend`'s `direction` field) and lets the wizard record intent. The field is **metadata today** (the shape is symmetric); it disambiguates goal intent and could drive direction-aware scoring later, but no shape change is needed for this ticket.

**Backend — `f0_target` config schema gains `direction`:**

- [`backend/src/voice_toolbox/goals/types.py`](backend/src/voice_toolbox/goals/types.py:73): add to `f0_target`'s `config_schema.properties`:
  ```python
  "direction": {"type": "string", "enum": ["raise", "lower"], "default": "raise"},
  ```
  `required` stays `["target_f0_range"]`; `progress_function` and `progress_shape` are unchanged. The `config_schema` is descriptive (the API stores config as JSONB without runtime schema validation), so this is backward compatible.
- [`backend/src/voice_toolbox/db/seed.py`](backend/src/voice_toolbox/db/seed.py:16): add the same `direction` property to the `f0_target` seed row's `config_schema` (idempotent; no migration).
- No changes to [`shapes.py`](backend/src/voice_toolbox/goals/shapes.py), [`composition.py`](backend/src/voice_toolbox/goals/composition.py), [`progress.py`](backend/src/voice_toolbox/goals/progress.py), [`api/goals.py`](backend/src/voice_toolbox/api/goals.py), [`api/dashboard.py`](backend/src/voice_toolbox/api/dashboard.py) — the type id is unchanged, so validation, scoring, and the dashboard's `f0_target` lookups all keep working.

**Wizard direction option: `lower_pitch`** in [`GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx):

- Extend `type Direction = 'raise_pitch' | 'brighten_resonance' | 'lower_pitch' | 'raise_both'`; add a `DIRECTIONS` entry (`label: 'Lower pitch'`, `description: 'Work toward a lower, more masculine-typical pitch range'`); add `DIRECTION_NAMES.lower_pitch = 'Lower pitch'` (the `Record<Direction, string>` type enforces exhaustiveness).
- Rename the existing `both` direction to `raise_both` and clarify its user-facing label/description (`label: 'Raise both'`, `description: 'Work on raising pitch and brightening resonance together'`). The internal value and label now make explicit that "both" means raising pitch + brightening resonance (transfeminine); transmasculine "both" stays deferred.
- Extend `needsF0` to include `lower_pitch` (it needs the F0 range form like `raise_pitch`).
- In `buildGoal`, set `direction` in the `f0_target` config: `raise_pitch`/`raise_both` → `direction: 'raise'`; `lower_pitch` → `direction: 'lower'`. The component is always `goal_type: 'f0_target'` with `config: { target_f0_range: [f0.f0Min, f0.f0Max], direction }`.
- Add `DEFAULT_LOWER_F0_RANGE = { f0Min: 100, f0Max: 140 }` (placeholder, clearly labeled adjustable like the existing 180–220) and reset the F0 form to the direction-appropriate default when the direction changes — a `useEffect` on `direction` calling `reset(direction === 'lower_pitch' ? DEFAULT_LOWER_F0_RANGE : DEFAULT_F0_RANGE)`. The existing `f0Schema` bounds (50–400 Hz) already accommodate the lower range.

**Goal management** in [`GoalManagementScreen.tsx`](frontend/src/goals/GoalManagementScreen.tsx): `ComponentEditor` already dispatches `f0_target` → `F0ComponentEditor`, so no new dispatch is needed. Change `F0ComponentEditor.submit` to preserve the component's `direction` when saving — `config: { target_f0_range: [values.f0Min, values.f0Max], direction: (component.config.direction as 'raise' | 'lower' | undefined) ?? 'raise' }` — so editing a lower-pitch goal doesn't drop the metadata. (A direction select in the editor is optional polish, deferred — the wizard is the creation path.)

**Dashboard** ([`DashboardScreen.tsx`](frontend/src/dashboard/DashboardScreen.tsx)): **no change** — a lower-pitch goal is still `f0_target`, so `F0Gauge` (line 42) and the `f0Goal` selection (line 115) already match it and read `target_f0_range` from config.

**Frontend API types** ([`api/goals.ts`](frontend/src/api/goals.ts)): no change — `config` is `Record<string, unknown>`.

## 4. Changes by area

### 4.1 Backend

- [`backend/src/voice_toolbox/goals/types.py`](backend/src/voice_toolbox/goals/types.py): add `direction` to `f0_target`'s `config_schema` (enum `["raise", "lower"]`, default `"raise"`).
- [`backend/src/voice_toolbox/db/seed.py`](backend/src/voice_toolbox/db/seed.py): add the same `direction` property to the `f0_target` seed row's `config_schema`.
- No changes to [`shapes.py`](backend/src/voice_toolbox/goals/shapes.py), [`composition.py`](backend/src/voice_toolbox/goals/composition.py), [`progress.py`](backend/src/voice_toolbox/goals/progress.py), [`api/goals.py`](backend/src/voice_toolbox/api/goals.py), [`api/dashboard.py`](backend/src/voice_toolbox/api/dashboard.py).

### 4.2 Frontend

- [`frontend/src/onboarding/GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx): `lower_pitch` direction (type, `DIRECTIONS`, `DIRECTION_NAMES`, `needsF0`, `buildGoal`), `direction` in the `f0_target` config, `DEFAULT_LOWER_F0_RANGE`, form reset on direction change; rename `both` → `raise_both` and clarify its label/description.
- [`frontend/src/goals/GoalManagementScreen.tsx`](frontend/src/goals/GoalManagementScreen.tsx): `F0ComponentEditor.submit` preserves `component.config.direction` (default `"raise"`).
- [`frontend/src/dashboard/DashboardScreen.tsx`](frontend/src/dashboard/DashboardScreen.tsx): no change.
- [`frontend/src/api/goals.ts`](frontend/src/api/goals.ts): no change.

### 4.3 Data / migration

None — `direction` is an optional JSONB config field with a code default; no Alembic migration.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §12 (Future Extensions) | "Additional goal types … Each is a GoalType plugin" | Extends the existing `f0_target` GoalType with a `direction` config field instead of adding a new plugin | The F0 target goal is direction-agnostic at the shape level (symmetric `directional`); a separate type would duplicate shape/feature/config and require either a breaking rename or two near-identical types. The `direction`-config approach mirrors the existing `resonance_trend` precedent. |
| §10.2 (Goal wizard) | Direction picker: "raise pitch / brighten resonance / balance / both" | Adds a `lower_pitch` direction option | Extension anticipated by §12; no existing behavior changes. The spec's "balance" option remains unimplemented (no zone goal type) — untouched. |
| §10.2 (Goal wizard) | Direction picker: "… / both" | Renames the `both` option to `raise_both` (label "Raise both") | With a lower-pitch option now present, "both" was ambiguous (raise+brighten vs. lower+darken). The rename makes the transfeminine combination explicit; transmasculine "both" remains deferred. |

## 6. Test plan

| Area | Approach |
|---|---|
| Config schema | `get_goal_type("f0_target").config_schema` includes `direction` with `enum: ["raise", "lower"]` and `default: "raise"` (extend [`backend/tests/test_goal_layer.py`](backend/tests/test_goal_layer.py)) |
| Shape with a low range | `directional` with `{"target_f0_range": [100, 140]}`: 120 → 1.0; 165 → 0.5 (25 Hz past the edge / 50 decay); 200 → 0.0; missing feature → 0.0 (extend `TestDirectional` in [`backend/tests/test_goal_layer.py`](backend/tests/test_goal_layer.py)) |
| CRUD accepts `direction` | POST `/api/goals` with `goal_type: "f0_target"`, `config: {"target_f0_range": [100, 140], "direction": "lower"}` → 201; config round-trips through GET (extend [`backend/tests/test_goals.py`](backend/tests/test_goals.py)) |
| Wizard — lower pitch | Click "Lower pitch" → F0 form shows the lower defaults (100/140) → Create goal → `createGoal` called with `{ name: 'Lower pitch', composition: { strategy: 'weighted_sum' }, components: [{ goal_type: 'f0_target', config: { target_f0_range: [100, 140], direction: 'lower' }, weight: 1 }] }` (extend [`frontend/src/onboarding/GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx)) |
| Wizard — existing directions | Update the existing `raise_pitch`/`raise_both` tests to expect `direction: 'raise'` in the `f0_target` config (they currently expect no `direction`); the `raise_both` test now clicks the "Raise both" option |
| Management — preserves direction | Editing an `f0_target` component PATCHes `config` with the existing `direction` preserved (e.g. `direction: 'lower'` stays `'lower'`); a goal with no `direction` defaults to `'raise'` (extend [`frontend/src/goals/GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx)) |
| Dashboard | No change needed — a lower-range `f0_target` goal already renders the F0 gauge (existing [`DashboardScreen.test.tsx`](frontend/src/dashboard/DashboardScreen.test.tsx) covers the `f0_target` gauge; optionally add a case with a low range) |
| Regression | Existing raise-pitch / brighten-resonance / both wizard tests stay green (modulo the `direction` field); backend suite green |

## 7. Definition of done

- [ ] `f0_target` config schema includes `direction` (`"raise"` | `"lower"`, default `"raise"`) in both [`types.py`](backend/src/voice_toolbox/goals/types.py) and [`db/seed.py`](backend/src/voice_toolbox/db/seed.py)
- [ ] Wizard offers "Lower pitch" with a lower default range and creates an `f0_target` component with `direction: "lower"`; `raise_pitch`/`raise_both` set `direction: "raise"`
- [ ] Wizard's `both` direction renamed to `raise_both` with a clarified label/description; transmasculine "both" remains deferred
- [ ] Goal management edits `f0_target` components and preserves `direction` on save
- [ ] No new goal type, no rename, no migration; existing goals (no `direction`) still score as `"raise"`
- [ ] Backend `pytest -q` green; frontend Vitest green (run via PowerShell per AGENTS.md), `tsc -b` and `eslint` clean
- [ ] This spec ships in the same PR; issue #48 "Spec reference" updated

## 8. Open questions / deferred

- **Board Size/Priority** not mirrored here (no board access at spec time) — confirm at triage.
- **Default lower range 100–140 Hz** is a placeholder, same status as the existing 180–220 Hz placeholder (M3 §12); published reference ranges remain a backlog item (spec §14).
- **`direction` is metadata today** (the `directional` shape is symmetric). A future direction-aware shape (e.g., no credit for overshooting past the range) would be a shape change — out of scope.
- **Direction select in the F0 editor** is deferred — the wizard is the creation path; the editor preserves `direction` but doesn't expose it as a control.
- **`both` → `raise_both` rename** is internal + label only; no goal-type or API change. Transmasculine "both" (lower pitch + darker resonance) remains deferred.
- **Transmasculine "both"** (lower pitch + darker resonance) is deferred — this ticket is F0-only; the existing `both` direction stays transfeminine (raise + brighten).
