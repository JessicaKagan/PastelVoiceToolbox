# Issue: #16 — Recording level meter during capture

**Parent spec:** [`plans/mvp_plans/m3-frontend-recording-flow.md`](plans/mvp_plans/m3-frontend-recording-flow.md) — §9 (session recording flow)
**Issue:** [#16 — Recording level animation during capture](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/16)
**Board:** Size 2 (suggested — confirm on the board), Priority P2
**Status:** Draft

## 1. Summary

While a trial is recording, the user gets no visual confirmation that the mic hears them. This ticket exposes a per-chunk RMS level callback from `capture.ts`'s `onaudioprocess` and renders a level meter in the trials card while `trialPhase === 'recording'`, so the user sees their voice register before they stop. Supportive-UX polish (backlog "Recording level animation"); no measurement or backend change.

## 2. Scope

### 2.1 In scope

- `startRecording(stream, onLevel)` — **required** `onLevel(rms: number)` callback invoked once per `onaudioprocess` chunk with that chunk's RMS (reuse `rms` from `lib/stats`).
- A level meter rendered in the trials card while `trialPhase === 'recording'`, driven by `onLevel`; level resets to 0 on stop and on unmount.
- A pure RMS → 0–1 display normalization helper in `lib/stats.ts` (dB-based curve) with unit tests.
- Accessibility: `role="meter"` + `aria-valuenow/min/max`; pulsing decoration `aria-hidden`; `motion-reduce:` disables the pulse.

### 2.2 Out of scope / deferred

- Real-time pitch/resonance analysis (backlog "Real-time feedback", spec §12 — separate feature).
- AudioWorklet migration (capture.ts design note; contained future change).
- Any backend/API/schema change; meter outside the recording phase (e.g., the review screen); changing the ScriptProcessor buffer size or sample rate; i18n/copy centralization.

## 3. Approach

**`capture.ts`:** change the signature to `startRecording(stream: MediaStream, onLevel: (rms: number) => void): Recorder`. In `onaudioprocess`, after pushing the chunk, call `onLevel(rms(chunk))` (import `rms` from `../lib/stats` — the same helper the stop-time silence check uses, so the meter and the check agree). The callback is **required**, not optional: `startRecording` has exactly one production caller (`SessionFlow`), which this PR updates, and the test mock is argument-agnostic — there is no external consumer to protect, and a required param makes a forgotten callback a compile error rather than a silent no-op. The callback fires at the ScriptProcessor cadence (4096 samples ≈ 10.7 Hz at 44.1 kHz); the UI smooths with a CSS transition, no rAF.

**Normalization (`lib/stats.ts`):** add `levelToDisplay(rms: number): number` mapping raw RMS to 0–1 on a perceptual dB curve so quiet speech stays visible: `db = 20 * log10(rms + 1e-6)`, `display = clamp((db + 50) / 40, 0, 1)` (i.e., −50 dB…−10 dB → 0…1; −50 dB ≈ RMS 0.003, −10 dB ≈ RMS 0.316). Linear mapping was rejected: normal speech RMS (≈0.01–0.15) would pin the meter near the bottom.

**`SessionFlow.tsx`:** add `level` state (0–1 display value). `handleStartRecording` passes `(rms) => setLevel(levelToDisplay(rms))` to `startRecording`; `handleStopRecording` and the unmount cleanup reset `level` to 0. Render the meter in the trials card's `CardContent` while `trialPhase === 'recording'`, alongside the Stop button (the "Trial N of 3" header stays), same pattern as `RecordingReview`.

**New component `frontend/src/session/LevelMeter.tsx`:** presentational, props `{ level: number }` (0–1). Renders a horizontal bar whose fill width scales with `level` (`role="meter"`, `aria-valuemin={0}`, `aria-valuemax={1}`, `aria-valuenow={level}`) plus a decorative pulsing dot (`aria-hidden`, `motion-reduce:animate-none`). No state, no API calls — values come from `SessionFlow`, matching the `RecordingReview`/`SelfRating` pattern.

## 4. Changes by area

### 4.1 Frontend

- [`frontend/src/audio/capture.ts`](frontend/src/audio/capture.ts): add required `onLevel` param; call it per chunk with `rms(chunk)`.
- [`frontend/src/lib/stats.ts`](frontend/src/lib/stats.ts): add `levelToDisplay` (dB curve, clamped).
- [`frontend/src/session/LevelMeter.tsx`](frontend/src/session/LevelMeter.tsx) (new): presentational meter, props `{ level }`.
- [`frontend/src/session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx): `level` state; pass `onLevel`; render `LevelMeter` during recording; reset on stop/unmount.
- [`frontend/src/session/SessionFlow.test.tsx`](frontend/src/session/SessionFlow.test.tsx): update mock to capture `onLevel`; new tests (§6).
- [`frontend/src/lib/stats.test.ts`](frontend/src/lib/stats.test.ts): unit tests for `levelToDisplay`.

### 4.2 Backend / data

None. No endpoint, model, or migration changes.

## 5. Deviations from the master spec

None. M3 §9 doesn't specify capture-time feedback; this adds a supportive indicator without changing the recording path, the client-side checks, or the server-authoritative quality model.

## 6. Test plan

| Area | Approach |
|---|---|
| `levelToDisplay` | 0 → 0; quiet (RMS 0.003) → small but > 0; loud (RMS 0.5) → 1; clamped at both ends; monotonic |
| Meter renders during recording | start recording → `LevelMeter` visible inside the trials card (header still "Trial N of 3") |
| Meter reflects level | mock `startRecording` captures `onLevel`; invoke `onLevel(0.05)` → `aria-valuenow` updates; invoke `onLevel(0)` → 0 |
| Level resets on stop | after stop, meter unmounts / level back to 0 |
| `onLevel` passed | `startRecording` called with a function as its second argument |
| Existing suite | all current SessionFlow tests stay green (the mock ignores the new arg) |

## 7. Definition of done

- [ ] Meter visible during recording, driven by live RMS; resets on stop/unmount
- [ ] `role="meter"` semantics + `motion-reduce` respected
- [ ] `levelToDisplay` unit-tested; SessionFlow meter tests green
- [ ] Backend untouched; frontend Vitest suite green (run via PowerShell per AGENTS.md), `tsc -b` and `eslint` clean
- [ ] This spec ships in the same PR; issue #16 "Spec reference" updated; PR ends with `Closes #16`

## 8. Open questions / deferred

- **Meter style** (bar vs. pulsing ring vs. both): resolved in-PR — horizontal bar + decorative pulse dot; the informative element is the bar.
- **dB curve constants** (−50…−10 dB): implementation detail, adjustable; `levelToDisplay` is the single place to tune.
- **Board Size/Priority**: the `projects` toolset wasn't exposed in the drafting session; spec assumes Size 2 / P2 — confirm on the board.
