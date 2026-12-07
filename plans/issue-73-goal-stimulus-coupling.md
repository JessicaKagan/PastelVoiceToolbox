# Issue: #73 — Update the goal layer to ensure support for non-/a/ stimuli

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §4.1 (goal layer), §5.1 (versioned stimulus sets), §7.1 (`GET /stimuli`, `GET /goals`)
**Issue:** [#73 — Update the goal layer to ensure support for non-/a/ stimuli](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/73)
**Parent epic:** [#66 — Add support for non-/a/ stimuli](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/66)
**Board:** Size TBD (confirm at triage), Priority P1
**Status:** Draft

## 1. Summary

Now that Pastel supports non-/a/ stimuli (V2 set, issue #71), the goal layer must be able to answer: **which stimuli is a user allowed to use during a training session, given their current goals?** This ticket makes Pastel *capable* of computing that answer. It (a) exposes the features each stimulus produces on `GET /stimuli`, (b) exposes the effective required features of each goal component on `GET /goals`, and (c) adds a pure frontend helper that computes the allowed stimuli from those two lists. The helper is wired into `SessionFlow` (the only place that needs it today). UX decisions about *how* to present/choose stimuli stay in #72; consuming the allowed list in other components stays out of scope.

## 2. Scope

### 2.1 In scope

- **`GET /stimuli` returns `features`.** `StimulusOut` gains `features: list[str]`, resolved from the in-memory stimulus registry (the DB row does not store features). Matching reuses the analysis worker's existing logic (version + kind + prompt + text), extracted into a shared helper so the worker and the endpoint stay in sync.
- **`GET /goals` returns effective required features per component.** `ComponentOut` gains `required_features: list[str]`. For most goal types this is the `GoalType.required_features` from the registry. For `zone_target` (androgyny, issue #9) the *scored* feature is `config["feature_id"]`, so the effective required features resolve to that single feature rather than the descriptive union.
- **Frontend API types.** [`api/stimuli.ts`](frontend/src/api/stimuli.ts) `Stimulus` gains `features: string[]`; [`api/goals.ts`](frontend/src/api/goals.ts) `GoalComponent` gains `required_features: string[]`.
- **Frontend allowed-stimuli helper.** A pure function in [`frontend/src/lib`](frontend/src/lib) (e.g. `allowedStimuli.ts`) that takes the user's goals (each component's effective required features) and the stimulus list (each stimulus's features) and returns the allowed stimuli. Rule: **a stimulus is allowed if it produces at least one feature that any component across the user's goals requires (union overlap).** Unit-tested.
- **Wire into `SessionFlow`.** `SessionFlow` fetches the user's goals, computes the allowed stimuli, and gates the `/a/` lookup on the allowed set. During dev it still requests V1 and records `/a/`, so behavior is unchanged for existing users.
- **Docs pass (triage note).** Update the backend README and in-code docstrings that describe the goal and stimulus layers and how they relate, so the new feature-coupling contract is documented.

### 2.2 Out of scope / deferred

- **UX for choosing stimuli** (text picker, prompt registry, per-kind trial counts, stimulus selection UI) — #72.
- **Consuming the allowed-stimuli list in other components** (dashboard, report, goal management) — future work.
- **New goal types or new stimuli** — none added here; this ticket only exposes existing data and computes the coupling.
- **Backend-side allowed-stimuli endpoint** — rejected (see §3); the frontend helper is sufficient for the current single consumer and is reusable later.

## 3. Approach

**Terminology: features are the coupling contract.** A `Stimulus` declares the features it produces (`stimulus.features`); a `GoalComponent`'s goal type declares the features it needs to score. A stimulus is usable for a goal when it produces the features that goal needs. The frontend compares the two lists.

**Why union overlap, not per-goal "all".** A goal is composed of components. The androgyny goal (`zone_target`) has `required_features = [f0_mean_sustained, f2_a, f0_sd_speech]`, but no single stimulus produces all three: `/a/` produces `f0_mean_sustained` + `f2_a` but not `f0_sd_speech`; sentences/passages produce `f0_sd_speech` but not the sustained/formant features. A naive "stimulus must produce **all** required features" rule would therefore exclude **every** stimulus for androgyny. The correct rule is: a stimulus is allowed if it produces **at least one** of the required features of any component of the user's goal(s) (union overlap). A goal type declares the features it is *about* (e.g. `f0_target` declares both sustained and speech pitch), and any stimulus that exercises one of them is usable. This matches how progress already degrades gracefully — a session that scores only some components is valid (missing features score 0.0, see [`test_goal_layer.py`](backend/tests/test_goal_layer.py:42)).

**`zone_target` effective features.** `zone_target.required_features` is descriptive metadata (the union of v1 zone features); scoring reads the feature from `config["feature_id"]`. So the effective required features for a `zone_target` component is `[config["feature_id"]]`. This is resolved on the backend so the frontend never needs goal-type knowledge.

**Shared stimulus matching.** The analysis worker's [`_to_stimulus`](backend/src/voice_toolbox/workers/analysis.py:34) already reconstructs a `Stimulus` (with its feature list) from a DB row by matching version + kind + prompt + text within the row's version. Extract this into a shared helper (e.g. `match_stimulus(version, kind, prompt, text) -> Stimulus` in [`stimuli.py`](backend/src/voice_toolbox/stimuli.py)) and have both the worker and `GET /stimuli` use it. This keeps the endpoint's feature resolution identical to what the analysis pipeline actually extracts.

**Frontend helper shape.** `allowedStimuli(goals, stimuli)` returns the subset of `stimuli` that are allowed. It builds the union of required features across all components of all goals (each component contributes its `required_features`), then keeps a stimulus if `stimulus.features` contains **at least one** of those features (union overlap). With no goals, no stimulus is allowed — the product flow guarantees a goal at the session screen (onboarding forces creation; the `RequireGoal` route guard enforces it), so callers treat the no-goals case as an error. Pure and unit-testable.

**SessionFlow wiring.** `SessionFlow` already fetches stimuli (V1 during dev). Add a `listGoals()` query, compute `allowedStimuli(goals, stimuli)`, and use the allowed set when finding the `/a/` stimulus. If the user's goals don't allow `/a/` (not possible with the current goal set, but defensive), the flow shows a clear message rather than silently failing. Behavior for existing users is unchanged.

## 4. Changes by area

### 4.1 Backend

- [`stimuli.py`](backend/src/voice_toolbox/stimuli.py): add `match_stimulus(version, kind, prompt, text) -> Stimulus` shared helper (raises `KeyError`/`ValueError` when no match).
- [`workers/analysis.py`](backend/src/voice_toolbox/workers/analysis.py): refactor `_to_stimulus` to call the shared `match_stimulus`.
- [`api/stimuli.py`](backend/src/voice_toolbox/api/stimuli.py): `StimulusOut` gains `features: list[str]`; `list_stimuli` resolves each row's features via `match_stimulus`.
- [`api/goals.py`](backend/src/voice_toolbox/api/goals.py): `ComponentOut` gains `required_features: list[str]`; add a resolver that returns `[config["feature_id"]]` for `zone_target` and `get_goal_type(...).required_features` otherwise. Apply in `list_goals`, `get_goal`, `add_component`, `update_component` (all return `ComponentOut`).

### 4.2 Frontend

- [`api/stimuli.ts`](frontend/src/api/stimuli.ts): `Stimulus.features: string[]`.
- [`api/goals.ts`](frontend/src/api/goals.ts): `GoalComponent.required_features: string[]`.
- **New** [`lib/allowedStimuli.ts`](frontend/src/lib/allowedStimuli.ts): pure `allowedStimuli(goals, stimuli)` helper.
- **New** [`lib/allowedStimuli.test.ts`](frontend/src/lib/allowedStimuli.test.ts): unit tests.
- [`session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx): fetch goals, compute allowed stimuli, gate the `/a/` lookup.

### 4.3 Docs

- [`backend/README.md`](backend/README.md): describe the goal–stimulus feature-coupling contract (features produced vs. features required; per-component "any" rule).
- In-code docstrings in [`goals/types.py`](backend/src/voice_toolbox/goals/types.py), [`stimuli.py`](backend/src/voice_toolbox/stimuli.py), [`api/stimuli.py`](backend/src/voice_toolbox/api/stimuli.py), [`api/goals.py`](backend/src/voice_toolbox/api/goals.py) updated to reference the coupling.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §7.1 `GET /stimuli` | Returns stimulus metadata | Adds `features` to the response | The frontend needs each stimulus's produced features to compute allowed stimuli; features are already defined in the code registry, so this is a read-only exposure, not a schema change |
| §7.1 `GET /goals` | Returns goal + components | Adds `required_features` per component | The frontend needs each component's effective required features; resolved from the goal-type registry (and `config.feature_id` for `zone_target`) |

## 6. Test plan

| Area | Approach |
|---|---|
| `match_stimulus` | resolves a V1 and V2 row (incl. a CAPE-V text) to the matching definition; raises on no match |
| `GET /stimuli` | each returned stimulus has a `features` list matching the registry (e.g. `a_v1` → 8 features, `i_v2` → 3, `sentence_v2_*` → 3); existing version-filter tests still pass |
| `GET /goals` | each component returns `required_features`; `f0_target` → `[f0_mean_sustained]`; `resonance_trend` → `[f1_a, f2_a, f3_a]`; `zone_target` → `[config.feature_id]` (e.g. `[f0_sd_speech]`) |
| Frontend helper | `allowedStimuli` returns `/a/` + sentences for an f0_target goal (pitch is measurable in sustained + connected speech); returns `/a/` + sentences for androgyny; returns no stimuli when no goals; excludes a stimulus that produces no required feature |
| SessionFlow | existing 3-trial `/a/` flow still passes (V1, f0_target goal) |

## 7. Definition of done

- [ ] `GET /stimuli` returns `features` per stimulus, resolved via a shared `match_stimulus` helper also used by the analysis worker
- [ ] `GET /goals` returns effective `required_features` per component (incl. `zone_target` → `config.feature_id`)
- [ ] Frontend `Stimulus` and `GoalComponent` types carry the new fields
- [ ] `allowedStimuli` helper in `frontend/src/lib` with unit tests
- [ ] `SessionFlow` computes allowed stimuli and gates the `/a/` lookup; existing dev flow unchanged
- [ ] Backend README + in-code docs updated for the goal–stimulus coupling (triage note)
- [ ] Backend `pytest -q` green; frontend Vitest green (PowerShell per AGENTS.md); `tsc -b` + `eslint` clean
- [ ] This spec ships in the same PR; issue #73 "Spec reference" updated; PR ends with `Closes #73`

## 8. Open questions / deferred

- **Backend vs. frontend computation** — resolved: frontend helper (per issue text, only `SessionFlow` needs it today; the helper is reusable for #72 and beyond). A backend endpoint is deferred unless a second consumer appears.
- **Coupling rule** — resolved: union overlap — a stimulus is allowed if it produces at least one feature any component requires, because the androgyny goal's features span sustained + speech stimuli that no single stimulus produces. (Clarified in #72: the earlier "all of one component" reading hid sentences/passages from pitch goals.)
- **`zone_target` effective features** — resolved: use `config["feature_id"]`, not the descriptive `required_features` union.
- **No-goal case** — resolved: no stimuli allowed — the product flow guarantees a goal at the session screen (onboarding forces creation; the `RequireGoal` route guard enforces it), so callers treat the no-goals case as an error.
- **V1 vs V2 in `SessionFlow`** — unchanged: still requests V1 during dev; switching to V2 is #72 UX work.