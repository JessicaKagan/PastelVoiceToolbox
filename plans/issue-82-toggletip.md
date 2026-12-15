# Issue: #82 — Add a toggletip component to Pastel

> **Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — UX / frontend components (see also issue #69, "Polish the report screen", which will consume this component later)
> **Issue:** [#82](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/82)<br>
> **Board:** Size 3, Priority P1 (mirror the board; the board is the source of truth)
> **Status:** Draft *(delete after the PR merges — the merged spec is the record)*
> **Agents:** read this issue via `gh issue view 82` — never fetch the URL (private repo)

## 1. Summary

Pastel is heavy on voice-pedagogy and audio-analysis terminology, but pages should stay uncluttered. This ticket adds a reusable, accessible **`Toggletip`** component (a click/touch-activated popover that explains a term or concept on demand) built on Radix Popover, and adopts it on the **goal management screen** — the screen with the densest concentration of unexplained technical terms — as the first consumer. The component is deliberately scoped to **explanation, not configuration**; anything needing real controls belongs in a dialog or a screen.

## 2. Scope

### 2.1 In scope

- A reusable `Toggletip` component in `frontend/src/components/ui/toggletip.tsx`, built on Radix **Popover** (already a dependency via `radix-ui`), with mouse, keyboard, and touch open/operate/close behavior.
- Adoption on the **goal management screen only**: the shared `WeightField`, the three component editors (`F0ComponentEditor`, `ResonanceComponentEditor`, `ZoneComponentEditor`), and the `Re-baseline` button.
- Component + screen tests.
- Documentation of the toggletip pattern and the "explanation, not configuration" rule in `frontend/README.md`.
- This spec (`plans/issue-82-toggletip.md`).

### 2.2 Out of scope / deferred

- **No toggletips anywhere outside the goal management screen** (issue's explicit out-of-scope). The report screen (#69) and other screens consume the component in later tickets.
- Writing the **final tooltip prose** — the owner authors the copy. This spec records the *key points* each toggletip must convey (see §3.3); the implementer wires the component with concise factual draft content and the owner refines the prose before merge.
- Removing the raw `goal_type` slugs shown in the editor headers (e.g. `Pitch target (f0_target)`) — that is a copy decision for the owner, not toggletip work.
- Adding a new icon dependency (`lucide-react` is not currently a dependency); the trigger uses an inline SVG to match the existing pattern in `SessionFlow.tsx`.
- Any backend changes.

## 3. Approach

### 3.1 The `Toggletip` component

New file `frontend/src/components/ui/toggletip.tsx`, built on `Popover` from the unified `radix-ui` package (same import style as `Label` in `frontend/src/components/ui/label.tsx`):

```tsx
import { Popover } from 'radix-ui';
import { cn } from 'cn';

interface ToggletipProps {
    /** Accessible name for the trigger button, e.g. "What does Weight mean?" */
    label: string;
    /** The explanation. Text only — toggletips are for explanation, not configuration. */
    content: React.ReactNode;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
    className?: string;
}
```

- **Visible vs. accessible affordance.** The trigger is an **icon-only button** (an inline SVG info glyph, ⓘ) — that icon is the visible affordance for *all* users. The `label` prop is the **accessible name only**: it is wired to `aria-label` on the trigger and is *not* rendered as visible text, so screen readers announce e.g. "What does Weight mean?" while sighted users see the ⓘ glyph. This matches the [W3C APG tooltip pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/), which uses an icon trigger with an accessible name rather than visible trigger text. (The ⓘ glyph is a widely recognized "more info" convention, so icon-only is acceptable for discoverability; we do not add a `title` tooltip on the icon, as that would duplicate the toggletip.)
- **Trigger behavior:** `Popover.Trigger` manages `aria-expanded`/`aria-controls` and toggles on click, so mouse, keyboard (Tab to focus, Enter/Space to open), and touch all work. Default `side="bottom"`, `align="start"`, `sideOffset={4}`.
- **Content:** `Popover.Portal` + `Popover.Content` with a fixed readable width (e.g. `w-64`), styled with the shadcn tokens already in use (`bg-popover text-popover-foreground border rounded-lg p-3 text-sm shadow-md`), plus `z-50`. Radix handles collision/flip and focus management.
- **Dismissal:** Radix Popover closes on trigger re-click, `Escape`, and outside-click — covering all three input methods.
- **Doc comment** on the component states the "explanation, not configuration" rule: if a toggletip needs forms or complex controls, use a dialog or a screen instead.

### 3.2 Adoption on the goal management screen

Place a `Toggletip` inline next to each label/control it explains (the canonical form-field pattern):

| Location | File | Explains |
|---|---|---|
| `Weight` label | [`editors/WeightField.tsx`](../frontend/src/goals/editors/WeightField.tsx) | What a component's weight means (0–10, relative importance in the goal score) |
| `Min (Hz)` / `Max (Hz)` | [`editors/F0ComponentEditor.tsx`](../frontend/src/goals/editors/F0ComponentEditor.tsx) | F0 / pitch target range |
| `Direction` | [`editors/ResonanceComponentEditor.tsx`](../frontend/src/goals/editors/ResonanceComponentEditor.tsx) | Resonance, F2, brighter vs. darker |
| `Zone min` / `Zone max` | [`editors/ZoneComponentEditor.tsx`](../frontend/src/goals/editors/ZoneComponentEditor.tsx) | What a zone target is (converge to a range) |
| `Re-baseline` button | [`GoalManagementScreen.tsx`](../frontend/src/goals/GoalManagementScreen.tsx) | What a baseline is and what re-baselining does |

The `WeightField` change is the highest-leverage: it is shared by all three editors, so one edit covers three fields. Each editor's label row becomes a flex row (`<Label>` + `<Toggletip>`), matching the existing `flex items-center gap-2` label styling.

### 3.3 Tooltip content — key points (owner authors the prose)

The implementer writes concise, factual draft content from these points; the owner reviews/refines the final copy before merge.

1. **Weight** — a 0–10 number; how much this component matters relative to the goal's other components when overall progress is computed; higher = counts more; default 1.
2. **F0 / pitch target** — F0 = fundamental frequency, perceived as pitch, in Hz; Min/Max define the target pitch range; higher Hz = higher pitch, lower Hz = lower pitch; the range is a placeholder, not clinically validated, adjust to your voice.
3. **Resonance direction** — resonance = voice timbre/quality shaped by the vocal tract; F2 = second formant, strongly affects perceived brightness; brighter = F2 up, darker = F2 down.
4. **Zone target** — a zone defines a target range for one feature (pitch, resonance, or pitch variability) to converge into; used for androgynous-voice goals to reach a perceptual middle rather than maximize/minimize; Zone min/max = that range.
5. **Re-baseline** — baseline = the reference session progress is measured against; re-baseline sets the most recent analyzed session as the new reference point; progress is then measured from it.

### 3.4 Documentation

Add a **"Toggletips"** section to `frontend/README.md` (under a new "UX patterns" heading or near "Terminology"): what a toggletip is, when to use one (explain a term/concept inline), the **explanation-not-configuration** rule, and that the component lives in `src/components/ui/toggletip.tsx`. This is the accessibility/design note the issue asks to bake in.

## 4. Changes by area

### 4.1 Backend

None.

### 4.2 Frontend

- **New** `src/components/ui/toggletip.tsx` — the component.
- **New** `src/components/ui/toggletip.test.tsx` — component tests.
- **Edit** `src/goals/editors/WeightField.tsx` — add a `Toggletip` next to the `Weight` label.
- **Edit** `src/goals/editors/F0ComponentEditor.tsx` — add toggletips next to `Min (Hz)` / `Max (Hz)`.
- **Edit** `src/goals/editors/ResonanceComponentEditor.tsx` — add a toggletip next to `Direction`.
- **Edit** `src/goals/editors/ZoneComponentEditor.tsx` — add toggletips next to `Zone min` / `Zone max`.
- **Edit** `src/goals/GoalManagementScreen.tsx` — add a toggletip next to the `Re-baseline` button.
- **Edit** `src/goals/GoalManagementScreen.test.tsx` — toggletip coverage.
- **Edit** `frontend/README.md` — Toggletips section.

### 4.3 Data / migration

None.

## 5. Deviations from the master spec

None.

## 6. Test plan

| Area | Approach |
|---|---|
| `Toggletip` component (`toggletip.test.tsx`) | Render with `@testing-library/react` + `userEvent`. Assert: trigger is a button with the accessible name; clicking it opens the content; clicking the trigger again closes it; `Escape` closes it; clicking outside closes it; the content is reachable by keyboard (Tab to trigger, Enter/Space opens). |
| Goal management screen (`GoalManagementScreen.test.tsx`) | Extend the existing suite: a toggletip renders next to `Weight` / `Min (Hz)` / `Re-baseline`; clicking the help trigger reveals the explanation text; existing edit/remove/re-baseline tests still pass (toggletips must not break `getByLabelText` or button queries). |

## 7. Definition of done

- [ ] `Toggletip` component exists in `src/components/ui/toggletip.tsx`, built on Radix Popover, with an accessible trigger name and mouse/keyboard/touch open-close behavior.
- [ ] Toggletips adopted on the goal management screen only: `WeightField`, the three editors, and `Re-baseline`.
- [ ] Component + screen tests green; existing goal-management tests still pass.
- [ ] `frontend/README.md` documents the toggletip pattern and the explanation-not-configuration rule.
- [ ] Tooltip copy reviewed/approved by the owner (prose authored by owner from the §3.3 key points).
- [ ] Frontend vitest green (PowerShell per AGENTS.md), `tsc -b` + lint clean.
- [ ] PR opened with `Closes #82`; issue #82 Spec reference updated to this file; board Status moved to In review.

## 8. Open questions / deferred

- Whether to also drop the raw `goal_type` slugs from the editor headers — deferred to the owner (copy decision, not toggletip work).
- The report screen (#69) and other screens will adopt `Toggletip` in later tickets; this ticket deliberately does not touch them.
