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
- **Layout:** `backend/` (FastAPI + SQLAlchemy), `frontend/` (React 19 + Vite +
  TanStack Query), `e2e/` (smoke check script), `plans/` (specs), `infra/`
  (docker-compose). Route guards live in `frontend/src/auth/guards.tsx`; the
  API client (in-memory token, refresh-on-401) is `frontend/src/api/client.ts`.
- **Keep READMEs up to date.** Stale READMEs make it harder for developers to install and contribute to Pastel. Whenever you make a major architectural change or update dependencies, inspect the README.md files for out of date information and update it accordingly.