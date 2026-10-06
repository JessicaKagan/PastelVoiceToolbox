// WAV encoder tests (M3 ticket §10): encode known PCM → verify RIFF header
// and sample bytes.

import { describe, expect, it } from 'vitest';

import { encodeWav } from './wav';

async function bytesOf(blob: Blob): Promise<Uint8Array> {
    return new Uint8Array(await blob.arrayBuffer());
}

describe('encodeWav', () => {
    it('writes a valid RIFF/WAVE header with fmt and data chunks', async () => {
        const bytes = await bytesOf(encodeWav(new Float32Array(10), 44100));

        expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
        expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
        expect(String.fromCharCode(...bytes.slice(12, 16))).toBe('fmt ');
        expect(String.fromCharCode(...bytes.slice(36, 40))).toBe('data');
    });

    it('records the sample rate and mono 16-bit format in the fmt chunk', async () => {
        const bytes = await bytesOf(encodeWav(new Float32Array(10), 48000));
        const view = new DataView(bytes.buffer);

        expect(view.getUint32(24, true)).toBe(48000); // sample rate
        expect(view.getUint16(22, true)).toBe(1); // channels: mono
        expect(view.getUint16(34, true)).toBe(16); // bits per sample
    });

    it('encodes Float32 samples to 16-bit PCM', async () => {
        const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
        const bytes = await bytesOf(encodeWav(samples, 44100));
        const view = new DataView(bytes.buffer);

        // 44-byte header + 5 samples × 2 bytes
        expect(bytes.length).toBe(44 + 10);

        expect(view.getInt16(44, true)).toBe(0); // 0 → 0
        expect(view.getInt16(46, true)).toBe(16383); // 0.5 → 0x3FFF
        expect(view.getInt16(48, true)).toBe(-16384); // -0.5 → -0x4000
        expect(view.getInt16(50, true)).toBe(32767); // 1 → 0x7FFF
        expect(view.getInt16(52, true)).toBe(-32768); // -1 → -0x8000
    });

    it('clamps out-of-range samples', async () => {
        const samples = new Float32Array([1.5, -1.5]);
        const bytes = await bytesOf(encodeWav(samples, 44100));
        const view = new DataView(bytes.buffer);

        expect(view.getInt16(44, true)).toBe(32767);
        expect(view.getInt16(46, true)).toBe(-32768);
    });
});
