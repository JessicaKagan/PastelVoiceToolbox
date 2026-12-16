# Issue: #84 — Improve the quality section of the session report

> **Parent spec:** [`plans/mvp_plans/m4-report-dashboard.md`](plans/mvp_plans/m4-report-dashboard.md) — §5.2 report screen; quality checks per [`plans/mvp_plans/m1-analysis-core.md`](plans/mvp_plans/m1-analysis-core.md) §6 (spec §5.3)
> **Issue:** [#84](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/84)<br>
> **Board:** Size 3, Priority P1 (mirror the board; the board is the source of truth)<br>
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*<br>
> **Agents:** read this issue via `gh issue view 84` — never fetch the URL (private repo)

## 1. Summary

The report screen's Quality card prints raw check slugs and statuses straight from the backend `CHECKS` list, with no explanation of what each check means or how to fix a failure. This ticket reworks the card so each trial shows either a single "All quality checks passed" message or the specific checks that failed — pretty-printed, with a severity icon and a toggletip explaining what the check measures and how to ensure future trials pass. **Frontend-only; the backend report contract is unchanged.**

## 2. Scope

### 2.1 In scope

- Rework the Quality card in [`frontend/src/report/ReportScreen.tsx`](../frontend/src/report/ReportScreen.tsx):
  - Per-trial **"All quality checks passed"** state when every check is `pass`.
  - Per-trial **failed-checks list** (`flag` + `reject`) with pretty names, severity icons, and a toggletip per check.
  - Minimal **"no trials" empty state** (all recordings deleted, or none exist).
- New [`frontend/src/report/qualityChecks.ts`](../frontend/src/report/qualityChecks.ts) module: `CHECK_INFO` map (internal check name → pretty label + toggletip content) and severity-icon metadata.
- Frontend tests for the new states; update existing ReportScreen tests.
- This spec.

### 2.2 Out of scope / deferred

- **Audio playback from the report screen** — deferred to a separate ticket (streaming + bandwidth/devops questions; see §8).
- **Purge-worker cleanup of all-deleted sessions and session-deletion UX** — deferred to a separate ticket (see §8).
- **Showing the raw `detail`/debugging message to users** — never shown (see §3.3).
- **Any backend changes** — the report endpoint contract is unchanged.
- Any changes to report screen sections outside the Quality card, or to other screens (issue's explicit out-of-scope).
- More detailed user-facing documentation of the quality checks beyond toggletips (issue's explicit out-of-scope).

## 3. Approach

### 3.1 Data flow (unchanged)

`GET /sessions/{id}/report` returns per-recording `quality` = `{passed, checks, flags}` (stored by the analysis worker in [`workers/analysis.py`](../backend/src/voice_toolbox/workers/analysis.py)). `checks` maps internal names → `pass`/`flag`/`reject`. The `detail` strings are **not persisted** (the worker stores only `passed`/`checks`/`flags`), so the frontend renders entirely from `checks`; the `flags` list continues to be ignored by the UI. No backend change.

### 3.2 The `CHECK_INFO` map — frontend translation (decision)

**Decision: translate on the frontend.** A new module `frontend/src/report/qualityChecks.ts` exports:

```ts
export interface CheckInfo {
    label: string;      // pretty, user-facing name (draft — owner-refinable)
    measures: string;   // what the check measures (toggletip part 1)
    howToFix: string;   // how to ensure future trials pass (toggletip part 2)
}
export const CHECK_INFO: Record<string, CheckInfo> = { /* 7 checks */ };
```

**Rejected:** backend-owned translation (a name map in the API response). Rationale: the check set is small and stable (7 checks in [`quality/checks.py`](../backend/src/voice_toolbox/quality/checks.py)); user-facing copy belongs in the frontend where the owner authors it (issue #82 precedent); the toggletip prose would bloat the API response; no schema/API change needed.

### 3.3 The `detail` message — never shown (decision)

The raw detail strings (e.g. "SNR 18.3 dB below 20.0 dB") are debugging messages, not user copy. They are not stored, and we do **not** add storage for them. The toggletip content (§3.5) carries the user-facing explanation.

### 3.4 Severity icons (decision)

Icons live in a **central module** [`frontend/src/components/ui/icons.tsx`](../frontend/src/components/ui/icons.tsx) (issue #84 review — Pastel will reuse these, so they are not inlined per-screen), **no new icon dependency** (consistent with issue #82's no-lucide decision):

- `flag` → `WarningIcon` (triangle), `text-amber-600`
- `reject` → `RejectIcon` (X-circle), `text-destructive`
- All-passed state → `CheckIcon` (check-circle), `text-emerald-600`

The toggletip's info glyph also moves to the central module (`InfoIcon`), removing the inline SVG in `toggletip.tsx`.

### 3.5 Toggletip content — key points (owner authors the prose)

Per issue #82 precedent (§3.3 of [`plans/issue-82-toggletip.md`](plans/issue-82-toggletip.md)), the implementer writes concise factual draft content from these key points; the owner reviews/refines the final copy before merge. The toggletip trigger's accessible name follows the pattern "What does {label} mean?".

| Check (internal) | Pretty label (draft) | Key points: what it measures | Key points: how to fix |
|---|---|---|---|
| `sample_rate` | Sample rate | Recording must be at least 44.1 kHz; lower rates lose high-frequency detail needed for formant analysis | Use a mic/interface that records at 44.1 kHz or higher; check device settings |
| `duration` | Duration | Recording must be long enough for reliable analysis (vowel ≥1.5 s, sentence/passage ≥2.5 s) | Record the full prompt; don't cut off early; pause before and after |
| `clipping` | Clipping | Peak amplitude must stay below 0.99; clipping distorts the signal when it exceeds the digital maximum | Lower input gain/mic volume; move away from the mic; re-record |
| `snr` | Signal-to-noise ratio | How much louder the voice is than background noise; needs ≥20 dB (25 dB marginal) | Record in a quiet room; reduce background noise (fans, AC); speak closer to the mic; re-record |
| `voiced_frames` | Voiced frames | Fraction of frames with detectable voicing; needs ≥50% for vowels, ≥30% for sentences/passages | Speak clearly and continuously; avoid whispering; keep the voice steady; re-record |
| `formant_confidence` | Formant stability | Formants F1–F3 should be stable across the sustained vowel; wild variation makes formant measurements unreliable | Sustain the vowel steadily; avoid pitch slides/vibrato during the sustained portion; re-record |
| `device_change` | Recording device | This recording was made on a different device than previous sessions; cross-device comparisons may be invalid | Use the same mic/device for all sessions; if you switched, note that comparisons may be affected |

### 3.6 Quality card states

Per trial (`quality-trial-{index}`):

1. **All passed** — every check is `pass`: show a check-circle icon + "All quality checks passed" message.
2. **Some failed** — at least one check is `flag` or `reject`: show **only** the non-PASS checks, each as icon + pretty label + toggletip. PASS checks are hidden.
3. **No trials** — `report.recordings` is empty (all deleted or none): show a "no trials" message in the card.

The per-trial Delete/Undo affordance is unchanged. Stable test hooks: keep `data-checks`; add `data-quality-state="passed"|"failed"` on the trial, and `data-check-name` / `data-check-result` on each check row (tests assert via data attributes, not copy — per the existing test file's design note).

## 4. Changes by area

### 4.1 Backend

None.

### 4.2 Frontend

- **New** `src/report/qualityChecks.ts` — `CHECK_INFO` map + severity-icon metadata.
- **New** `src/components/ui/icons.tsx` — central SVG icon set (`CheckIcon`, `WarningIcon`, `RejectIcon`, `InfoIcon`).
- **Edit** `src/report/ReportScreen.tsx` — rework the Quality card (states in §3.6), icons from the central module, toggletips.
- **Edit** `src/components/ui/toggletip.tsx` — use `InfoIcon` from the central module.
- **Edit** `src/report/ReportScreen.test.tsx` — update existing assertions; add coverage for the new states.
- **Edit** `frontend/README.md` — brief note on the quality-card pattern (only if it adds value beyond the existing Toggletips section).

### 4.3 Data / migration

None.

## 5. Deviations from the master spec

None.

## 6. Test plan

| Area | Approach |
|---|---|
| ReportScreen — all passed | Mock all checks `pass`; assert `data-quality-state="passed"` and the "All quality checks passed" message; no individual check rows. |
| ReportScreen — some failed | Mock a mix of `flag`/`reject`; assert `data-quality-state="failed"`, only non-PASS checks rendered, pretty labels shown (raw slugs absent), severity icons via data attributes. |
| ReportScreen — toggletips | Click a check's toggletip trigger; assert the measures/howToFix content is revealed. |
| ReportScreen — empty | Mock `recordings: []`; assert the "no trials" empty state. |
| ReportScreen — delete/undo | Existing tests still pass (Delete/Undo affordance unchanged). |
| Backend | No changes; existing `pytest -q` suite stays green. |

## 7. Definition of done

- [ ] `qualityChecks.ts` exports `CHECK_INFO` for all 7 checks with pretty labels + measures/howToFix key points.
- [ ] Quality card shows "All quality checks passed" when every check passes; otherwise only the failed checks with icons + toggletips.
- [ ] Empty-recordings state handled.
- [ ] Toggletip copy reviewed/approved by the owner (prose authored by owner from the §3.5 key points).
- [ ] Frontend vitest green (PowerShell per AGENTS.md), `tsc -b` + lint clean; backend `pytest -q` green.
- [ ] PR opened with `Closes #84`; issue #84 Spec reference updated to this file; board Status moved to In review.

## 8. Open questions / deferred

- **Audio playback from the report screen** — deferred to a separate ticket (streaming + bandwidth/devops questions).
- **All-trials-deleted cleanup + session deletion** — deferred to a separate ticket (purge-worker cleanup of sessions with no active recordings; whether users can delete a session from its report screen).
- Whether the "no trials" empty state should also appear on the Measurements/Contour cards — out of scope here (Quality card only).
- Migrating `SessionFlow.tsx`'s inline checkmark to the central icons module — deferred (different screen; out of scope for this ticket).