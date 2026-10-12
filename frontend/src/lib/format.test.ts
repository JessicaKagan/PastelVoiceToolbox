// Tests for shared formatting helpers (M4 ticket §6).

import { describe, expect, it } from 'vitest';

import { formatDate, formatValue } from './format';

describe('formatValue', () => {
    it('formats integers without decimals', () => {
        expect(formatValue(200)).toBe('200');
    });

    it('formats non-integers to one decimal place', () => {
        expect(formatValue(200.55)).toBe('200.6');
        expect(formatValue(700.0)).toBe('700');
    });
});

describe('formatDate', () => {
    it('formats an ISO timestamp as a short local date', () => {
        expect(formatDate('2026-10-09T12:00:00')).toMatch(/Oct 9/);
    });
});