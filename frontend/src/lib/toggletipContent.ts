// Shared toggletip content repository (issue #86).
//
// DESIGN NOTES
// ------------
// - This module is the SINGLE home for all toggletip prose and user-facing
//   feature names in the frontend. Components import copy from here instead
//   of defining their own constants, so prose can't drift out of sync and
//   future i18n has one place to translate.
// - The module lives in lib/ (it's data/copy imported by components across
//   screens) rather than co-located with the Toggletip component.
// - Three groups of exports:
//     1. Goal-management prose (moved verbatim from the goal screen files,
//        issue #82) — WEIGHT_HELP, F0_PITCH_HELP, RESONANCE_HELP, ZONE_HELP,
//        REBASELINE_HELP.
//     2. Quality-check copy (moved verbatim from report/qualityChecks.ts,
//        issue #84) — QUALITY_CHECK_INFO + CheckInfo.
//     3. Feature display copy (new, issue #86) — FEATURE_INFO + FeatureInfo +
//        featureLabel().
// - Feature toggletip prose is NOT final: the owner authors the copy from the
//   [PLACEHOLDER …] key points before merge (issue #86 §3.5). The goal-screen
//   and quality-check prose are final owner-authored copy and are moved
//   verbatim, not rewritten.

// ---------------------------------------------------------------------------
// 1. Goal-management prose (issue #82) — moved verbatim.
// ---------------------------------------------------------------------------

export const WEIGHT_HELP =
    `How much this goal component matters relative to other goal components when computing your score for a session. This can range from 0-10, with a weight of 0 completely ignoring the goal (remember that you can remove the goal if you no longer want to work on it at all), and 10 indicating that it's extremely important.`;

export const F0_PITCH_HELP =
    `The fundamental frequency (F0) of your voice is a measure of its perceived pitch; in short, how high or low your voice sounds. As of 0.3, the initial range here is a placeholder that hasn't been clinically validated. Feel free to adjust it to match your goals!`;

export const RESONANCE_HELP =
    `Resonance is responsible for your voice sounding different than that of another person's, even if both of you speak or sing the same pitch. When you're training resonance, we measure the second formant (F2), which rises if your voice gets brighter, and falls if your voice gets darker.`;

export const ZONE_HELP =
    `When you use a goal with a zone target, your objective is to reach and stay within a specific range for your chosen metric, instead of trying to raise or lower it to your satisfaction. As of 0.3, this is used for androgynous voice practice.`;

export const REBASELINE_HELP =
    `Re-baselining will take your most recent successful (analyzed) session and use it as the new reference point for your training sessions. This is handy if you've been away from Pastel for a while and want to ensure you're being scored on your current voice.`;

// ---------------------------------------------------------------------------
// 2. Quality-check copy (issue #84) — moved verbatim.
// ---------------------------------------------------------------------------

export interface CheckInfo {
    /** Pretty, user-facing check name. */
    label: string;
    /** What the check measures (toggletip part 1). */
    measures: string;
    /** How to ensure future trials pass (toggletip part 2). */
    howToFix: string;
}

/** User-facing metadata for every quality check the backend can report. */
export const QUALITY_CHECK_INFO: Record<string, CheckInfo> = {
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

// ---------------------------------------------------------------------------
// 3. Feature display copy (issue #86).
// ---------------------------------------------------------------------------

export interface FeatureInfo {
    /** Pretty, user-facing feature name (draft — owner-refinable). */
    label: string;
    /** What the feature measures (toggletip part 1). */
    measures: string;
    /** Why it matters to training (toggletip part 2). */
    whyItMatters: string;
}

/**
 * User-facing metadata for every feature the backend catalog can report.
 * The ids are the backend catalog's ids (backend/src/voice_toolbox/features/).
 * The toggletip prose is an explicit [PLACEHOLDER …] awaiting owner copy
 * (issue #86 §3.5); the labels are draft (owner-refined before merge), except
 * the three fixed entries that match ZoneComponentEditor's historic labels.
 */
export const FEATURE_INFO: Record<string, FeatureInfo> = {
    f0_mean_sustained: {
        label: 'Pitch (F0)',
        measures:
            '[PLACEHOLDER — the mean fundamental frequency (F0) in Hz measured on the sustained /a/ vowel; describe what F0 is (perceived pitch) and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why average pitch matters to voice training; backs the pitch-target (f0_target) goal.]',
    },
    f0_mean_speech: {
        label: 'Pitch (speech)',
        measures:
            '[PLACEHOLDER — the mean fundamental frequency (F0) in Hz measured on the sentence/passage speech stimulus; describe what F0 is and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why average speaking pitch matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    f0_sd_speech: {
        label: 'Pitch variability',
        measures:
            '[PLACEHOLDER — the standard deviation of F0 in Hz over the speech stimulus, i.e. how much pitch varies while speaking; units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why pitch variability matters (monotone vs. expressive speech); backs the pitch-variability zone targets (zone_target on f0_sd_speech).]',
    },
    f1_a: {
        label: 'Formant F1 (/a/)',
        measures:
            '[PLACEHOLDER — the first formant (F1) in Hz measured on the sustained /a/ vowel; describe what formants are (vocal-tract resonances shaping timbre) and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F1 matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    f2_a: {
        label: 'Resonance (F2)',
        measures:
            '[PLACEHOLDER — the second formant (F2) in Hz measured on the sustained /a/ vowel; describe what F2 is (the resonance that tracks brightness/darkness) and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F2 matters to resonance training; backs the resonance_trend goal.]',
    },
    f3_a: {
        label: 'Formant F3 (/a/)',
        measures:
            '[PLACEHOLDER — the third formant (F3) in Hz measured on the sustained /a/ vowel; describe what formants are and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F3 matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    f1_i: {
        label: 'Formant F1 (/i/)',
        measures:
            '[PLACEHOLDER — the first formant (F1) in Hz measured on the sustained /i/ vowel; describe what formants are and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F1 matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    f2_i: {
        label: 'Formant F2 (/i/)',
        measures:
            '[PLACEHOLDER — the second formant (F2) in Hz measured on the sustained /i/ vowel; describe what formants are and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F2 matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    f3_i: {
        label: 'Formant F3 (/i/)',
        measures:
            '[PLACEHOLDER — the third formant (F3) in Hz measured on the sustained /i/ vowel; describe what formants are and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why F3 matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    hnr_a: {
        label: 'Harmonics-to-noise ratio',
        measures:
            '[PLACEHOLDER — the harmonics-to-noise ratio (HNR) in dB measured on the sustained /a/ vowel; describe what HNR is (how much of the signal is periodic voice vs. noise) and the units (dB).]',
        whyItMatters:
            '[PLACEHOLDER — why HNR matters to voice quality (breathiness/hoarseness) and which goal/voice-quality aspect it backs.]',
    },
    jitter_a: {
        label: 'Jitter',
        measures:
            '[PLACEHOLDER — jitter (local) as a fraction measured on the sustained /a/ vowel; describe what jitter is (cycle-to-cycle variation in pitch period).]',
        whyItMatters:
            '[PLACEHOLDER — why jitter matters to voice quality (roughness/hoarseness) and which goal/voice-quality aspect it backs.]',
    },
    shimmer_a: {
        label: 'Shimmer',
        measures:
            '[PLACEHOLDER — shimmer (local) as a fraction measured on the sustained /a/ vowel; describe what shimmer is (cycle-to-cycle variation in amplitude).]',
        whyItMatters:
            '[PLACEHOLDER — why shimmer matters to voice quality and which goal/voice-quality aspect it backs.]',
    },
    intensity_mean: {
        label: 'Intensity',
        measures:
            '[PLACEHOLDER — the mean intensity (loudness) in dB over the recording; describe what intensity is and the units (dB).]',
        whyItMatters:
            '[PLACEHOLDER — why loudness matters to voice training and which goal/voice-quality aspect it backs.]',
    },
    spectral_centroid: {
        label: 'Spectral centroid',
        measures:
            '[PLACEHOLDER — the spectral centroid in Hz, the center of gravity of the spectrum (a brightness proxy); describe what it measures and the units (Hz).]',
        whyItMatters:
            '[PLACEHOLDER — why spectral brightness matters to voice training and which goal/voice-quality aspect it backs.]',
    },
};

/**
 * Translate a backend feature id into a user-facing name. Unknown ids fall
 * back to the raw id so a feature the backend adds before copy exists still
 * renders a name (never blank/missing).
 */
export function featureLabel(featureId: string): string {
    return FEATURE_INFO[featureId]?.label ?? featureId;
}