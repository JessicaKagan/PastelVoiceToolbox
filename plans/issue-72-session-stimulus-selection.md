# Issue: #72 — Update SessionFlow to support choosing a stimulus

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §5.1 (versioned stimulus sets), §7.1 (`GET /stimuli`, `GET /goals`), §9 (session flow)
**Issue:** [#72 — Update SessionFlow to support choosing a stimuli to use](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/72)
**Parent epic:** [#66 — Add support for non-/a/ stimuli](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/66)
**Also closes:** [#44 — Stimulus to UI kind registry (extract StimulusPrompt)](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/44)
**Board:** Size 5 (suggested — confirm at triage), Priority P1
**Status:** Draft

## 1. Summary

This is the core frontend work for epic #66: it reworks `SessionFlow` so a user
chooses which stimulus to record before starting a session, instead of always
recording `/a/`. The `consent` phase becomes a general session-configuration
screen where the user picks a stimulus `kind` (vowel / sentence / passage) and
then a specific stimulus within that kind, while keeping the raw-audio opt-in
control. During trials the flow renders the chosen stimulus's prompt (and text
as appropriate) via a new `StimulusPrompt` kind→component registry (folding in
#44), replacing the hardcoded `/a/` instructions. The `analyzing` phase's
incorrect "Measuring pitch, resonance, and quality" copy is made generic.

## 2. Scope

### 2.1 In scope

- **SessionFlow phase rework.** `consent` → `config`. The config screen hosts
  the stimulus-selection UX (priority) plus the existing raw-audio opt-in
  toggle. The `mic` phase drops the hardcoded "You'll sustain /a/ three times"
  copy in favor of a one-sentence best-practices blurb.
- **Two-step stimulus selection.** Step 1: a set of buttons, one per available
  `kind` (vowel / sentence / passage), derived from the allowed stimuli. Step 2:
  a selectable card list of the specific stimuli in the chosen kind, each card
  showing the prompt and (for sentence/passage) the text inline. Selecting a
  card sets the session's stimulus.
- **`StimulusPrompt` registry (#44).** A kind→component registry that renders
  the trial-phase prompt: vowels show the prompt only; sentences/passages show
  the prompt plus the text. `SessionFlow` consumes it instead of hardcoding
  `/a/` copy.
- **Trial-phase rendering.** The trials card title and instruction come from the
  selected stimulus via `StimulusPrompt`, not hardcoded `/a/` text.
- **`analyzing` copy.** Replace "Measuring pitch, resonance, and quality." with
  a generic message (e.g. "Analyzing your recording…").
- **Request the current stimulus set (V2).** `SessionFlow` stops requesting V1
  and requests the current set so the new stimuli are selectable.
- **Route guard for goals with components.** A new guard (or an extension of the
  existing guard set) ensures the user has at least one goal with components
  before the session screen is reachable, so the allowed-stimuli computation has
  something to work from.
- **Docs pass.** Document the "Stimulus is code-facing; user-facing copy uses
  friendly terms" convention (see §3) in the backend README, the frontend
  README (frontend files also reference stimuli), and this spec.

### 2.2 Out of scope / deferred

- **Random stimulus selection** — followup ticket (noted in #72).
- **Per-kind trial counts** — deferred (noted in #71); the flow keeps 3 trials
  per session regardless of kind.
- **Report per-stimulus grouping** — future work.
- **New goal types or new stimuli** — none added; this ticket only consumes the
  existing V2 set and the #73 coupling contract.
- **Backend changes** — none required for the selection UX itself; `GET /stimuli`
  (features, text, version), `GET /goals` (required_features), and session
  creation already support it. One coupling-contract fix landed with this
  ticket (see §5): `f0_target.required_features` was expanded to include the
  speech pitch features so pitch goals can practice sentences/passages.

## 3. Approach

**Terminology: "Stimulus" is code-facing.** "Stimulus" is a speech/linguistics
research term; in Pastel it means the entire bundle of metadata around a
recording prompt (kind, prompt, text, features, version), not just an instance
of recorded speech. There is no hard rule against ever showing the word, but as
a rule we only use it in user-facing copy if we later write public-facing
documentation about Pastel's technical workings. For now, UI copy uses friendly
terms: "practice prompt", "what you'll record", "vowel / sentence / passage".
This convention is recorded in the backend README and this spec.

**SessionFlow phase flow.** `mic` → `config` → `trials` → `rating` →
`analyzing` → `done`. The `config` phase replaces `consent`. The mic gate is
unchanged except for copy. The config screen requires goals + stimuli to be
loaded (the allowed-stimuli computation needs both), so the queries are enabled
from the `config` phase onward rather than only at `trials`.

**Two-step selection state.** `SessionFlow` holds `selectedKind: string | null`
and `selectedStimulus: Stimulus | null`. The config screen:
1. Computes `allowedStimuli(goals, stimuli)` (issue #73 helper) and derives the
   distinct `kind`s present in the allowed set.
2. Renders a kind button per distinct kind. Selecting a kind sets
   `selectedKind` and reveals step 2.
3. Renders a card list of the allowed stimuli in that kind. Each card shows the
   prompt and, for sentence/passage, the text. Selecting a card sets
   `selectedStimulus`.
4. The "Start session" button is enabled only when `selectedStimulus` is set.
   On start, `createSession` is called with the selected stimulus's version
   (`stimulusSetVersion`) and the raw-audio opt-in.

**Stimulus card appearance (step 2).** The card list is a vertical stack of
radio-style selectable cards, one per allowed stimulus in the chosen kind,
consistent with the existing `Card`/`CardContent` components. Each card:
- **Title** = the stimulus `prompt` (the instruction), e.g. "Sustain /a/",
  "Read the following sentence."
- **Body** = the `text` for sentence/passage kinds (the content to read).
  Vowels have no text, so the card is title-only (the prompt *is* the content).
- **Selected state** = primary-colored border + a check indicator (radio
  semantics), so the user sees exactly which one is chosen.
- **Whole card is clickable** (not just a radio dot) — a larger hit target.

**Kind-specific body handling:**
- **Vowel** (e.g. "Sustain /a/", "Sustain /i/"): title-only card.
- **Sentence** (3 CAPE-V sentences): title "Read the following sentence." +
  the sentence text as the body. Short enough to fit inline.
- **Passage** (the rainbow passage): title "Read the following passage." + a
  **truncated preview** of the passage text with a **"read more"** affordance
  that expands the full text in place. Chosen over an internal scroll so the
  card list stays compact and navigable while still letting the user read the
  whole passage before committing.

**`StimulusPrompt` registry (#44).** New file
[`frontend/src/session/StimulusPrompt.tsx`](frontend/src/session/StimulusPrompt.tsx)
exports a `StimulusPrompt({ stimulus })` component that switches on
`stimulus.kind`:
- `vowel` → render the prompt (e.g. "Sustain /a/") as the instruction.
- `sentence` / `passage` → render the prompt ("Read the following sentence.")
  plus the text to read.

This is the seam for future kinds (e.g. the optional /m/+vowel from #66). The
trial-phase card title and instruction use `StimulusPrompt` instead of the
hardcoded "Sustain /a/" / "Take a breath, then sustain a steady /a/…" copy.

**Stimulus set version.** `SessionFlow` requests the current set (V2) instead of
V1. The `createSession` call passes the selected stimulus's `version` so the
session records the set the user actually used.

**Route guard.** Add a guard (e.g. `RequireGoal`) that fetches goals and
redirects to `/onboarding` when the user has no goal with at least one
component. It nests inside `RequireConsent` alongside the session route, so a
user without a usable goal can't reach the session screen. This is defense in
depth — the product flow already forces goal creation at onboarding.

## 4. Changes by area

### 4.1 Backend

None required. (The V2 set, `text`, `features`, `required_features`, and
optional `stimulus_set_version` already exist from #71/#73.)

### 4.2 Frontend

- [`session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx): rework
  phases (`consent` → `config`), add `selectedKind`/`selectedStimulus` state,
  two-step selection UI, request current stimulus set, pass selected version to
  `createSession`, render trials via `StimulusPrompt`, generic `analyzing` copy,
  best-practices blurb on the mic phase.
- **New** [`session/StimulusPrompt.tsx`](frontend/src/session/StimulusPrompt.tsx):
  kind→component registry (#44).
- [`auth/guards.tsx`](frontend/src/auth/guards.tsx): add `RequireGoal` guard.
- [`App.tsx`](frontend/src/App.tsx): wrap the session route with `RequireGoal`.
- [`api/sessions.ts`](frontend/src/api/sessions.ts): `createSession` already
  accepts `stimulusSetVersion`; no change needed beyond passing it.
- **Tests:** update [`session/SessionFlow.test.tsx`](frontend/src/session/SessionFlow.test.tsx)
  for the new config phase and selection flow; add `StimulusPrompt` tests; add
  `RequireGoal` guard tests.

### 4.3 Data / migration

None.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §9 session flow | ×3 /a/ trials | User selects a stimulus; 3 trials of the selected stimulus | Epic #66: support non-/a/ stimuli |
| §9 consent phase | raw-audio opt-in only | General config screen: stimulus selection + opt-in | #72 requirement |
| §3 trial-phase rendering | "The trials card title and instruction come from the selected stimulus via `StimulusPrompt`" | The card title is the trial counter ("Trial X of 3"); the instruction (prompt, and text for sentence/passage) comes from `StimulusPrompt` | Showing the prompt in both the title and the instruction would duplicate it (e.g. "Sustain /a/" twice); the trial counter as title + `StimulusPrompt` as instruction reads cleaner |
| #73 coupling rule | "produces the required features of at least one component" (ambiguous; the helper-shape paragraph said "all of one component") | Union overlap: a stimulus is allowed if it produces at least one feature any component requires; `f0_target.required_features` expanded to include `f0_mean_speech`/`f0_sd_speech` | The strict "all of one component" reading hid sentences/passages from pitch goals (only /a/ was selectable for a pitch + resonance user); union overlap + expanded features make speech stimuli selectable for pitch goals. A sentence-only session scores the pitch component 0.0 (graceful degradation) |

## 6. Test plan

| Area | Approach |
|---|---|
| Config selection | Selecting a kind reveals the card list; selecting a card enables "Start session"; `createSession` receives the selected stimulus's version |
| Allowed kinds | Only kinds present in `allowedStimuli` appear as buttons; a kind with no allowed stimuli is hidden |
| Trial rendering | Vowel trial shows the prompt only; sentence/passage trial shows prompt + text (via `StimulusPrompt`) |
| Passage card | Passage card shows a truncated preview with a "read more" affordance that expands the full text in place |
| `StimulusPrompt` | Renders correctly for vowel / sentence / passage kinds |
| `analyzing` copy | Shows the generic message, not "Measuring pitch, resonance, and quality" |
| Mic copy | Shows the best-practices blurb, not "You'll sustain /a/ three times" |
| Route guard | `RequireGoal` redirects to `/onboarding` when the user has no goal with components; allows the session screen otherwise |
| Existing flow | The 3-trial recording → self-rating → analysis sequence still passes (now for a selected stimulus) |

## 7. Definition of done

- [ ] `SessionFlow` config phase lets the user pick a kind then a specific stimulus; "Start session" is gated on a selection
- [ ] `createSession` records the selected stimulus's set version
- [ ] Trials render the selected stimulus via `StimulusPrompt` (vowel: prompt; sentence/passage: prompt + text)
- [ ] `StimulusPrompt` registry (#44) extracted and used; #44 closed
- [ ] `analyzing` copy is generic; mic copy is a best-practices blurb
- [ ] `RequireGoal` guard added and wired to the session route
- [ ] "Stimulus is code-facing" convention documented in the backend README and the frontend README
- [ ] Frontend Vitest green (PowerShell per AGENTS.md); `tsc -b` + `eslint` clean
- [ ] This spec ships in the same PR; issue #72 "Spec reference" updated; PR ends with `Closes #72` (and `Closes #44`)

## 8. Open questions / deferred

- **Selection UX** — resolved: two-step (kind buttons → selectable card list),
  chosen over carousel/dropdown because the V2 set is small and cards show the
  prompt + text inline.
- **Verbose prompt fields** — resolved: none needed; `prompt` + `text` suffice
  for V2.
- **#44 scope** — resolved: folded into #72; the `StimulusPrompt` registry is
  the natural seam for trial-phase rendering.
- **"Stimulus" wording** — resolved: code-facing; user-facing copy uses friendly
  terms.
- **Random stimulus selection** — deferred to a followup ticket.
- **Per-kind trial counts** — deferred; 3 trials per session for now.