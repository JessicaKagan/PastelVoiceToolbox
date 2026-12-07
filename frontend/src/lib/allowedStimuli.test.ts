// Tests for the allowed-stimuli computation (issue #73; union-overlap rule
// clarified in issue #72).

import { describe, expect, it } from 'vitest';

import type { Goal } from '../api/goals';
import type { Stimulus } from '../api/stimuli';
import { allowedStimuli } from './allowedStimuli';

// V2-style stimulus fixtures (features mirror the backend registry).
const aVowel: Stimulus = {
    id: 1,
    kind: 'vowel',
    prompt_text: 'Sustain /a/',
    text: null,
    version: 2,
    features: ['f0_mean_sustained', 'f1_a', 'f2_a', 'f3_a'],
};
const iVowel: Stimulus = {
    id: 2,
    kind: 'vowel',
    prompt_text: 'Sustain /i/',
    text: null,
    version: 2,
    features: ['f1_i', 'f2_i', 'f3_i'],
};
const sentence: Stimulus = {
    id: 3,
    kind: 'sentence',
    prompt_text: 'Read the following sentence.',
    text: 'The blue spot is on the key again.',
    version: 2,
    features: ['f0_mean_speech', 'f0_sd_speech', 'intensity_mean'],
};
const passage: Stimulus = {
    id: 4,
    kind: 'passage',
    prompt_text: 'Read the following passage.',
    text: 'The rainbow passage.',
    version: 2,
    features: ['f0_mean_speech', 'f0_sd_speech', 'intensity_mean'],
};

function goal(components: Goal['components']): Goal {
    return {
        id: 1,
        name: 'test goal',
        composition: { strategy: 'weighted_sum' },
        status: 'active',
        baseline_session_id: null,
        components,
    };
}

// f0_target declares pitch in both sustained and connected speech (issue #72).
const f0TargetGoal = goal([
    {
        id: 1,
        goal_type: 'f0_target',
        config: { target_f0_range: [180, 220] },
        weight: 1.0,
        required_features: ['f0_mean_sustained', 'f0_mean_speech', 'f0_sd_speech'],
    },
]);

// resonance_trend is vowel-only: formants aren't produced by speech stimuli.
const resonanceGoal = goal([
    {
        id: 2,
        goal_type: 'resonance_trend',
        config: { direction: 'brighter' },
        weight: 1.0,
        required_features: ['f1_a', 'f2_a', 'f3_a'],
    },
]);

// The reported issue #72 case: raise pitch + brighten resonance.
const pitchResonanceGoal = goal([
    {
        id: 1,
        goal_type: 'f0_target',
        config: { target_f0_range: [180, 220] },
        weight: 1.0,
        required_features: ['f0_mean_sustained', 'f0_mean_speech', 'f0_sd_speech'],
    },
    {
        id: 2,
        goal_type: 'resonance_trend',
        config: { direction: 'brighter' },
        weight: 1.0,
        required_features: ['f1_a', 'f2_a', 'f3_a'],
    },
]);

// Androgyny goal (issue #9): three zone_target components, each resolving to
// its own config feature (issue #73).
const androgynyGoal = goal([
    {
        id: 1,
        goal_type: 'zone_target',
        config: { feature_id: 'f0_mean_sustained', target_zone: [150, 190] },
        weight: 1.0,
        required_features: ['f0_mean_sustained'],
    },
    {
        id: 2,
        goal_type: 'zone_target',
        config: { feature_id: 'f2_a', target_zone: [1100, 1500] },
        weight: 1.0,
        required_features: ['f2_a'],
    },
    {
        id: 3,
        goal_type: 'zone_target',
        config: { feature_id: 'f0_sd_speech', target_zone: [20, 40] },
        weight: 1.0,
        required_features: ['f0_sd_speech'],
    },
]);

describe('allowedStimuli', () => {
    it('allows a stimulus that produces any required feature', () => {
        const allowed = allowedStimuli([f0TargetGoal], [aVowel, iVowel, sentence, passage]);
        expect(allowed).toEqual([aVowel, sentence, passage]);
    });

    it('allows no stimuli when the user has no goals', () => {
        // The product flow guarantees a goal at the session screen; callers
        // handle the no-goals case explicitly, so the helper returns [].
        const stimuli = [aVowel, iVowel, sentence];
        expect(allowedStimuli([], stimuli)).toEqual([]);
    });

    it('allows /a/ AND sentences/passages for the androgyny goal', () => {
        // No single stimulus produces all three androgyny features, so the
        // rule is union overlap: /a/ covers f0 + f2, sentences/passages cover
        // f0_sd_speech. /i/ covers none.
        const allowed = allowedStimuli([androgynyGoal], [aVowel, iVowel, sentence, passage]);
        expect(allowed).toEqual([aVowel, sentence, passage]);
    });

    it('excludes a stimulus that produces no required feature', () => {
        const allowed = allowedStimuli([f0TargetGoal], [iVowel]);
        expect(allowed).toEqual([]);
    });

    it('allows a stimulus producing any feature of one component even if it misses another', () => {
        // A multi-component goal: the stimulus must satisfy at least one
        // component's features in part, not every component.
        const multiComponentGoal = goal([
            {
                id: 1,
                goal_type: 'f0_target',
                config: { target_f0_range: [180, 220] },
                weight: 1.0,
                required_features: ['f0_mean_sustained', 'f2_a'],
            },
            {
                id: 2,
                goal_type: 'zone_target',
                config: { feature_id: 'f0_sd_speech', target_zone: [20, 40] },
                weight: 1.0,
                required_features: ['f0_sd_speech'],
            },
        ]);
        const allowed = allowedStimuli([multiComponentGoal], [aVowel, sentence]);
        expect(allowed).toEqual([aVowel, sentence]);
    });

    it('allows a stimulus that covers only part of a component (union overlap, not all-of-component)', () => {
        // A component that needs both sustained AND speech pitch: no single
        // stimulus produces both, so the per-component "all" rule would
        // exclude everything. Union overlap keeps any stimulus that produces
        // at least one required feature. This test discriminates the two
        // rules — it fails under per-component "all".
        const pitchGoal = goal([
            {
                id: 1,
                goal_type: 'f0_target',
                config: { target_f0_range: [180, 220] },
                weight: 1.0,
                required_features: ['f0_mean_sustained', 'f0_mean_speech'],
            },
        ]);
        const allowed = allowedStimuli([pitchGoal], [aVowel, sentence]);
        expect(allowed).toEqual([aVowel, sentence]);
    });

    it('allows sentences/passages for a pitch + resonance goal (issue #72)', () => {
        // The reported bug: a user raising pitch (f0_target) and brightening
        // resonance (resonance_trend) could only select /a/. With the expanded
        // f0_target features and union overlap, the speech stimuli appear too.
        const allowed = allowedStimuli([pitchResonanceGoal], [aVowel, iVowel, sentence, passage]);
        expect(allowed).toEqual([aVowel, sentence, passage]);
    });

    it('keeps a resonance-only goal vowel-only', () => {
        // Formants are vowel-only: speech stimuli don't produce f1_a/f2_a/f3_a.
        const allowed = allowedStimuli([resonanceGoal], [aVowel, iVowel, sentence, passage]);
        expect(allowed).toEqual([aVowel]);
    });

    it('does not mutate the inputs', () => {
        // allowedStimuli() runs on a copied subset of the goals.
        // If this breaks, you made it pass them by reference and should revert
        // your changes.
        const stimuli = [aVowel, iVowel, sentence];
        const goals = [f0TargetGoal];
        allowedStimuli(goals, stimuli);
        expect(stimuli).toEqual([aVowel, iVowel, sentence]);
        expect(goals).toEqual([f0TargetGoal]);
    });
});
