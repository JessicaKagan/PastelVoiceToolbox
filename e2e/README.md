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

## Notes

- The synthetic WAV includes leading/trailing silence so the SNR quality check
  has a measurable noise floor; a bare pure tone is correctly rejected.
- Each run creates a fresh user (`e2e-<timestamp>@example.com`) and session in
  the dev database.