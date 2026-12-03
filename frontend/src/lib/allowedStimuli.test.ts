// Tests for the allowed-stimuli computation (issue #73).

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

const f0TargetGoal = goal([
    {
        id: 1,
        goal_type: 'f0_target',
        config: { target_f0_range: [180, 220] },
        weight: 1.0,
        required_features: ['f0_mean_sustained'],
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
    it('allows a stimulus that covers a goal component', () => {
        const allowed = allowedStimuli([f0TargetGoal], [aVowel, iVowel, sentence]);
        expect(allowed).toEqual([aVowel]);
    });

    it('allows no stimuli when the user has no goals', () => {
        // The product flow guarantees a goal at the session screen; callers
        // handle the no-goals case explicitly, so the helper returns [].
        const stimuli = [aVowel, iVowel, sentence];
        expect(allowedStimuli([], stimuli)).toEqual([]);
    });

    it('allows /a/ AND sentences for the androgyny goal (per-component any)', () => {
        // No single stimulus produces all three androgyny features, so the
        // rule must be per-component: /a/ covers f0 + f2, sentences cover
        // f0_sd_speech. /i/ covers none.
        const allowed = allowedStimuli([androgynyGoal], [aVowel, iVowel, sentence]);
        expect(allowed).toEqual([aVowel, sentence]);
    });

    it('excludes a stimulus that covers no component', () => {
        const allowed = allowedStimuli([f0TargetGoal], [iVowel, sentence]);
        expect(allowed).toEqual([]);
    });

    it('allows a stimulus covering all of one component even if it misses another', () => {
        // A multi-component goal: the stimulus must satisfy at least one
        // component in full, not every component.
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