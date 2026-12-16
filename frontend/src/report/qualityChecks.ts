// Quality-check display metadata for the report screen (issue #84).
//
// DESIGN NOTES
// ------------
// - The report endpoint returns each trial's quality checks under their
//   internal names (the `CHECKS` list in
//   backend/src/voice_toolbox/quality/checks.py) with a pass/flag/reject
//   result. This module is the single place that translates internal names
//   into user-facing copy (issue #84 decision: translate on the frontend;
//   the backend contract is unchanged).
// - The toggletip prose is drafted concisely from the spec's key points
//   (plans/issue-84-quality-report-section.md §3.5); the owner refines the
//   final copy before merge.

export type CheckResult = 'pass' | 'flag' | 'reject';

export interface CheckInfo {
    /** Pretty, user-facing check name. */
    label: string;
    /** What the check measures (toggletip part 1). */
    measures: string;
    /** How to ensure future trials pass (toggletip part 2). */
    howToFix: string;
}

/** User-facing metadata for every quality check the backend can report. */
export const CHECK_INFO: Record<string, CheckInfo> = {
    sample_rate: {
        label: 'Sample rate',
        measures:
            'The recording must be captured at 44.1 kHz or higher. Lower sample rates lose the high-frequency detail needed to measure your voice accurately.',
        howToFix:
            'Use a microphone or audio interface that records at 44.1 kHz or higher, and check your device\u2019s recording settings.',
    },
    duration: {
        label: 'Duration',
        measures:
            'The recording must be long enough for reliable analysis — at least 1.5 seconds for a vowel, and 2.5 seconds for a sentence or passage.',
        howToFix:
            'Record the full prompt without cutting off early, and pause briefly before and after speaking.',
    },
    clipping: {
        label: 'Clipping',
        measures:
            'The loudest part of the recording must stay below the digital maximum. Clipping happens when the signal is too loud and distorts.',
        howToFix:
            'Lower your microphone input volume, move a bit farther from the mic, and re-record.',
    },
    snr: {
        label: 'Signal-to-noise ratio',
        measures:
            'How much louder your voice is than the background noise. The recording needs a signal-to-noise ratio of at least 20 dB (25 dB is safer).',
        howToFix:
            'Record in a quiet room, reduce background noise like fans or air conditioning, and speak closer to the microphone.',
    },
    voiced_frames: {
        label: 'Voiced frames',
        measures:
            'The share of the recording where your voice is clearly producing sound. It needs to be at least 50% for a vowel and 30% for a sentence or passage.',
        howToFix:
            'Speak clearly and continuously, avoid whispering, and keep your voice steady throughout.',
    },
    formant_confidence: {
        label: 'Formant stability',
        measures:
            'How steady the formants (the resonances that shape your voice\u2019s timbre) are across the sustained vowel. Wild variation makes formant measurements unreliable.',
        howToFix:
            'Sustain the vowel steadily and avoid pitch slides or vibrato during the sustained portion, then re-record.',
    },
    device_change: {
        label: 'Recording device',
        measures:
            'This recording was made on a different device than your previous sessions, so comparisons across sessions may not be valid.',
        howToFix:
            'Use the same microphone and device for all of your sessions. If you switched devices, keep in mind that comparisons may be affected, and consider re-baselining.',
    },
};

/** Text color for each check result (severity metadata). */
export const SEVERITY_CLASSES: Record<CheckResult, string> = {
    pass: 'text-emerald-600',
    flag: 'text-amber-600',
    reject: 'text-destructive',
};

/**
 * The quality-card state for one trial: "passed" only when every check is
 * PASS; any FLAG or REJECT makes it "failed" (issue #84 decision — warnings
 * are surfaced, not hidden).
 */
export function qualityState(checks: Record<string, string>): 'passed' | 'failed' {
    return Object.values(checks).some((result) => result !== 'pass') ? 'failed' : 'passed';
}
