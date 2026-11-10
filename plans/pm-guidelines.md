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

### GitHub access — GitHub MCP (preferred), `gh` fallback

The repo is **private**: unauthenticated HTTP fetch of GitHub resources always
fails. Agents (and anyone scripting) read issues, PRs, and the board through
the **GitHub MCP server** (preferred) or the `gh` CLI (fallback), both with
local credentials. URLs in this repo are for humans; the **issue number is the
canonical handle** — translate any `github.com/JessicaKagan/...` link to the
equivalent MCP tool or `gh` command.

**MCP toolset requirement.** The GitHub MCP server groups tools into
*toolsets*; the default set (`context, repos, issues, pull_requests, users`)
does **not** include `projects`. Board data (Status/Priority/Size) is only
available via MCP when the `projects` toolset is enabled. Recommended for
Pastel: `context,repos,issues,pull_requests,projects,labels` (+ `actions` if
you triage CI). Enabling toolsets is harness-specific — see the
[github-mcp-server docs](https://github.com/github/github-mcp-server); the
exact mechanism is out of scope here.

| Need | GitHub MCP (current consolidated names) | `gh` fallback |
|---|---|---|
| Issue + full thread | `issue_read` (methods `get`, `get_comments`) | `gh issue view <N> --comments` |
| List issues by label | `list_issues` (labels) / `search_issues` | `gh issue list --label area:<area>` |
| Create/update issue, comment | `issue_write`, `add_issue_comment`, `update_issue_comment` | `gh issue create` / `gh issue comment` |
| Sub-issues / parent | `sub_issue_write`, `issue_read` (`get_sub_issues`/`get_parent`) | `gh issue view <N>` (hierarchy) |
| PR + diff | `pull_request_read` (`get`/`get_diff`/`get_files`/`get_reviews`/`get_review_comments`) | `gh pr view <N>` / `gh pr diff <N>` |
| Create/merge PR, review | `create_pull_request`, `merge_pull_request`, `pull_request_review_write` | `gh pr create` / `gh pr merge` |
| Board (project 3) | `projects_list` / `projects_get` (`list_project_items` with `field_names: ["Status","Priority","Size"]`) — requires `projects` toolset | `gh project view 3 --owner JessicaKagan` |
| Board items (Status/Priority/Size) | `projects_get` (as above) | `gh project item-list 3 --owner JessicaKagan --format json` |
| Read repo file / code search | `get_file_contents`, `search_code` | `gh api` / local checkout |
| Branches / commits / file writes | `create_branch`, `list_commits`, `push_files`, `create_or_update_file` | `gh` / git |
| Identity check | `get_me` (context toolset) | `gh auth status` |
| Anything else (e.g. Status-field board queries) | — | `gh api graphql` (Projects v2 is GraphQL) |

If the `projects` toolset isn't enabled, use the `gh` fallback for board data.
If a lookup fails (MCP or `gh`): **stop and ask the human** — never fabricate
issue content, never fall back to a web fetch.

If the repo ever goes public, drop this subsection — the private-repo access
rule exists because the repo is private. The issue-as-source-of-truth
conventions (spec lifecycle, dispatch contract) remain regardless.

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
  > **Note:** older issue bodies (e.g. #9) may still carry the old
  > `plans/mN-<slug>.md` boilerplate from before the template was updated. The
  > current convention is `plans/issue-<N>-<slug>.md` — follow this file, not
  > the stale text in an issue body.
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

## Dispatch prompt contract — when an agent is assigned an issue

When work on an issue is handed to an agent, the prompt is a **contract, not a
tutorial**: the mechanics (MCP/gh access, spec lifecycle, test commands) live
in AGENTS.md and this file, which the agent auto-loads. Four parts:

1. **Target** — repo + issue number (+ one-line title for humans). The number
   is the canonical handle; the agent reads the issue via the GitHub MCP
   (`issue_read`). Do **not** paste the issue body into the prompt — the issue
   is the source of truth and embedding a copy creates drift.
2. **Read-first** — read the issue via the GitHub MCP `issue_read` (methods
   `get` + `get_comments` for the full thread), check the Spec reference
   field, and read the referenced `plans/` specs before writing any code.
3. **Process contract** — no spec yet → author `plans/issue-<N>-<slug>.md`
   with an `Issue: #N` header first (bug tiers apply); spec + code in **one
   PR**; PR description ends with `Closes #N`; the issue's Out-of-scope list
   is binding; if the MCP or `gh` is missing or a lookup fails → stop and ask,
   never fabricate, never fall back to a web fetch.
4. **DoD** — tests green (frontend vitest from PowerShell per AGENTS.md,
   backend `pytest -q`), `tsc -b` + lint clean, PR opened, issue Spec
   reference updated.

Worked example (issue #51):

```text
Work on GitHub issue #51 ("Add usability features for verifying recordings")
in this repo (private — read GitHub data via the GitHub MCP, never by
fetching URLs).

First: read the issue with the GitHub MCP `issue_read` (methods `get` and
`get_comments` for the full thread). If the Spec reference field is empty,
author plans/issue-51-<slug>.md with an "Issue: #51" header per
plans/pm-guidelines.md BEFORE writing code, then read the referenced parent
specs (plans/voice-toolbox-spec.md §3.2, M3 spec §9/§12). Out of scope in the
issue is binding — no scope creep.

Implement the spec; spec + code ship in ONE PR whose description ends with
"Closes #51". Tests: frontend vitest run from PowerShell per AGENTS.md
(cmd.exe breaks the Vitest worker), backend pytest -q, plus tsc -b and lint.
Update the issue's Spec reference line to the new spec.

If the MCP or gh is missing/unauthenticated or a lookup fails, stop and ask —
don't fabricate issue content. DoD: spec, code, green tests, PR with Closes #51.
```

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
