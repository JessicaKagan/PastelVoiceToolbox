# End-to-end checks

Smoke tests that exercise the full API contract through the Vite proxy — the
baseline for future E2E test infrastructure (M3 e2e review).

## Prerequisites

- Backend running on port 8000 (`cd backend && python -m uvicorn voice_toolbox.api.app:app --port 8000`)
- Vite dev server running on port 5173 (`cd frontend && npm run dev`), proxying `/api` → `localhost:8000`
- Postgres container up (`docker compose up -d` in `infra/`)

## Run

```powershell
python e2e/e2e_check.py
```

Walks: register → `/users/me` → consent → stimuli → goal → session → WAV
upload (transcoded to FLAC) → ratings → analyze → status poll. Exits non-zero
on the first failed check.

### Against a deployed app (no local backend/frontend needed)

Point the script at the production origin with the `--base-url` flag (or the
`PASTEL_E2E_BASE_URL` env var):

```powershell
# PowerShell (flag — simplest):
python e2e/e2e_check.py --base-url https://<appname>.ondigitalocean.app/api

# PowerShell (env var — session-scoped, so set it in the same command):
$env:PASTEL_E2E_BASE_URL="https://<appname>.ondigitalocean.app/api"; python e2e/e2e_check.py
```

Precedence: `--base-url` flag > `PASTEL_E2E_BASE_URL` env var > local Vite
proxy (`http://localhost:5173/api`). On failure the script prints the HTTP
status and the base URL it was hitting, so a `connection refused` against
`localhost:5173` means the flag/env var didn't take effect.

## Notes

- The synthetic WAV includes leading/trailing silence so the SNR quality check
  has a measurable noise floor; a bare pure tone is correctly rejected.
- Each run creates a fresh user (`e2e-<timestamp>@example.com`) and session in
  the dev database.
- The same check runs against a **deployed** app via `--base-url` (see above) —
  the audio upload → analysis → contour walk is contract-independent of how
  the stack is hosted. This is the deploy smoke test in the M7 definition of
  done.