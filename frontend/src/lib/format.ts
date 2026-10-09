// Shared display-formatting helpers (M4 review).
//
// DESIGN NOTES
// ------------
// - Formatting is separate from math (`lib/stats.ts`): these functions turn
//   numbers into display strings and are reused across screens (report,
//   dashboard).

/** Format a measurement: integers as-is, otherwise one decimal place. */
export function formatValue(value: number): string {
    return Number.isInteger(value) ? value.toString() : value.toFixed(1);
}

/** Format an ISO timestamp as a short local date (e.g., "Oct 9"). */
export function formatDate(isoTimestamp: string): string {
    return new Date(isoTimestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
    });
}