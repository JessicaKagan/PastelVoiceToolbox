// WAV encoder (M3 §12: hand-rolled, zero deps).
//
// DESIGN NOTES
// ------------
// - Hand-rolled per the M3 decision: a dependency is a maintenance surface
//   for something this simple, and a ~40-line encoder is fully understood and
//   trivially testable (verify RIFF header + sample bytes).
// - 16-bit PCM mono: the backend pipeline reads mono WAV (sound.values[0]),
//   and 16-bit is the standard lossless PCM depth.
// - Returns a Blob so the upload path can append it to FormData directly.

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
    const numChannels = 1;
    const bitsPerSample = 16;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const byteRate = sampleRate * blockAlign;
    const dataSize = samples.length * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeString = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i++) {
            view.setUint8(offset + i, value.charCodeAt(i));
        }
    };

    // RIFF header
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    // fmt chunk (PCM)
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); // fmt chunk size
    view.setUint16(20, 1, true); // audio format: PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    // data chunk
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    // Float32 (-1..1) → Int16, clamped.
    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
        const sample = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
}
