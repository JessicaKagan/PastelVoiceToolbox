# Pastel — Ticket Spec Template

The **issue → spec bridge**. When a ticket is accepted (pm-guidelines.md:
"Issue lifecycle" step 4), the tech spec is the **first deliverable of the
ticket's work**. Copy this file to `plans/issue-<N>-<slug>.md`, fill it in,
and ship it in the **same PR** as the implementing code; update the issue's
"Spec reference" line to point at the finished file.

**What a ticket spec is for:** to record the decisions a developer needed to
implement and test a ticket without re-reading the issue thread. It is *not*
the issue restated, and it is *not* the master spec re-derived — it is the
narrow slice of decisions that separate "what/why" from "how".

---

## Detail rule — write the smallest spec that makes the change reviewable

The spec file exists to record **decisions**. Sections marked *(required)*
always appear; everything else appears when the ticket is big or complex
enough to need it. If you find yourself writing the spec to *discover* the
fix rather than to *record* it, you are over-spec'ing — trim it.

| Ticket | Spec shape |
|---|---|
| Size 1/2–2 feature, or T2 bugfix | **Decision memo** — Summary, Scope, Approach + decisions, Test plan, DoD; ~20–40 lines |
| Size 3–5 feature, or T3 bugfix | **Full template** below |
| Size 8+ | Full template **+** a "Sub-task breakdown" section mirroring the split issues |
| Trivial bugfix (self-explanatory diff, ≈ ≤5 LOC, no UX/behavior/API change) | **No spec file** — the PR body is the spec (Root cause / Fix / Tests / Verification); the issue's Spec reference reads `PR-only (trivial)` |

**Test plan is a commitment.** Every "known test" promised in the issue body
MUST appear in the spec's test plan — they are promises, not suggestions.

---

# Issue: #N — (short slug)

> **Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §<x.y> <section name>
> #### Required (the section(s) this ticket touches or extends):
> **Issue:** [#N](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/N)<br>
> **Board:** Size (S), Priority (P — mirror the board; the board is the source of truth, this line is for spec readers)<br>
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*<br>
> **Agents:** read this issue via `gh issue view <N>` — never fetch the URL (private repo)

## 1. Summary *(required)*

1–2 sentences: the "what and why" in your own words.

## 2. Scope *(required)*

### 2.1 In scope
### 2.2 Out of scope / deferred

## 3. Approach *(required)*

The decisions. Name load-bearing files, endpoints, state, and fields by their
real names. When a choice was load-bearing, write down the option you chose
and the option you rejected and why. If exactly one implementation is obvious,
one paragraph is enough.

## 4. Changes by area

### 4.1 Backend
### 4.2 Frontend
### 4.3 Data / migration

*(include only the areas the ticket touches)*

## 5. Deviations from the master spec

*(only when this ticket changes what `voice-toolbox-spec.md` says; otherwise write "None")*

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|

## 6. Test plan *(required)*

| Area | Approach |
|---|---|

## 7. Definition of done *(required)*

- [ ] …

## 8. Open questions / deferred

*(optional: items resolved in-PR, follow-up tickets, explicitly deferred decisions)*

---

## Appendix — bugfix mini-spec shape (T2)

`plans/issue-<N>-<slug>.md` for a standard bugfix, ~20–40 lines. Bugs need
**root-cause documentation**, not a design essay:

```markdown
# Issue: #N — <bug slug>

**Parent spec:** <section this bug lives in>
**Issue:** [#N](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/N)
**Tier:** T2 (standard bugfix — see pm-guidelines.md)

## Root cause
The paragraph that would have saved someone a day.

## Impact
Who/what breaks, how bad (feeds Priority).

## Fix
Files + behavior, edge cases.

## Test plan
Regression tests — a bug without a regression test is a bug waiting to return.

## Definition of done
- [ ] Bug reproduced against the fix
- [ ] Regression test(s) green
- [ ] Frontend/backend suites green; E2E smoke check passes
```
