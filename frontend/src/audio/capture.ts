// Web Audio API capture (M3 ticket §9, §12).
//
// DESIGN NOTES
// ------------
// - ScriptProcessorNode (deprecated but universally supported) rather than
//   AudioWorklet: zero async setup, works in every browser, and the recording
//   path is simple enough that a modern-worklet upgrade is a contained change
//   later.
// - The processor output routes through a zero-gain node: this keeps the
//   audio graph "active" (onaudioprocess fires reliably) without playing the
//   mic back through the speakers (feedback loop).
// - Mono capture: the backend pipeline reads mono (sound.values[0]); Web
//   Audio downmixes a stereo source to the processor's single input channel.

export interface RecordingResult {
    samples: Float32Array;
    sampleRate: number;
    durationSeconds: number;
}

export interface Recorder {
    stop: () => RecordingResult;
}

export async function requestMicrophone(): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({ audio: true });
}

export function startRecording(stream: MediaStream): Recorder {
    const audioContext = new AudioContext();
    const sampleRate = audioContext.sampleRate;
    const source = audioContext.createMediaStreamSource(stream);
    const processor = audioContext.createScriptProcessor(4096, 1, 1);
    const chunks: Float32Array[] = [];

    processor.onaudioprocess = (event) => {
        chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
    };

    // Zero-gain tail keeps the graph active without audible monitoring.
    const gain = audioContext.createGain();
    gain.gain.value = 0;
    source.connect(processor);
    processor.connect(gain);
    gain.connect(audioContext.destination);

    return {
        stop: () => {
            const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
            const samples = new Float32Array(totalLength);
            let offset = 0;
            for (const chunk of chunks) {
                samples.set(chunk, offset);
                offset += chunk.length;
            }
            source.disconnect();
            processor.disconnect();
            gain.disconnect();
            void audioContext.close();
            return {
                samples,
                sampleRate,
                durationSeconds: totalLength / sampleRate,
            };
        },
    };
}
