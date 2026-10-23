# Pastel Voice Toolbox — Frontend

React + TypeScript + Vite web app for the Voice Toolbox recording flow (M3): auth, onboarding (consent + goal wizard), and the guided session flow (mic gate → ×3 /a/ trials → self-rating → analyze).

## Tech stack

- **React 19 + TypeScript + Vite** — app shell and build
- **shadcn/ui** (Tailwind v4 + Radix primitives) — components
- **TanStack Query** — server state (goals, stimuli, sessions, profile)
- **React Hook Form + Zod** — forms and validation
- **React Router** — routing with guard components (`src/auth/guards.tsx`)
- **Vitest + Testing Library** — unit tests
- **ESLint + Prettier** — linting and formatting

## Prerequisites

- Node 24+
- The backend running on `http://localhost:8000` (see `backend/README.md`). The Vite dev server proxies `/api/*` to it.

## Commands

| Command                 | Purpose                                                               |
| ----------------------- | --------------------------------------------------------------------- |
| `npm install`           | Install dependencies                                                  |
| `npm run dev`           | Start the dev server on port 5173 (proxies `/api` → `localhost:8000`) |
| `npm run build`         | Type-check (`tsc -b`) and build for production                        |
| `npm run lint`          | ESLint                                                                |
| `npm run format`        | Prettier (write)                                                      |
| `npm run test -- --run` | Run the Vitest suite once                                             |

## Production build

`npm run build` type-checks (`tsc -b`) and produces `dist/`. In deployment
(M7) the built SPA is served by an **nginx container** ([`Dockerfile`](Dockerfile))
that also reverse-proxies `/api/*` → the API service (`API_UPSTREAM` env var;
see [`nginx.conf.template`](nginx.conf.template)). The API client uses the
origin-relative `/api` base URL, so the same build works behind any reverse
proxy. See [`../README.md`](../README.md) and
[`../plans/m7-deployment.md`](../plans/m7-deployment.md) for the deploy story.

## Running tests

**Windows developers should use Powershell.** The Vitest worker fails to initialize when spawned from `cmd.exe` in this environment (a `TypeError: Cannot read properties of undefined (reading 'config')` at the `describe` level — a terminal artifact, not a test failure). From Powershell:

```powershell
npm run test -- --run
```

To run a single file:

```powershell
npx vitest run src/audio/wav.test.ts
```

## Project layout

```
src/
├── api/          # API client + typed endpoint wrappers (auth, goals, sessions, stimuli, users)
├── audio/        # Web Audio capture + hand-rolled WAV encoder
├── auth/         # AuthContext, token storage, route guards, login/register screens
├── components/   # shadcn/ui components
├── onboarding/   # ConsentScreen, GoalWizard, OnboardingFlow
├── session/      # SessionFlow, SelfRating
└── test/         # Vitest setup
```
