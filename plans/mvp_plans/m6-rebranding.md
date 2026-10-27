# M6 Ticket — Rebranding (Appearance & Marketing Copy)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §10 (Frontend Design), §13 (Milestones)
**Depends on:** M1–M5 complete
**Milestone:** M6 of 7 (deployment moved to M7)

---

## 1. Summary

A **quick-pass rebrand** before production deployment: re-skin the existing app with a brand foundation (name, colors, typography, logo), and swap in owner-written marketing copy. No layout redesign, no new screens, no behavioral changes. The theme-token architecture ([`frontend/src/index.css`](frontend/src/index.css) `@theme inline` → `:root`/`.dark` variables) means the entire app re-skins by changing a handful of CSS variables — this is the "quick pass" engine. Marketing copy is **hand-written by the owner** and drops into the copy catalog (§6); the implementer wires it in.

**Why M6 before M7:** the first production deploy (M7) should carry the new branding — one production touch, launch-ready.

---

## 2. Scope

### 2.1 In scope

- **Brand foundation** — product name, theme tokens (light + dark), typography decision, logo/favicon
- **Marketing copy pass** — owner-written copy wired into the surfaces listed in §6
- **Branded assets** — [`frontend/index.html`](frontend/index.html) title/meta/OG tags, [`frontend/public/favicon.svg`](frontend/public/favicon.svg), backend API title
- **Test updates** — any display-copy assertions affected by the copy pass (§8)

### 2.2 Out of scope (deferred / never)

- **Layout or component redesign** — no new screens, no restructured flows, no new nav/header
- **Functional/operational copy** — buttons, labels, error messages, form labels (see §6.2; untouched unless the owner explicitly adds them to the catalog)
- **Privacy/legal copy** — the consent text ([`frontend/src/onboarding/ConsentScreen.tsx`](frontend/src/onboarding/ConsentScreen.tsx)) and the raw-audio opt-in explanation ([`frontend/src/session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx)) are **versioned** per M5 mechanics — rewriting them requires a `CONSENT_VERSION` bump and re-consent. They are not marketing copy; leave them alone in M6.
- **Dark-mode toggle** — the `.dark` theme exists but there is no toggle; adding one is a feature, not a rebrand
- **Landing/marketing page** — the logged-out home ([`frontend/src/App.tsx`](frontend/src/App.tsx) `HomeScreen`) is the only marketing surface; a full landing page is post-M7 product work
- **Package/domain renames** — `voice_toolbox` package names, repo name, DB names stay (M7 deployment concern, not UI rebrand)

---

## 3. Deviations from the master spec (decided 2026-10-19)

| Spec reference | Spec says | M6 does | Rationale |
|---|---|---|---|
| §13 milestones | M6 = Deployment | **M6 = Rebranding; M7 = Deployment** (spec §13 updated) | Rebrand before first production deploy so the launch carries the new branding; rebranding is human-verified, deployment is machine-verified — separate milestones keep each independently verifiable |
| §10.2 screens | Functional screen contents | **Appearance pass only** — theme tokens re-skin existing screens; contents unchanged | Quick pass; no redesign |

M6 introduces **no behavioral or API changes**. The backend is touched only for the cosmetic `FastAPI(title=...)` string (§7.2).

---

## 4. Current state inventory (what the rebrand passes over)

| Surface | Current state | File |
|---|---|---|
| Theme | shadcn/ui neutral base — all neutrals at `oklch(… 0 0)` (zero chroma); brand hue exists **only** in the chart palette (`--chart-1..5`) | [`frontend/src/index.css`](frontend/src/index.css:59) |
| Font | `Inter` declared first in `--font-sans` but **not actually loaded** (no `@fontsource`/Google Fonts import in [`frontend/src/main.tsx`](frontend/src/main.tsx) or CSS) — app renders with the system fallback | [`frontend/src/index.css`](frontend/src/index.css:19) |
| Title | `frontend` (default Vite) | [`frontend/index.html`](frontend/index.html:7) |
| Meta | No description, no OG tags, no manifest | [`frontend/index.html`](frontend/index.html) |
| Favicon | Purple bolt mark (`#863bff`), appears to be a recolored placeholder | [`frontend/public/favicon.svg`](frontend/public/favicon.svg) |
| Product name | "Voice Toolbox" — appears once, in the logged-out home `<h1>` | [`frontend/src/App.tsx`](frontend/src/App.tsx:99) |
| Marketing copy | Home tagline + AuthedHome welcome (see §6.1) | [`frontend/src/App.tsx`](frontend/src/App.tsx:98) |
| Backend title | `FastAPI(title="Voice Toolbox API")` | [`backend/src/voice_toolbox/api/app.py`](backend/src/voice_toolbox/api/app.py:29) |
| Tests | Several suites assert on display copy (see §8) | `frontend/src/**/*.test.tsx` |
| E2E | API-level only — **no copy assertions** | [`e2e/e2e_check.py`](e2e/e2e_check.py) |

---

## 5. Brand foundation

### 5.1 Naming

- **Resolved (2026-10-19):** product name is **"Pastel Voice Toolbox"**; shorthand **"Pastel"** is used wherever a short form is needed (e.g., favicon, OG title, tight UI slots).
- The name flows into: `index.html` `<title>`, the home `<h1>`, OG `og:title`, and the backend API title. The copy catalog (§6) is the single place the name is defined for the implementer.

### 5.2 Theme tokens (the re-skin)

All changes live in [`frontend/src/index.css`](frontend/src/index.css) — the `@theme inline` block maps utilities to the raw variables, so **no component class changes are needed**. Both `:root` (light) and `.dark` must be updated together.

| Token | Role | Rebrand action |
|---|---|---|
| `--primary` / `--primary-foreground` | Buttons, links, active states | **Pastel lavender/violet brand hue** (light + dark) |
| `--accent` / `--accent-foreground` | Secondary emphasis | **Keep neutral** (chrome stays neutral) |
| `--ring` | Focus rings | Match brand hue |
| `--chart-1..5` | F0 gauge, resonance trends, dual-track charts | **Brand-aware pastel palette** — keep hue spread for colorblind distinguishability |
| `--sidebar-primary` / `-foreground` | Dark-mode sidebar active | Match `--primary` |
| Neutrals (`--background`, `--foreground`, `--muted`, `--border`, …) | App chrome | **Keep** (decision: neutral chrome) |

**Resolved (2026-10-19):** neutral chrome + **one lavender/violet accent** applied to `--primary`, `--ring`, `--sidebar-primary`, and the chart palette only.

**Exact values (Option B — medium violet primary, white text):**

Light (`:root`):

| Token | oklch | hex (approx) |
|---|---|---|
| `--primary` | `oklch(0.5 0.16 290)` | `#6B4BF1` |
| `--primary-foreground` | `oklch(0.985 0 0)` | `#FFFFFF` |
| `--ring` | `oklch(0.55 0.15 290)` | `#6E56CF` |
| `--sidebar-primary` | `oklch(0.5 0.16 290)` | `#6B4BF1` |
| `--sidebar-primary-foreground` | `oklch(0.985 0 0)` | `#FFFFFF` |

Dark (`.dark`):

| Token | oklch | hex (approx) |
|---|---|---|
| `--primary` | `oklch(0.75 0.1 290)` | `#A99BE8` |
| `--primary-foreground` | `oklch(0.25 0.08 290)` | `#2A2350` |
| `--ring` | `oklch(0.7 0.12 290)` | `#9A8BE0` |
| `--sidebar-primary` | `oklch(0.75 0.1 290)` | `#A99BE8` |
| `--sidebar-primary-foreground` | `oklch(0.25 0.08 290)` | `#2A2350` |

Charts (both themes):

| Token | oklch | hex (approx) | Hue |
|---|---|---|---|
| `--chart-1` | `oklch(0.6 0.15 290)` | `#7C6FF0` | violet |
| `--chart-2` | `oklch(0.7 0.1 200)` | `#55C2C4` | teal |
| `--chart-3` | `oklch(0.7 0.12 350)` | `#E58FB8` | pink |
| `--chart-4` | `oklch(0.75 0.12 80)` | `#D9B44A` | amber |
| `--chart-5` | `oklch(0.65 0.12 250)` | `#5B8DEF` | blue |

**Favicon color:** `#6B4BF1` (medium violet — reads on light + dark browser chrome).

**Note:** hex values are approximate conversions for the SVG; **oklch is authoritative for the CSS** (the theme is oklch-native).

**Guardrails:**
- **Contrast:** brand hues must keep WCAG AA contrast against their `-foreground` in both themes (the current neutral theme is high-contrast by construction — don't regress it).
- **Charts:** keep ≥5 distinguishable hues; the current palette has good hue spread — shift hues, don't collapse them.
- **No structural CSS:** no new layout rules, no component overrides.

### 5.3 Typography

- **Resolved (2026-10-19):** actually load **Inter** so the declared `--font-sans` stack resolves. Add `@fontsource-variable/inter` (new dependency) and import it in [`frontend/src/main.tsx`](frontend/src/main.tsx) (or CSS `@import`).
- No display font for headings — Inter covers UI + headings.
- Confirm the `--font-sans` stack resolves after loading (the stack already lists `'Inter'` first).

### 5.4 Logo & favicon

- **Resolved (2026-10-19):** new mark — the **owner provides an SVG asset**; the implementer replaces [`frontend/public/favicon.svg`](frontend/public/favicon.svg) and (optionally) adds an `apple-touch-icon`/`og:image` PNG.
- **Favicon color:** `#6B4BF1` (medium violet, §5.2) — the owner recolors the mark to this value.
- The favicon should read at 16–32 px and work on light + dark browser chrome.

---

## 6. Marketing copy catalog (owner-written)

The catalog is the **exchange artifact**: the owner writes copy into the "New copy" column; the implementer wires it in. **Wiring is in-place swaps** (resolved 2026-10-19) — copy lives in the components; a centralized text module (i18n-ready) is backlogged post-MVP. Marketing copy is **not asserted by tests** (the home screen has no test), so the owner's copy pass will not break the suite as long as §6.2 functional strings are untouched.

### 6.1 Marketing surfaces (in scope — owner copy)

| # | Surface | Location | Current text | New copy (owner) |
|---|---|---|---|---|
| 1 | Browser title | [`frontend/index.html`](frontend/index.html:7) | `frontend` | `Pastel Voice Toolbox` |
| 2 | Meta description | [`frontend/index.html`](frontend/index.html) (new) | *(none)* | Description: `Voice training software focused on analytics` |
| 3 | OG title / description / image | [`frontend/index.html`](frontend/index.html) (new) | *(none)* | OG title: `Pastel Voice Toolbox` |
| 4 | Home `<h1>` (product name) | [`frontend/src/App.tsx`](frontend/src/App.tsx:99) | `Voice Toolbox` | `Pastel Voice Toolbox` |
| 5 | Home tagline | [`frontend/src/App.tsx`](frontend/src/App.tsx:100) | `Practice your voice goals with guided recordings and objective feedback.` | `Pastel is for every hue of voice.`|
| 6 | AuthedHome heading | [`frontend/src/App.tsx`](frontend/src/App.tsx:71) | `Welcome!` | |
| 7 | AuthedHome sub-copy | [`frontend/src/App.tsx`](frontend/src/App.tsx:72) | `A couple of quick steps to set up your practice.` | `Choose your goals, learn how Pastel works, and get started.`|
| 8 | Backend API title | [`backend/src/voice_toolbox/api/app.py`](backend/src/voice_toolbox/api/app.py:29) | `Voice Toolbox API` | `Pastel Voice Toolbox API` |

### 6.2 Functional strings (out of scope by default)

Buttons, labels, and errors the owner may **optionally** add to the catalog, but which are untouched unless explicitly listed: `Allow microphone`, `Start session`, `Start recording`, `Stop recording`, `Continue`, `Trial X of 3`, `How does your voice feel today?`, `Raise pitch`, `Brighten resonance`, `Create goal`, `Re-baseline`, `Save`, `Remove`, `Delete`, `Undo`, `Delete account`, `Yes, delete my account`, `Cancel`, `Contour unavailable — raw audio was not retained`, `Too short`, `Microphone access was denied`.

**If any §6.2 string changes, the corresponding test assertions must be updated (§8).**

### 6.3 Versioned/legal copy (never in scope for M6)

Consent text and the raw-audio opt-in explanation are versioned per M5. Rewriting them is a consent-version bump with re-consent — a separate, deliberate change, not part of a rebrand pass.

---

## 7. Branded assets

### 7.1 `index.html` metadata

- `<title>` from catalog #1
- `<meta name="description">` from catalog #2
- OG tags (`og:title`, `og:description`, `og:image`, `og:type=website`) from catalog #3; `og:image` is a new asset under [`frontend/public/`](frontend/public/) (1200×630 recommended)
- Keep the existing favicon link; point it at the new mark

### 7.2 Backend API title

- [`backend/src/voice_toolbox/api/app.py`](backend/src/voice_toolbox/api/app.py:29): `FastAPI(title=…)` → catalog #8. Cosmetic (OpenAPI docs title); no test asserts it.

---

## 8. Test plan

| Area | Approach |
|---|---|
| Copy changes | If any §6.2 functional string changes, update the matching assertions in: [`frontend/src/session/SessionFlow.test.tsx`](frontend/src/session/SessionFlow.test.tsx), [`frontend/src/onboarding/GoalWizard.test.tsx`](frontend/src/onboarding/GoalWizard.test.tsx), [`frontend/src/onboarding/OnboardingFlow.test.tsx`](frontend/src/onboarding/OnboardingFlow.test.tsx), [`frontend/src/dashboard/DashboardScreen.test.tsx`](frontend/src/dashboard/DashboardScreen.test.tsx), [`frontend/src/goals/GoalManagementScreen.test.tsx`](frontend/src/goals/GoalManagementScreen.test.tsx), [`frontend/src/settings/SettingsScreen.test.tsx`](frontend/src/settings/SettingsScreen.test.tsx), [`frontend/src/report/ReportScreen.test.tsx`](frontend/src/report/ReportScreen.test.tsx). Marketing copy (§6.1) is not test-asserted — no test changes expected for it |
| Theme | No unit tests; visual verification (below). Existing suites must still pass — token swaps must not break component rendering |
| Backend | No behavioral change; backend suite must pass unchanged |
| E2E | [`e2e/e2e_check.py`](e2e/e2e_check.py) asserts no copy — must pass unchanged |

**Visual verification checklist (manual, owner sign-off):**

- [ ] Light theme: every screen (home, login, register, onboarding, session, dashboard, report, goals, settings) — brand colors applied, contrast AA
- [ ] Dark theme: same walk-through (toggle `.dark` via devtools — no toggle ships)
- [ ] Charts: F0 gauge + resonance trends use the brand palette; series distinguishable
- [ ] Focus rings visible on keyboard nav
- [ ] Favicon renders in the browser tab; title + meta description correct
- [ ] OG tags render correctly in a share/link preview
- [ ] No layout regressions vs. pre-rebrand (screenshots before/after)

---

## 9. Definition of done

- [ ] Brand foundation applied: theme tokens (light + dark), typography decision executed, logo/favicon replaced
- [ ] All §6.1 catalog copy wired in (owner copy provided); §6.2 untouched unless owner added items
- [ ] `index.html` title/meta/OG + backend API title updated
- [ ] Frontend Vitest suite passes (updated only where §6.2 strings changed); backend suite passes; e2e smoke check passes
- [ ] Owner signs off the visual verification checklist (§8) in light + dark
- [ ] No behavioral/API changes introduced

---

## 10. Decisions & open questions

**Resolved (2026-10-19):**
- Rebranding is M6; deployment moves to M7 (master spec §13 updated; backlog triage notes updated).
- M6 is appearance + marketing copy only — no layout redesign, no behavioral change.
- Consent/legal copy is out of scope (versioned per M5).
- Marketing copy is owner-written via the §6 catalog; the implementer wires it in.
- **Product name:** "Pastel Voice Toolbox"; shorthand "Pastel" for tight slots.
- **Brand palette:** neutral chrome + one lavender/violet accent for `--primary`/`--ring`/`--sidebar-primary`/charts (light + dark). **Exact values (Option B):** light primary `oklch(0.5 0.16 290)`/`#6B4BF1` with white foreground; dark primary `oklch(0.75 0.1 290)`/`#A99BE8` with dark violet foreground; ring `#6E56CF` (light) / `#9A8BE0` (dark); charts `#7C6FF0`/`#55C2C4`/`#E58FB8`/`#D9B44A`/`#5B8DEF`. Favicon `#6B4BF1`. oklch authoritative for CSS; hex for SVG.
- **Typography:** load Inter via `@fontsource-variable/inter` so the declared stack resolves; no display font.
- **Logo:** new mark — owner provides an SVG asset; implementer swaps the favicon.
- **Copy scope:** marketing surfaces only (§6.1) — functional strings (§6.2) stay untouched, so no test churn.
- **Copy wiring:** in-place swaps in M6; centralized text module (i18n-ready) backlogged post-MVP.

**Owner decisions needed before implementation:**
1. ~~Product name~~ — **resolved:** "Pastel Voice Toolbox" / "Pastel"
2. ~~Brand palette~~ — **resolved:** neutral chrome + lavender/violet accent; exact values in §5.2 (Option B)
3. ~~Typography~~ — **resolved:** load Inter via `@fontsource-variable/inter`; no display font
4. ~~Logo~~ — **resolved:** new mark; owner provides SVG asset
5. ~~Copy scope~~ — **resolved:** marketing surfaces only (§6.1); §6.2 untouched
6. ~~Copy wiring~~ — **resolved:** in-place swaps; centralized text / i18n backlogged post-MVP
