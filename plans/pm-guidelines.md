# Pastel Voice Toolbox — Project Management Guidelines

Recorded 2026-10-27 when tracking moved from `plans/backlog.md` to GitHub
Issues + Projects. 

**Scope:** how Pastel's developers (currently only one) drive feature 
work — triage, specs, and the board. Keep this document short; if a rule stops being
useful, change the rule rather than accumulating exceptions.

## Single source of truth

- **Tracking:** GitHub Issues + Projects ([project 3](https://github.com/users/JessicaKagan/projects/3)).
  Every backlog candidate is an issue on the board with a Status, Priority, and
  Size. There is intentionally **no** second tracking layer: `plans/backlog.md`
  is archived (it records the pre-migration development plans and is not
  updated). `plans/*.md` remain the implementation specs of record.
- **Implementation truth:** each milestone/feature spec in `plans/` is
  spec-driven source of truth — read it before coding, update it if
  requirements were missing or ambiguous (in the same PR as the code).

## Board anatomy (project 3)

| Field | Options | Meaning |
|---|---|---|
| Status | Backlog → Ready → In progress → In review → Done → Released | Workflow state. New items land in **Backlog**. |
| Priority | P0 — P1 — P2 — P3 | **Relative, not deadlines.** P0 = incident/security urgency; P1 = next milestone batch; P2 = planned, no deadline; P3 = someday/watch. |
| Size | 1/2, 1, 2, 3, 5, 8, 13, 20 | **Relative effort**, not hours. **> 8 ⇒ split into subtasks before starting** (13/20 are epic-sized). |

Labels: one `area:*` label per issue (product, measurement, auth-security,
infrastructure, dev-support, frontend) plus `status:research-gated` for the
literature/validation items, and the default `bug` for user-reported defects.

## Issue lifecycle

1. **Created** with the standard body — Context / Requirements / Out of scope /
   Spec reference (blob link to the source spec section) / Triage notes. No
   milestone, no assignee at creation.
2. **Triage** happens on the board: set Priority + Size when the issue is
   created or re-triaged at a milestone boundary. Size/Priority live on the
   board, not in the body.
3. **Accepted** for development: move Status → **Ready** → **In progress**.
4. **Spec** (see next section) is authored, then implementation + tests.
5. **Done** → merged/released → **Released**.

Epics: an issue with Size 13/20 must be split into sub-issues (use GitHub
sub-issues / a parent issue) before work starts; the parent tracks the epic.

## Spec lifecycle — per-ticket, ships with the PR

- When an issue is accepted, the **tech spec is the first deliverable of the
  ticket's work** (before the bulk of implementation — tests follow the spec).
- One spec file per ticket: `plans/issue-<N>-<slug>.md` (e.g.
  `plans/issue-51-verify-recordings.md`), with an `Issue: #N` header at the top
  linking back to the ticket.
- The spec and the code that implements it are merged **in the same PR**; the
  PR description references the issue (`Closes #N`). The issue's "Spec
  reference" line is updated to point at the new spec.
- **Start from the canonical template** [`plans/spec-template.md`](plans/spec-template.md),
  which documents the per-section detail rules.
- **Detail scales with decision surface, not ritual.** Write the smallest spec
  that makes the change reviewable: Size 1/2–2 tickets get a ~20–40 line
  "decision memo" (Summary, Scope, Approach + decisions, Test plan, DoD); Size
  3–5 get the full template; Size 8+ specs also define the sub-task breakdown.
- **Bugs get tiers instead of the full ritual.** T1 (trivial — self-explanatory
  diff, ≈ ≤5 LOC, no UX/behavior/API change): **no spec file**; the PR body is
  the spec (Root cause / Fix / Tests / Verification) and the issue's Spec
  reference reads `PR-only (trivial)`. T2 (standard): the bugfix mini-shape in
  the template appendix. T3 (Size ≥ 5, or UX/behavior/API change, or P0–P1):
  the full template. The tier is set no later than when implementation starts;
  if you find yourself writing a spec to *discover* the fix rather than record
  it, you're over-spec'ing — fall down a tier.
- Large tickets: the spec may define the sub-task breakdown (mirroring the
  sub-issues) and is written before the first sub-PR.

## Milestone triage ritual (~15 min)

At each milestone boundary (or whenever the board gets crowded):

1. Review the board (Status=Backlog, sorted by Priority).
2. Accept → move to Ready. Defer → leave in Backlog. Drop → close with a
   comment explaining why.
3. Re-check Size on anything that grew; split anything > 8.
4. Re-prioritize: P3 → P2 only when it becomes real; P1 is "next batch".
5. For each accepted item, note which spec section it will extend; for bugs,
   set the fix tier (T1 / T2 / T3 — see §"Spec lifecycle").

## Single-maintainer guardrails

- No milestones, no assignees, no iteration sprints — the board Status column
  is the only workflow state.
- Priority and Size are relative comparisons between tickets; never convert
  them to deadlines or hour estimates.
- Prefer the board UI for triage tweaks (Priority/Size are a couple of clicks);
  use the `gh` CLI/API for batch operations if they ever recur.
- Anything not worth a board ticket (a reminder like "TanStack Query is now a
  dependency") does not get an issue.
