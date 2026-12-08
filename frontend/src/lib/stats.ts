// Shared statistics helpers (M4 review).
//
// DESIGN NOTES
// ------------
// - Kept separate from any screen so the same math is reused across the
//   frontend (the report screen aggregates per-session features; the
//   dashboard may do the same for trends; the session flow's silence check
//   uses `rms`).
// - `medianFeatures` is structurally typed (anything with a `features` field)
//   rather than importing an API type, so it stays decoupled from the
//   transport layer.

/** Clamp a value to the inclusive [min, max] range. */
export function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/**
 * Normalize a value to 0–1 within [min, max], clamped. Used for gauge
 * positions (e.g., where a measured F0 sits on a fixed Hz scale).
 */
export function normalize(value: number, min: number, max: number): number {
    if (max === min) return 0;
    return clamp((value - min) / (max - min), 0, 1);
}

/** Root mean square of a numeric sequence (e.g., audio samples). */
export function rms(values: ArrayLike<number>): number {
    let sumOfSquares = 0;
    for (let index = 0; index < values.length; index++) {
        sumOfSquares += values[index] * values[index];
    }
    return Math.sqrt(sumOfSquares / values.length);
}

/**
 * Map raw audio RMS to a 0–1 display value on a perceptual dB curve (issue
 * #16). −50 dB…−10 dB (≈ RMS 0.003…0.316) maps to 0…1, clamped, so quiet
 * speech stays visible on a level meter. Linear mapping was rejected: normal
 * speech RMS (≈0.01–0.15) would pin the meter near the bottom. The `+1e-6`
 * floor keeps `log10(0)` finite.
 */
export function levelToDisplay(rmsValue: number): number {
    const db = 20 * Math.log10(rmsValue + 1e-6);
    return clamp((db + 50) / 40, 0, 1);
}

/** Median of a list of numbers. */
export function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}

/**
 * Median of each feature across a set of recordings, ignoring NaN (missing)
 * values. Mirrors the backend's per-session median aggregation.
 */
export function medianFeatures(
    recordings: Array<{ features: Record<string, number> | null }>,
): Record<string, number> {
    const values: Record<string, number[]> = {};
    for (const recording of recordings) {
        if (!recording.features) continue;
        for (const [featureId, value] of Object.entries(recording.features)) {
            if (Number.isNaN(value)) continue;
            (values[featureId] ??= []).push(value);
        }
    }
    const medians: Record<string, number> = {};
    for (const [featureId, featureValues] of Object.entries(values)) {
        medians[featureId] = median(featureValues);
    }
    return medians;
}