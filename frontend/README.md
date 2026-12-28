# Pastel Voice Toolbox — Frontend

React + TypeScript + Vite web app for Pastel's recording flow (M3): auth, onboarding (consent + goal wizard), and the guided session flow (mic gate → stimulus selection → ×3 trials → self-rating → analyze).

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

## Terminology

**"Stimulus" is code-facing (issue #72).** "Stimulus" is a speech/linguistics
research term; in Pastel it means the entire bundle of metadata around a
recording prompt (kind, prompt, text, features, version), not just an
instance of recorded speech. There is no hard rule against ever showing the
word, but as a rule we only use it in user-facing copy if we later write
public-facing documentation about Pastel's technical workings. UI copy uses
friendly terms: "practice prompt", "what you'll record", "vowel / sentence /
passage".


## UX Design and Accessibility
### Toggletips (issue #82)

Pastel is heavy on voice-pedagogy and audio-analysis terminology, but pages
should stay uncluttered. A **toggletip** is a click/touch-activated popover
that explains a term or concept on demand (the [W3C APG toggletip
pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toggletip/)), built on
Radix Popover. The reusable component lives at
`src/components/ui/toggletip.tsx`.

- **Trigger:** an icon-only ⓘ button — the visible affordance for all users.
  The `label` prop is the accessible name only (`aria-label`), not rendered
  as visible text, so screen readers announce e.g. "What does Weight mean?"
  while sighted users see the ⓘ glyph.
- **Dismissal:** trigger re-click, `Escape`, or outside-click — mouse,
  keyboard, and touch all work.
- **The rule — explanation, not configuration.** Toggletips are for
  *explaining* a term or concept inline. If a toggletip needs forms or
  complex controls, that's a sign to use a dialog, extend an existing
  screen, or build a new screen instead.
- **Copy lives in one place (issue #86).** All toggletip prose and
  user-facing feature names live in `src/lib/toggletipContent.ts` — the
  single content repository imported by components across screens (goal
  editors, quality card, measurements card). Add new copy there, not in
  components, so prose can't drift out of sync and future i18n has one
  place to translate.

## Inline documentation convention (issue #93)

The frontend self-documents so future developers and agents can understand each
component without re-deriving it. The convention is three tiers:

1. **Purpose comment** — every source file starts with a one-line comment
   saying what it is (most files already do).
2. **`DESIGN NOTES` header** — only when the file holds non-obvious
   technical/design decisions (a known trade-off, a rejected alternative, an
   invariant that isn't visible in the code). Written in `//`-style comments
   right below the purpose line. Keep it concise and current; **remove anything
   that ceases to be relevant** so it doesn't grow stale or overload readers.
3. **Section comments** — in the large render trees (screens with many
   conditional template regions), a concise comment above each major section
   summarizing *what it renders* and *how it gets its data* (e.g. which query
   or derived value feeds it). These are orientation, not essays — one or two
   lines each.

**Prefer semantic HTML tags.** Reach for the tag that names the content — a
list of items (recent sessions, goals, trials, rating buttons) is `ul`/`ol` +
`li`, a section is `section`, a figure is `figure` — rather than a generic
`div`. When you switch from a generic tag to a semantic tag, **account for the
default and Tailwind styles** (Tailwind v4's preflight resets list styles, so
`ul`/`ol` + `li` render like `div`s, but an element like `button` or `section`
may carry default user-agent styling that needs an explicit class). Pastel
prefers semantic tags where appearance-neutral; when a change would alter
appearance/behavior, add a short comment noting the preferred tag instead of
changing it, so a later pass can adopt it safely.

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
