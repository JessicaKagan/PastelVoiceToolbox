# AGENTS.md — Voice Toolbox

Guidance for AI agents (and human developers) working in this repository. This
file is tool-agnostic; per-package setup lives in `backend/README.md`,
`frontend/README.md`, and `e2e/README.md`.

## Testing

### Windows: run frontend tests from PowerShell, not `cmd.exe`

The Vitest worker fails to initialize when spawned from `cmd.exe` on Windows
(the default shell on a fresh setup): every test file dies with
`TypeError: Cannot read properties of undefined (reading 'config')` at the
`describe` level. This is a **terminal artifact, not a test failure** — the
same command succeeds from PowerShell.

If your shell is `cmd.exe` (or unknown), wrap the command explicitly:

```powershell
# From the repository root
powershell -NoProfile -Command "cd frontend; npm run test -- --run"

# Or on one line if already inside frontend/
powershell -NoProfile -Command "npm run test -- --run"
```

From an interactive PowerShell, the plain form is fine:

```powershell
cd frontend
npm run test -- --run                              # full suite
npx vitest run src/onboarding/OnboardingFlow.test.tsx   # single file
```

When a new test failure looks environment-shaped (e.g., the `reading 'config'`
artifact above, or every suite failing at import time), first confirm the
terminal, then re-run via PowerShell before debugging the code.

### Backend (Python / pytest — any shell works)

```bash
cd backend
python -m pytest -q
```

### Frontend type-check / lint (any shell works)

```bash
cd frontend
npx tsc -b     # type-check (part of `npm run build`)
npm run lint   # ESLint — 0 errors expected
```

### E2E smoke check

```bash
# Requires the backend dev server (and frontend, if browser-based); see e2e/README.md
python e2e/e2e_check.py
```

## Working conventions

- **Feature work is spec-driven.** Milestone specs live in `plans/` (e.g.
  `plans/m5-privacy-hardening.md`) and are the source of truth — read the
  relevant spec section before coding, and update the spec if requirements are
  missing or ambiguous.
- **Tracking is issue-based (GitHub).** Backlog and planning live in GitHub
  Issues + Projects ([project 3](https://github.com/users/JessicaKagan/projects/3)):
  every deferred item is an issue with an `area:*` label, Priority (P0–P3) and
  Size (1/2–20) fields, and a board Status (Backlog → Ready → In progress →
  In review → Done → Released). Milestones are NOT tracked as GitHub milestones —
  review the board when speccing a milestone. `plans/backlog.md` is **archived**
  (superseded by GitHub on 2026-10-27) and no longer updated; `plans/*.md`
  remain the specs of record.
- **Specs link to issues and issues to specs.** Issue bodies carry a "Spec
  reference" blob link to the source `plans/*.md` section. When an issue is
  accepted for development, **the tech spec is the first deliverable of the
  ticket's work** — one file per ticket (`plans/issue-<N>-<slug>.md`) with an
  `Issue: #N` header — and ships in the same PR as the implementing code. Full
  conventions: [`plans/pm-guidelines.md`](plans/pm-guidelines.md).
- **Layout:** `backend/` (FastAPI + SQLAlchemy), `frontend/` (React 19 + Vite +
  TanStack Query), `e2e/` (smoke check script), `plans/` (specs), `infra/`
  (docker-compose). Route guards live in `frontend/src/auth/guards.tsx`; the
  API client (in-memory token, refresh-on-401) is `frontend/src/api/client.ts`.
- **Keep READMEs up to date.** Stale READMEs make it harder for developers to install and contribute to Pastel. Whenever you make a major architectural change or update dependencies, inspect the README.md files for out of date information and update it accordingly.
- **Self-documenting frontend components (issue #93).** The frontend uses a
  three-tier inline-documentation convention: (1) a one-line purpose comment at
  the top of every file; (2) a `DESIGN NOTES` header only when the file holds
  non-obvious technical/design decisions — keep it concise and current, and
  remove anything that ceases to be relevant; (3) concise per-section comments
  in the large render trees, summarizing what each template region does and how
  it consumes data. Prefer semantic HTML tags and update previous components as
  needed; when switching from a generic tag to a semantic one, account for the
  default and Tailwind styles (Tailwind v4's preflight resets list styles, so
  `ul`/`ol` + `li` for lists of items), and when a tag change would alter
  appearance/behavior, add a comment noting the preferred tag instead.
  Details: [`frontend/README.md`](frontend/README.md).

### GitHub access (private repo) — GitHub MCP, `gh` fallback

This repo is **private**: unauthenticated HTTP fetch of GitHub resources
(issues, PRs, projects) always fails. Read GitHub data through the **GitHub
MCP server** (preferred) or the `gh` CLI (fallback), both of which use your
local credentials.

- **URLs are for humans, not for fetching.** Whenever you see a
  `github.com/JessicaKagan/...` link in this repo, do NOT fetch it over HTTP —
  translate it to the equivalent MCP tool or `gh` command. The **issue number
  is the canonical handle**.
- **MCP toolset requirement.** The GitHub MCP server groups tools into
  *toolsets*, and the default set (`context, repos, issues, pull_requests,
  users`) does **not** include `projects`. To read the board (Status/Priority/
  Size) via MCP, the server must be configured with the `projects` toolset
  enabled. Recommended for Pastel: `context,repos,issues,pull_requests,
  projects,labels` (+ `actions` if you triage CI). Enabling toolsets is
  harness-specific — see the [github-mcp-server docs](https://github.com/github/github-mcp-server);
  the exact mechanism is out of scope here.
- **MCP tool cheat-sheet** (current consolidated names; older names are kept
  as aliases): `issue_read` (get / get_comments / get_sub_issues / get_parent),
  `issue_write`, `add_issue_comment`, `sub_issue_write`, `pull_request_read`
  (get / get_diff / get_files / get_reviews / get_review_comments),
  `create_pull_request`, `merge_pull_request`, `projects_get` / `projects_list`
  (board items + fields), `get_file_contents`, `search_code`, `create_branch`,
  `push_files`, `get_me`. Full mapping: [`plans/pm-guidelines.md`](plans/pm-guidelines.md).
- **`gh` fallback.** If the `projects` toolset isn't enabled, read board data
  with `gh project item-list 3 --owner JessicaKagan --format json`; use
  `gh api graphql` for board queries. `gh issue view <N> --comments` is the
  fallback for a full thread.
- **If a lookup fails (MCP or `gh`): stop and ask the human.** Never fabricate
  issue content and never fall back to a web fetch.
- **If the repo ever goes public, delete this subsection** — the private-repo
  access rule exists because the repo is private; the issue-as-source-of-truth
  conventions above remain.