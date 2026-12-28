# Issue: #93 — Improve the inline documentation of frontend components

> **Issue:** [#93](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/93)<br>
> **Board:** Size (S), Priority (P — mirror the board; the board is the source of truth)<br>
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*<br>
> **Agents:** read this issue via `gh issue view 93` — never fetch the URL (private repo)

## 1. Summary

Pastel's frontend documents technical/design decisions in a "DESIGN NOTES"
header at the top of most component files, but the coverage is inconsistent:
a handful of components (notably the goal-component editors and
`RecordingReview`) have no DESIGN NOTES at all, the largest render trees
(`DashboardScreen`, `SessionFlow`, `ReportScreen`, `GoalWizard`,
`GoalManagementScreen`) lack concise per-section comments, and there is no
written convention codifying when a file header vs. a section comment is
warranted. This ticket makes the frontend better at self-documenting by (1)
writing and recording that convention, (2) filling the missing file headers,
(3) adding concise section-level comments to the biggest screens, and (4)
making a conservative, appearance-neutral semantic-tag pass where Tailwind v4's
preflight makes list tags safe. **Comments and structure only — no
functionality or appearance change, no test breakage, no backend change.**

## 2. Scope

### 2.1 In scope

- Author and record a **frontend documentation convention** in
  [`frontend/README.md`](../frontend/README.md) and [`AGENTS.md`](../AGENTS.md):
  every frontend source file gets a one-line purpose comment; files with
  non-obvious technical/design decisions get a `DESIGN NOTES` header
  (`//`-style, matching the existing codebase); large render trees get concise
  section comments (`// --- <section> ---`) above each major template region,
  with an emphasis on *high-level summaries* and how the section consumes data.
- Add `DESIGN NOTES` file headers to the files currently missing them:
  - [`editors/F0ComponentEditor.tsx`](../frontend/src/goals/editors/F0ComponentEditor.tsx)
  - [`editors/ResonanceComponentEditor.tsx`](../frontend/src/goals/editors/ResonanceComponentEditor.tsx)
  - [`editors/ZoneComponentEditor.tsx`](../frontend/src/goals/editors/ZoneComponentEditor.tsx)
  - [`editors/WeightField.tsx`](../frontend/src/goals/editors/WeightField.tsx)
  - [`editors/EditorActions.tsx`](../frontend/src/goals/editors/EditorActions.tsx)
  - [`session/RecordingReview.tsx`](../frontend/src/session/RecordingReview.tsx) (currently no header at all)
- Add concise section-level comments to the largest render trees:
  `DashboardScreen`, `GoalManagementScreen`, `SessionFlow`, `GoalWizard`,
  `ReportScreen`.
- **Conservative semantic-tag pass** where appearance-neutral: Tailwind v4
  preflight resets default list styles, so wrapping list-of-items sections in
  `ul/ol` + `li` (Recent sessions, goal lists, trial lists, rating buttons,
  failed-checks list) is safe. Where a semantic tag would be *preferred* but a
  change is risky, add a comment noting the preferred tag rather than changing
  markup.
- This spec.

### 2.2 Out of scope / deferred

- **Any functionality or appearance change.** The issue's out-of-scope is
  binding: this is a comments/structure ticket. Semantic-tag changes are
  limited to the provably appearance-neutral list case; anything else is
  documented in a comment and deferred.
- **Test breakage.** No behavior changes, so no test changes are expected; the
  existing suites must stay green.
- **Backend documentation** — explicitly out of scope (a future review is
  acknowledged in the issue).
- **Trimming existing large DESIGN NOTES headers** (e.g.
  [`SessionFlow.tsx`](../frontend/src/session/SessionFlow.tsx)) beyond pointing
  at specs — the convention records the "monitor and keep current" best
  practice, but rewriting existing headers is out of scope for this pass.

## 3. Approach

### 3.1 The documentation convention (decision)

**Decision: adopt a two-tier comment model.** Tier 1 is a one-line purpose
comment at the top of every file (most already have this; the editors get it as
part of their DESIGN NOTES). Tier 2 is a `DESIGN NOTES` header (only when the
file has non-obvious technical/design decisions — the existing `//`-style
block, kept up to date). Tier 3 is a per-section comment (`// --- Goals list
---`) used only in the largest render trees, placed above each major template
region, written as a concise high-level summary of *what the section does and
how it gets its data*.

The rule we record: **file header for decisions, section comment for
orientation, inline comment for a non-obvious local choice** (inline comments
are already used well for `data-*` attributes and issue references).

### 3.2 Semantic-tag pass — conservative and provably neutral

Tailwind v4's preflight sets `list-style: none` and resets padding/margin on
`ul`/`ol`, so converting an existing `div`-based list row into
`ul`/`ol` + `li` with the same classes renders identically. We apply it only
where the structure is a genuine list:

| File | Section | Change |
|---|---|---|
| `DashboardScreen` | Recent sessions | `ul` + `li` per session |
| `DashboardScreen` | Goals list rows | `ul` + `li` per goal |
| `GoalWizard` | Direction buttons | `ul` + `li` per direction |
| `ReportScreen` | Quality trials list | `ol` + `li` per trial (ordinal) |
| `ReportScreen` | Failed-checks list | already `ul`/`li` (verified, left as-is) |
| `SelfRating` | Rating buttons | `ol` + `li` per rating (ordinal) |

Each conversion keeps the exact existing className on the row and adds the
minimal wrapper; where flex/gap layout relied on the parent `div`, the wrapper
`ul`/`ol` inherits `flex flex-col gap-*` instead. Where a conversion is not
provably neutral, we add a `// <section> is a <tag>-shaped list` comment and
defer.

### 3.3 Header content — concise, decision-focused

DESIGN NOTES for the editor files mirror the existing style of
[`useComponentEditor.ts`](../frontend/src/goals/editors/useComponentEditor.ts):
what the editor edits, its schema, and any preserved-behavior note (e.g.
`F0ComponentEditor` preserves `direction` on save; `ZoneComponentEditor`
preserves `feature_id`). `RecordingReview` gets a header explaining it is a
presentational sub-step of the trial phase, owning no state of its own.

## 4. Changes by area

### 4.1 Backend

None.

### 4.2 Frontend

- **Edit** `src/goals/editors/F0ComponentEditor.tsx`, `ResonanceComponentEditor.tsx`,
  `ZoneComponentEditor.tsx`, `WeightField.tsx`, `EditorActions.tsx` — add DESIGN NOTES headers.
- **Edit** `src/session/RecordingReview.tsx` — add purpose comment + DESIGN NOTES.
- **Edit** `src/dashboard/DashboardScreen.tsx`, `src/goals/GoalManagementScreen.tsx`,
  `src/session/SessionFlow.tsx`, `src/onboarding/GoalWizard.tsx`, `src/report/ReportScreen.tsx`,
  `src/session/SelfRating.tsx` — add section-level comments and the semantic-list conversions above.
- **Edit** `frontend/README.md` and `AGENTS.md` — record the documentation convention.
- **Edit** this spec.

### 4.3 Data / migration

None.

## 5. Deviations from the master spec

None.

## 6. Test plan

| Area | Approach |
|---|---|
| No test changes expected | This ticket is comments/structure-only; existing suites must stay green. |
| Semantic-list conversions | The changed screens' existing tests assert via `data-testid`/`data-*` attributes and copy, not tag names — re-run them to confirm no breakage. |
| Frontend | `powershell -NoProfile -Command "cd frontend; npm run test -- --run"` (PowerShell per AGENTS.md — cmd.exe breaks the Vitest worker). |
| Static checks | `cd frontend; npx tsc -b` and `npm run lint` — both must be clean. |

## 7. Definition of done

- [ ] `plans/issue-93-frontend-documentation.md` exists (this file) with `Issue: #93` header.
- [ ] The documentation convention is recorded in `frontend/README.md` and `AGENTS.md`.
- [ ] All five editor files + `RecordingReview` have DESIGN NOTES headers.
- [ ] Section-level comments added to `DashboardScreen`, `GoalManagementScreen`, `SessionFlow`, `GoalWizard`, `ReportScreen`.
- [ ] Conservative semantic-list conversions applied where provably neutral; comments noting preferred tags added elsewhere.
- [ ] Frontend vitest green (PowerShell per AGENTS.md), `tsc -b` + lint clean.
- [ ] PR opened with `Closes #93`; issue #93 Spec reference updated to this file; board Status moved.

## 8. Open questions / deferred

- **Broader semantic-tag adoption** (e.g. `section`/`figure` for cards, `<time>` for dates) is not provably appearance-neutral in all cases — noted via comments and deferred to a follow-up.
- **Trimming existing large DESIGN NOTES headers** is deferred; the convention records the "keep current / remove stale" practice for future passes.