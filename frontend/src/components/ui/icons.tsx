// Central SVG icon set (issue #84 review).
//
// DESIGN NOTES
// ------------
// - All icons share a 16×16 viewBox, stroke-based drawing, and
//   `currentColor` fills, and accept a `className` for sizing/coloring
//   (callers pass e.g. `size-4`). They render `aria-hidden` — decorative
//   icons must not be announced; pair them with visible text or an
//   `aria-label` on a wrapping control.
// - Add new icons here instead of inlining SVGs in screens, so Pastel has
//   one place to find and reuse them.

interface IconProps {
    className?: string;
}

/** Check-circle — a positive/complete state (e.g. "All quality checks passed"). */
export function CheckIcon({ className }: IconProps) {
    return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
                d="M5 8.2 7.2 10.4 11 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

/** Warning triangle — a caution/warning state (e.g. a flagged quality check). */
export function WarningIcon({ className }: IconProps) {
    return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
            <path
                d="M8 2.5 14.5 13.5h-13L8 2.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
            />
            <path d="M8 6.5V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
        </svg>
    );
}

/** X-circle — a failure/rejection state (e.g. a rejected quality check). */
export function RejectIcon({ className }: IconProps) {
    return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
                d="M5.5 5.5l5 5M10.5 5.5l-5 5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
            />
        </svg>
    );
}

/** Info glyph (ⓘ) — the toggletip trigger affordance. */
export function InfoIcon({ className }: IconProps) {
    return (
        <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 7.25V10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="8" cy="4.75" r="0.75" fill="currentColor" />
        </svg>
    );
}
