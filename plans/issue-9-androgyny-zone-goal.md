# Issue: #9 — Expose zone goal type (androgyny) in wizard

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §3.1 (Harris persona), §4.4 (Goal composition / progress shapes), §6.1 (Balance goals / `zone`), §10.2 (Goal wizard direction picker); M2 ticket [`plans/mvp_plans/m2-backend-api.md`](plans/mvp_plans/m2-backend-api.md) — §2.2 (deferred `zone` goal type), §7.3 (composition strategies)
**Issue:** [#9 — Expose zone goal type (androgyny) in wizard](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/9)
**Board:** Size / Priority — see board (project 3); not mirrored here (no board access at spec time)
**Status:** Draft

## 1. Summary

The `zone` shape is implemented ([`shapes.py`](backend/src/voice_toolbox/goals/shapes.py:85)) but no v1 goal type uses it. This ticket registers a generic **`zone_target`** goal type and exposes it in the wizard as the **androgyny** direction ("Androgynous voice"), fulfilling the spec's deferred "balance" option (§10.2) and Harris's androgyny goal (§3.1): F0 **AND** resonance **AND** variability converging together via `all_required` composition (§4.4, M2 §7.3). This is the first wizard goal to use a non-`weighted_sum` strategy.

## 2. Scope

### 2.1 In scope

- **Backend:** new `zone_target` GoalType — registry entry ([`types.py`](backend/src/voice_toolbox/goals/types.py)) + seed row ([`seed.py`](backend/src/voice_toolbox/db/seed.py)). Generic zone type: `feature_id` comes from the component config, so any future zone goal reuses it.
- **Wizard:** `androgyny` direction in [`GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx) → a goal named "Androgynous voice" with `composition: { strategy: "all_required" }` and three `zone_target` components: F0 zone (adjustable form, middle default), F2/resonance zone (fixed placeholder), variability zone (fixed placeholder).
- **Goal management:** a `ZoneComponentEditor` (the new type would otherwise render "Unsupported component type") plus a **mechanical refactor** of the goal-component editors — extract the shared form wiring into a `useComponentEditor` hook, share `WeightField` and `EditorActions`, move the per-type editors to `frontend/src/goals/editors/`, and dispatch via a `COMPONENT_EDITORS` registry. Motivation: this ticket adds the third editor, and the two existing ones duplicate the form/UX scaffolding. The refactor is behavior-preserving (existing [`GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx) tests pin labels, buttons, and PATCH payloads).
- **Tests:** backend registry / shape / CRUD / `all_required` composition; frontend wizard + management editor (plus the existing management tests passing **unchanged** as refactor regression coverage).

### 2.2 Out of scope / deferred

- **No dashboard change.** The goal card renders progress generically; the F0 gauge matches only `f0_target` components, so a zone goal shows the card without a gauge. A zone gauge is later polish.
- **No e2e change.** [`e2e_check.py`](e2e/e2e_check.py) creates `f0_target` + `resonance_trend` goals; the new type is additive.
- **No API or schema change.** `goal_components.config` and `goals.composition` are JSONB; the CRUD routes are generic and `_validate_component` resolves the new type via `get_goal_type`.
- **No migration.** Goal types are seeded data; the new row inserts idempotently at startup.
- **Published reference ranges** for the F0 / F2 / variability zones remain a backlog item (spec §14) — all defaults are placeholders, same status as the existing F0 placeholder (M3 §12).
- **No wizard reorganization** — the new option is appended to the existing list (consistent with #59).
- **`f0_sd_speech` is not added to the dashboard's `TREND_FEATURES`** ([`api/dashboard.py`](backend/src/voice_toolbox/api/dashboard.py:27)). Scoring uses the session feature vectors directly, so progress is unaffected; only the trends chart lacks a variability series, and no such chart exists.
- **No editor redesign** — the refactor is mechanical extraction only (same schemas, labels, and PATCH payloads). A fully data-driven editor config (one config object per type) is deliberately not pursued — over-abstracted for three editors.

## 3. Approach

**Decision — one generic `zone_target` goal type, not three types and not a bespoke `androgyny` type.** The issue title says "zone goal type" (singular), and the `zone` shape already takes a single `feature_id`, so the type reads it from config. This is the most composable: any future zone goal (e.g., an intensity zone) reuses the type. `required_features` is descriptive metadata only (stored in `goal_types`, never used in scoring or API responses), so the union of the androgyny feature set is acceptable.

**Decision — wizard `androgyny` direction with `all_required` composition.** The spec's §10.2 "balance" option is this ticket. The goal is a composite: three `zone_target` components (F0, resonance/F2, variability) combined with `all_required` (min of component scores) — matching §4.4 "F0 AND resonance AND variability must all converge" and M2 §7.3. `all_required` is already registered in [`composition.py`](backend/src/voice_toolbox/goals/composition.py:22) and the API accepts any composition dict, so no backend change is needed for the strategy.

**Decision — only the F0 zone is user-adjustable in the wizard.** Consistent with §10.2 ("suggested target F0 range → adjustable") and §10.3 (no acoustic jargon): F2 (Hz) and variability (F0 SD) are technical inputs, so they use fixed placeholder defaults, editable later via the management screen's zone editor.

**Direction → goal mapping (new):**

| Direction (value) | Label | Composition | Components |
|---|---|---|---|
| `androgyny` *(new)* | Androgynous voice | `all_required` | `zone_target` `f0_mean_sustained` `{target_zone: [f0Min, f0Max]}` · `zone_target` `f2_a` `{target_zone: [1100, 1500]}` · `zone_target` `f0_sd_speech` `{target_zone: [20, 40]}` |

**Backend — `zone_target` GoalType** ([`types.py`](backend/src/voice_toolbox/goals/types.py)):

- `progress_shape: "zone"`, `required_features: ["f0_mean_sustained", "f2_a", "f0_sd_speech"]` (descriptive union).
- `config_schema`: `feature_id` (enum `["f0_mean_sustained", "f2_a", "f0_sd_speech"]`), `target_zone` (array of 2 numbers, required), `decay_hz` (number, default 50.0).
- Progress function: a new `_make_zone_from_config()` helper that calls `shapes.zone(config["feature_id"], config, feature_vectors)` (the existing `_make_zone(feature_id)` binds a fixed feature; the config-driven variant is what a generic type needs).
- [`seed.py`](backend/src/voice_toolbox/db/seed.py): matching seed row (idempotent).

**Wizard changes** ([`GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx)):

- Extend `type Direction` with `'androgyny'`; add a `DIRECTIONS` entry (`label: 'Androgynous voice'`, `description: 'Work toward a voice that's not obviously feminine or masculine — a perceptual middle'`); add `DIRECTION_NAMES.androgyny = 'Androgynous voice'` (the `Record<Direction, string>` type enforces exhaustiveness).
- `needsF0` includes `androgyny` (it needs the F0 zone form).
- Add `DEFAULT_ANDROGYNY_F0_ZONE = { f0Min: 150, f0Max: 190 }` (placeholder middle range) and extend the F0-form reset effect: `androgyny` → the middle default.
- `buildGoal`: for `androgyny`, return `composition: { strategy: 'all_required' }` and three `zone_target` components — F0 from the form, F2 and variability from module constants (`DEFAULT_ANDROGYNY_F2_ZONE = [1100, 1500]`, `DEFAULT_ANDROGYNY_VARIABILITY_ZONE = [20, 40]`). All other directions keep `weighted_sum`.
- The standalone "Create goal" button (no F0 form) is unchanged — `androgyny` needs the form.

**Goal management** ([`GoalManagementScreen.tsx`](frontend/src/goals/GoalManagementScreen.tsx)) — new `ZoneComponentEditor` plus a **mechanical editors refactor** (decision: in this ticket, hooked + shared components + per-type files + registry — not inline, not a render-prop shell, not data-driven):

- New `frontend/src/goals/editors/` directory: `useComponentEditor.ts` (the RHF lifecycle + submit→PATCH wiring as a hook — schema, `defaultValues`, and `buildConfig` in; `{ form, submit }` out; `weight` lives in every schema, so the hook extracts it), `WeightField.tsx`, `EditorActions.tsx` (Save/Remove), one file per type (`F0ComponentEditor.tsx`, `ResonanceComponentEditor.tsx`, `ZoneComponentEditor.tsx`), and `index.ts` exporting a `COMPONENT_EDITORS` registry + the `ComponentEditor` dispatch. `GoalManagementScreen.tsx` shrinks to queries/mutations/layout.
- Rejected: a render-prop shell (children-slot indirection) and a fully data-driven editor config (over-abstracted for three editors).
- The hook's TS generics (`useForm<TInput, unknown, TOutput>` + `zodResolver`) are the fiddly part, and are caught by `tsc -b`.
- `ZoneComponentEditor`: edits `target_zone` min/max + weight, **preserves `feature_id`** on save, shows a plain-language feature label ("Pitch (F0)" / "Resonance (F2)" / "Pitch variability"), and uses its own schema (min < max; 0–5000 bounds) because the F0 schema's 50–400 Hz bounds don't fit F2 (Hz) or variability (SD).
- **Test gotcha:** `getByLabelText` matches by accessible name, so the zone-editor test uses a single-component goal fixture (like the existing tests) — a real androgyny goal renders three `zone_target` editors, which would make name-based queries ambiguous.

## 4. Changes by area

### 4.1 Backend

- [`backend/src/voice_toolbox/goals/types.py`](backend/src/voice_toolbox/goals/types.py): register `zone_target`; add `_make_zone_from_config()`.
- [`backend/src/voice_toolbox/db/seed.py`](backend/src/voice_toolbox/db/seed.py): add the `zone_target` seed row.
- No changes to [`shapes.py`](backend/src/voice_toolbox/goals/shapes.py), [`composition.py`](backend/src/voice_toolbox/goals/composition.py), [`progress.py`](backend/src/voice_toolbox/goals/progress.py), [`api/goals.py`](backend/src/voice_toolbox/api/goals.py), [`api/dashboard.py`](backend/src/voice_toolbox/api/dashboard.py).

### 4.2 Frontend

- [`frontend/src/onboarding/GoalWizard.tsx`](frontend/src/onboarding/GoalWizard.tsx): `androgyny` direction (type, `DIRECTIONS`, `DIRECTION_NAMES`, `needsF0`, F0-zone default reset, `buildGoal` → 3 `zone_target` components + `all_required`).
- [`frontend/src/goals/GoalManagementScreen.tsx`](frontend/src/goals/GoalManagementScreen.tsx): screen-only; imports `ComponentEditor` from `./editors`.
- New [`frontend/src/goals/editors/`](frontend/src/goals/editors/): `useComponentEditor.ts`, `WeightField.tsx`, `EditorActions.tsx`, `F0ComponentEditor.tsx`, `ResonanceComponentEditor.tsx`, `ZoneComponentEditor.tsx`, `index.tsx` (registry + dispatch — `.tsx` because the dispatch renders JSX).
- [`frontend/src/api/goals.ts`](frontend/src/api/goals.ts): no change (`config` is `Record<string, unknown>`; `composition` is `{ strategy: string }`).

### 4.3 Data / migration

None — `zone_target` is a seeded `goal_types` row; no Alembic migration.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §10.2 (Goal wizard) | Direction picker: "raise pitch / brighten resonance / balance / both" | Implements the "balance" option as "Androgynous voice" | The zone goal type now exists, so "balance" becomes real. The label uses the issue's language ("androgyny") rather than "balance" for user clarity; the goal name matches Harris's persona. |
| §4.4 / M2 §7.3 | `all_required` reserved for future goal types (Harris's androgyny) | First wizard goal to use `all_required` | Matches the spec's stated intent; the wizard previously only offered `weighted_sum`. |

## 6. Test plan

| Area | Approach |
|---|---|
| Backend registry | `get_goal_type("zone_target")` has `progress_shape == "zone"`; `config_schema` advertises `feature_id` enum, required `target_zone`, `decay_hz` default 50 (extend [`backend/tests/test_goal_layer.py`](backend/tests/test_goal_layer.py)) |
| Backend shape | `zone` with `f2_a` and `f0_sd_speech` features: inside → 1.0, outside decays, missing feature → 0.0 (extend `TestZone` in [`backend/tests/test_goal_layer.py`](backend/tests/test_goal_layer.py)) |
| Backend CRUD | POST `/api/goals` with a `zone_target` component (`feature_id` + `target_zone`) → 201; config round-trips through GET (extend [`backend/tests/test_goals.py`](backend/tests/test_goals.py)) |
| Backend composition | `compute_progress` with three `zone_target` components + `all_required` → overall = min of component scores (new `TestComputeProgressZoneGoal` in [`backend/tests/test_goal_layer.py`](backend/tests/test_goal_layer.py) — a pure goal-layer unit test, alongside the existing composition tests) |
| Wizard — androgyny | Click "Androgynous voice" → F0 form shows 150/190 → Create goal → `createGoal` called with `{ name: 'Androgynous voice', composition: { strategy: 'all_required' }, components: [3 × zone_target] }` (extend [`frontend/src/onboarding/GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx)) |
| Management — zone editor | A **single-component** goal with a `zone_target` component → edit the zone min → Save → PATCHes `config` with the edited `target_zone` and the preserved `feature_id` (extend [`frontend/src/goals/GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx)) |
| Management — refactor regression | The five existing management tests (f0 PATCH, lower-direction preserve, darker-direction preserve, remove, re-baseline) pass **unchanged** against the refactored editors |
| Regression | Existing wizard / management / backend tests stay green; e2e unchanged |

## 7. Definition of done

- [ ] `zone_target` GoalType registered in [`types.py`](backend/src/voice_toolbox/goals/types.py) and seeded in [`seed.py`](backend/src/voice_toolbox/db/seed.py); CRUD accepts it
- [ ] Wizard offers "Androgynous voice" (`androgyny`) creating three `zone_target` components with `composition: { strategy: "all_required" }`; F0 zone defaults to 150–190 Hz
- [ ] Goal-component editors refactored into [`frontend/src/goals/editors/`](frontend/src/goals/editors/) (hook + `WeightField` + `EditorActions` + registry) with no behavior change — the existing management tests stay green
- [ ] Management screen edits `zone_target` components and preserves `feature_id`
- [ ] No migration, no API/schema/dashboard/e2e changes
- [ ] Backend `pytest -q` green; frontend Vitest green (run via PowerShell per AGENTS.md), `tsc -b` and `eslint` clean
- [ ] This spec ships in the same PR; issue #9 "Spec reference" updated

## 8. Open questions / deferred

- **Board Size/Priority** not mirrored here (no board access at spec time) — confirm at triage.
- **Zone defaults are placeholders** (F0 150–190 Hz, F2 1100–1500 Hz, variability 20–40 Hz SD) — published reference ranges remain a backlog item (spec §14).
- **Dashboard zone gauge** deferred — the goal card shows progress; a zone visualization is later polish.
- **`f0_sd_speech` not in `TREND_FEATURES`** — scoring is unaffected (uses session feature vectors); only the trends chart lacks a variability series, and no such chart exists.
- **When to go fully data-driven for editors** (deferred; current per-type files are cheap — one file + one registry entry per goal type). Switch when either trigger fires: (a) a third+ goal type repeats byte-identical field markup → extract shared range/field renderers then, or (b) the backend `config_schema` (already stored per goal type in `goal_types`) becomes available to the client via a new route (e.g., `GET /goal-types`) → at that point render the editor *and* the wizard from the backend schema as the single source of truth, making a new goal backend data the UI renders automatically.
