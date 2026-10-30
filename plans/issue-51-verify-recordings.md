# Issue: #51 — Recording verification (listen-back + re-record)

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §3.2 (Core user journey, step 2: session flow); M3 ticket [`plans/mvp_plans/m3-frontend-recording-flow.md`](plans/mvp_plans/m3-frontend-recording-flow.md) — §9 (client-side checks), §12 (trial structure)
**Issue:** [#51 — Add usability features for verifying recordings](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/51)
**Board:** Size 3 (suggested — confirm at triage), Priority P2
**Status:** Draft

## 1. Summary

In the session flow, a trial recording is currently uploaded the moment the user stops it. This ticket adds a per-trial **review step**: the user can listen back to the take locally, re-record it (discarding the take), or use it (upload and advance). The purpose is audio **verification** — reducing accidental poor-quality submissions and reassuring the user their setup works — not to encourage perfecting takes (the balance is a follow-up, §8).

## 2. Scope

### 2.1 In scope

- Listen-back for a just-recorded trial via a local `<audio>` element (no server round-trip).
- **Re-record** action: discard the current take and restart recording on the **same trial**.
- **Use this recording** action: upload the take and advance to the next trial (or self-rating on the last).
- Review available **regardless of raw-audio opt-in** — playback is purely client-side; opt-in only governs server retention after upload (M5 §5.2).
- Client-side check failures keep today's behavior: error message + re-record prompt, **no review step** (M3 §9, "checks are basic only").

### 2.2 Out of scope / deferred

- "Perfect take" guardrails (limiting/surfacing re-record attempts) — explicit follow-up per the issue.
- Server-side quality gating / "poor quality" review — the server stays authoritative (M4 report).
- Editing/trimming audio; reviewing prior takes; multi-trial review.
- Any backend, schema, or endpoint change — none needed.

## 3. Approach

**State:** rename the existing top-level `phase` state to `sessionPhase` (`'mic' | 'consent' | 'trials' | 'rating' | 'analyzing' | 'done'` in [`SessionFlow`](frontend/src/session/SessionFlow.tsx)) so it can't be confused with the new per-trial sub-state. Add `trialPhase: 'idle' | 'recording' | 'review'`, which transitions **only** while `sessionPhase === 'trials'` — the rename is mechanical and touches no tests (tests drive the UI, not the state variable). Also add `pendingRecording: { blob: Blob; url: string } | null` (the WAV + its object URL). **The existing `isRecording` boolean is removed** — it's fully derivable (`trialPhase === 'recording'`), and keeping both would be dual state that can silently diverge. `isUploading` stays: it's orthogonal (a network op in flight, not a trial sub-state) and drives the Review button's label/disabled state.

**Stop flow** (split out of today's `handleStopRecording`):
1. `recorder.stop()` → run the existing checks unchanged (`MIN_DURATION_SECONDS` 1.5 s, `MIN_RMS` 0.01 — "client-side basics only, M3 §9").
2. **Fail** → `flowError` + `trialPhase: 'idle'`, same `trialIndex` (today's behavior, no review UI — auto-rerecord prompt preserved).
3. **Pass** → `encodeWav(result.samples, result.sampleRate)` → `URL.createObjectURL(wavBlob)` → store in `pendingRecording`, `trialPhase: 'review'`.

**Error semantics:** `flowError` is a message channel, not a state transition — an error never *advances* the trial (the sub-state only moves because the user, or a validated take, moves it). Where an error lands depends on whether a take exists: a failed client-side check discards the take → `trialPhase: 'idle'` (auto-rerecord prompt); a failed upload keeps the take → **stay in `'review'`** (retry Upload or Re-record, audio not lost). There is no error path that silently drops the user into a sub-state they weren't already in.

**New component** [`frontend/src/session/RecordingReview.tsx`](frontend/src/session/RecordingReview.tsx) — **content-only**, swapped into the trials card's `CardContent` in place of the record-button block while `trialPhase === 'review'`. It is *not* a full card and not a new session phase: `SelfRating` renders its own Card because it *is* the `'rating'` session phase; the review is an alternate state *inside* the `'trials'` card, so the existing `CardHeader` ("Sustain /a/", "Trial N of 3") keeps rendering — which is also why no `trialLabel` prop is needed.
- Props: `objectUrl: string`, `isUploading: boolean`, `flowError: string | null`, `onReRecord: () => void`, `onUse: () => void`.
- Renders: `<audio controls src={objectUrl} />`, the error line (upload failures surface here), and two buttons — **Re-record** (outline) and **Use this recording** (primary, disabled while `isUploading`).
- **Callback props are the established pattern:** `SessionFlow` owns all state and passes callbacks down, exactly as `SelfRating` receives `onSubmit`/`isSubmitting`. The component stays fully presentational — no state, no API calls.
- Copy frames verification, not scoring ("Make sure your recording captured what you intended" style) — see §8.

**Actions:**
- **Re-record** (`handleReRecord`): `URL.revokeObjectURL(url)`, clear `pendingRecording`, `trialPhase: 'idle'`. `trialIndex` is untouched — re-records never consume a trial.
- **Use** (`handleUploadFromReview`): `isUploading = true` → `uploadRecording(sessionId, aStimulus.id, pendingRecording.blob)`. Success → revoke URL, clear pending, advance `trialIndex` or → `rating` (unchanged from today). **Failure → `flowError` + stay in `review`** (the take is kept; user can retry Upload or Re-record).

**URL lifecycle:** `SessionFlow` owns it — revoke on re-record, on successful use, and in the unmount cleanup effect.

**Why extracted vs inline (and content-only):** the review state is a distinct render branch (audio element + two actions); extracting it keeps `SessionFlow`'s `trials` render one concern each. Making it a `CardContent` swap rather than a full Card keeps the trials card header in view during review — the user needs "Trial N of 3" context — and keeps the change to `SessionFlow` small.

## 4. Changes by area

### 4.1 Frontend

- [`frontend/src/session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx): rename `phase` → `sessionPhase`; add `trialPhase` + `pendingRecording`; drop `isRecording` (derive `isRecording = trialPhase === 'recording'`); split stop/check from upload; pass `handleReRecord`/`handleUploadFromReview` as callback props; swap `RecordingReview` into the trials `CardContent` when `trialPhase === 'review'`; revoke URL in unmount cleanup.
- [`frontend/src/session/RecordingReview.tsx`](frontend/src/session/RecordingReview.tsx) (new): content-only presentational component, props above.
- [`frontend/src/session/SessionFlow.test.tsx`](frontend/src/session/SessionFlow.test.tsx): update the happy-path test (stop no longer uploads directly) + new tests (§6).

### 4.2 Backend / data

None. No endpoint, model, or migration changes; [`capture.ts`](frontend/src/audio/capture.ts) and [`wav.ts`](frontend/src/audio/wav.ts) unchanged (`RecordingResult` already carries what we need).

## 5. Deviations from the master spec

None. The master spec §3.2 doesn't specify post-stop behavior in detail; this ticket adds a verification step without contradicting §9 (server-authoritative quality) or the "basic-only" client checks.

## 6. Test plan

Every "known test" promised in the issue body appears below.

| Area | Approach |
|---|---|
| Happy path | stop → review step appears **inside the trials card** (header still reads "Trial N of 3") with the audio element → "Use this recording" → `uploadRecording` called once → advance. **Update the existing 3-trial test**, which currently expects the upload immediately after stop |
| Re-record doesn't consume a trial | stop → Re-record (twice) → still "Trial 1 of 3"; on Use, upload called exactly once for the used take |
| Discard previous take | after Re-record, the upload receives only the new take's blob; `revokeObjectURL` called for the discarded URL |
| Listen-back independent of opt-in | session created with `rawAudioOptIn: false` → review step still offers playback; `createSession` still called with the toggle value |
| Failed client checks auto-rerecord | too-short / too-quiet → error text, no upload, no review UI, same trial (existing tests stay green) |
| Upload failure | "Use" fails → `flowError` shown in review, audio element remains, Re-record/retry available |
| Object URL lifecycle | `createObjectURL` called once per passed take; URL revoked on re-record and on unmount. Install doubles in `frontend/src/test/setup.ts` via `Object.defineProperty` (jsdom doesn't implement these methods — there is nothing to `vi.spyOn`) |

## 7. Definition of done

- [ ] Review step renders after every take that passes client checks
- [ ] Listen-back works with raw-audio opt-in off
- [ ] Re-record discards the take and doesn't advance the trial counter
- [ ] "Use this recording" uploads and advances as today; upload failure returns to review with the take kept
- [ ] Client-check failures show the existing error + re-record prompt; no review step
- [ ] Backend untouched; frontend Vitest suite green (run via PowerShell per AGENTS.md), `tsc -b` and `eslint` clean
- [ ] This spec ships in the same PR; issue #51 "Spec reference" updated

## 8. Open questions / deferred

- **Perfect-take balance** (from the issue body): the review copy must not imply quality scoring. A follow-up ticket will decide whether re-record attempts should be surfaced or limited.
- **Copy strings**: resolved at implementation — "Check your recording" header, "Re-record" (outline), "Use this recording" (primary, shows "Uploading" while in flight). Verification framing, not scoring.
- **Server-side quality** stays authoritative (M4) — the review step never overrides or predicts it.
- **Stimulus-guard UX**: if the `/a/` stimulus can't be found at stop time, the flow returns to idle without a specific message (Option B disarm). An explicit user-facing error is deferred to the new-stimuli work (issues #21/#44 in the design notes), when the hardcoded `aStimulus` lookup is replaced.
