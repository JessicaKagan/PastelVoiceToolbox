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
        label: `Pitch (F0)`,
        measures:
            `The average fundamental frequency (F0) in Hz, measured on a sustained /a/ vowel.`,
        whyItMatters:
            `The fundamental frequency (F0) of your voice is a measure of its perceived pitch; in short, how high or low your voice sounds.`,
    },
    f0_mean_speech: {
        label: `Pitch (speech)`,
        measures:
            `The average fundamental frequency (F0) in Hz, measured from you reading either a sentence or full passage's worth of text.`,
        whyItMatters:
            `The fundamental frequency (F0) of your voice is a measure of its perceived pitch; in short, how high or low your voice sounds. Compared to vowel training, this metric also measures your ability to maintain your desired pitch over a longer period of time.`,
    },
    f0_sd_speech: {
        label: `Pitch variability`,
        measures:
            `How much your voice's pitch varies throughout the recording (the standard deviation of F0 in Hz).`,
        whyItMatters:
            `When you train with a zone target goal (like vocal androgyny), you're scored in part on how successfully you keep your pitch from varying too much from your chosen zone. Otherwise, how much you vary pitch as part of your vocal expression (prosody) can affect how your voice is subjectively gendered by others; for instance, stereotypically feminine speech in Anglophone countries is more pitch-variable than stereotypically masculine speech.`,
    },
    f1_a: {
        label: `Formant F1 (/a/)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the first formant (F1) in Hz, measured on a sustained /a/ vowel.`,
        whyItMatters:
            `F1 varies with vowel height (how close your tongue is to the roof of your mouth) and larynx position. As of 0.3.0, it's currently only included for comprehensiveness.`,
    },
    f2_a: {
        label: `Resonance (F2)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the second formant (F2) in Hz, measured on a sustained /a/ vowel.`,
        whyItMatters:
            `F2 varies with vowel backness (how close your tongue is to the back of your oral cavity) and larynx position. It broadly corresponds to your vocal resonance; it rises if your voice gets brighter, and falls if your voice gets darker. As such, it's our primary method of scoring progress on vocal resonance training.`,
    },
    f3_a: {
        label: `Formant F3 (/a/)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the third formant (F3) in Hz, measured on a sustained /a/ vowel.`,
        whyItMatters:
            `F3 varies with overall vowel production (things that affect F1 and F2 also significantly affect F3). As of 0.3.0, it's currently only included for comprehensiveness.`,
    },
    f1_i: {
        label: `Formant F1 (/i/)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the first formant (F1) in Hz, measured on a sustained /i/ vowel.`,
        whyItMatters:
            `F1 varies primarily with vowel height (how close your tongue is to the roof of your mouth). As of 0.3.0, we don't yet support any exercises for sustaining /i/ vowels.`,
    },
    f2_i: {
        label: `Formant F2 (/i/)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the second formant (F2) in Hz, measured on a sustained /i/ vowel.`,
        whyItMatters:
             `F2 varies with vowel backness (how close your tongue is to the back of your oral cavity) and larynx position. It broadly corresponds to your vocal resonance; it rises if your voice gets brighter, and falls if your voice gets darker. As such, it's our primary method of scoring progress on vocal resonance training.`,
    },
    f3_i: {
        label: `Formant F3 (/i/)`,
        measures:
            `Formants are concentrations of acoustic energy around a specific frequency. This is the third formant (F3) in Hz, measured on a sustained /i/ vowel.`,
        whyItMatters:
             `F3 varies with overall vowel production (things that affect F1 and F2 also significantly affect F3). As of 0.3.0, it's currently only included for comprehensiveness.`,
    },
    hnr_a: {
        label: `Harmonics-to-noise ratio`,
        measures:
            `This is the ratio of periodic (harmonic, voice) energy to noise energy in your recording(s), in dB.`,
        whyItMatters:
            `HNR strongly corresponds to how breathy your voice sounds. As of 0.3, we're not using it for scoring. However, a lower HNR ratio in your normal speaking voice (<10dB in adults, after accounting for any recording setup problems) is potentially a sign of problems with your vocal tract.`,
    },
    jitter_a: {
        label: `Jitter`,
        measures:
            `Jitter is your voice's cycle-to-cycle variation in pitch in a recording - micro-instabilities in the vibrations of your vocal cords.`,
        whyItMatters:
            `Jitter corresponds to how unsteady the pitch of your voice sounds. As of 0.3.0, it's currently only included for comprehensiveness, but it can rise if your voice is fatigued.`,
    },
    shimmer_a: {
        label: `Shimmer`,
        measures:
            `Shimmer is your voice's cycle-to-cycle variation in volume in a recording - micro-instabilities in the vibrations of your vocal cords.`,
        whyItMatters:
            `If vocal shimmer is high, it can make your voice sound breathy or hoarse. As of 0.3.0, it's currently only included for comprehensiveness, but it can rise if your voice is fatigued.`,
    },
    intensity_mean: {
        label: `Intensity`,
        measures:
            `How loud your voice is on average in dB over the recording.`,
        whyItMatters:
            `How loud the recording ends up being depends not only on your voice, but your recording setup, so this is primarily a quality check metric. A recording that's too loud can lead to clipping, while one that's too quiet risks an insufficiently high signal-to-noise ratio.`,
    },
    spectral_centroid: {
        label: `Spectral centroid`,
        measures:
            `The weighted average of all the frequencies (in Hz) present in your recordings. The more prevalent a frequency is, the more heavily it's weighted when computing the average.`,
        whyItMatters:
            `The combination of techniques you use to adjust pitch or resonance will definitionally affect your voice's spectral centroid. However, as of 0.3.0, it's currently only included for comprehensiveness.`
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