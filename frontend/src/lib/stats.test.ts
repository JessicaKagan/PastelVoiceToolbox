// Tests for shared math helpers (M4 ticket §6).

import { describe, expect, it } from 'vitest';

import { clamp, median, medianFeatures, normalize, rms } from './stats';

describe('median', () => {
    it('returns the middle value for odd-length lists', () => {
        expect(median([3, 1, 2])).toBe(2);
    });

    it('averages the two middles for even-length lists', () => {
        expect(median([1, 2, 3, 4])).toBe(2.5);
    });

    it('does not mutate the input', () => {
        const values = [3, 1, 2];
        median(values);
        expect(values).toEqual([3, 1, 2]);
    });
});

describe('rms', () => {
    it('is zero for silence', () => {
        expect(rms(new Float32Array([0, 0, 0]))).toBe(0);
    });

    it('computes the root mean square', () => {
        expect(rms([1, 1])).toBe(1);
        expect(rms([3, 4])).toBeCloseTo(3.5355, 4);
    });
});

describe('clamp', () => {
    it('keeps in-range values and clamps out-of-range', () => {
        expect(clamp(5, 0, 10)).toBe(5);
        expect(clamp(-1, 0, 10)).toBe(0);
        expect(clamp(11, 0, 10)).toBe(10);
    });
});

describe('normalize', () => {
    it('maps a value to 0-1 within the range', () => {
        expect(normalize(50, 0, 100)).toBe(0.5);
        expect(normalize(0, 0, 100)).toBe(0);
        expect(normalize(100, 0, 100)).toBe(1);
    });

    it('clamps out-of-range values', () => {
        expect(normalize(-10, 0, 100)).toBe(0);
        expect(normalize(200, 0, 100)).toBe(1);
    });
});

describe('medianFeatures', () => {
    it('medians each feature across recordings, ignoring NaN and null', () => {
        const recordings = [
            { features: { f0: 200, f1: 700 } },
            { features: { f0: 220, f1: Number.NaN } },
            { features: null },
        ];
        expect(medianFeatures(recordings)).toEqual({ f0: 210, f1: 700 });
    });

    it('returns an empty object when no features are present', () => {
        expect(medianFeatures([{ features: null }, { features: { f0: Number.NaN } }])).toEqual({});
    });
});