// Toggletip — a click/touch-activated popover that explains a term or concept
// on demand (W3C APG toggletip pattern), built on Radix Popover (issue #82).
//
// DESIGN NOTES
// ------------
// - Toggletips are for EXPLANATION, not CONFIGURATION. If you need forms or
//   complex controls inside the popover, use a dialog or a screen instead.
// - The trigger is an icon-only button (ⓘ info glyph) — the visible affordance
//   for all users. `label` is the accessible name only (aria-label), not
//   rendered as visible text, so screen readers announce e.g. "What does
//   Weight mean?" while sighted users see the ⓘ glyph.
// - Radix Popover provides the ARIA (aria-expanded/aria-controls on the
//   trigger), focus management, and dismissal: trigger re-click, Escape, and
//   outside-click all close it, so mouse, keyboard, and touch all work.

import { Popover } from 'radix-ui';
import { cn } from 'cn';

import { InfoIcon } from './icons';

interface ToggletipProps {
    /** Accessible name for the trigger button, e.g. "What does Weight mean?" */
    label: string;
    /** The explanation. Text only — toggletips are for explanation, not configuration. */
    content: React.ReactNode;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
    className?: string;
}

export function Toggletip({
    label,
    content,
    side = 'bottom',
    align = 'start',
    className,
}: ToggletipProps) {
    return (
        <Popover.Root>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    aria-label={label}
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none select-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    <InfoIcon className="size-3.5" />
                </button>
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content
                    side={side}
                    align={align}
                    sideOffset={4}
                    className={cn(
                        'z-50 w-64 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md',
                        className,
                    )}
                >
                    {content}
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
