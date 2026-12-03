// Allowed-stimuli computation (issue #73).
//
// DESIGN NOTES
// ------------
// - Pure function over the API's `Goal` and `Stimulus` types: takes the
//   user's goals (each component's effective required features) and the
//   stimulus list (each stimulus's produced features) and returns the allowed
//   subset. Using the real API types (unlike `stats.ts`, which is generic
//   math) keeps this coupled to the structures it reasons about, so a schema
//   change surfaces here as a type error instead of silent drift.
// - Rule: a stimulus is allowed if it produces the required features of at
//   least one component across the user's goals. This is per-component "any",
//   not per-goal "all": the androgyny goal's features span sustained + speech
//   stimuli that no single stimulus produces, so "all" would exclude every
//   stimulus. A session that scores only some components is valid (missing
//   features score 0.0 on the backend).
// - Empty goals → no allowed stimuli. The product flow guarantees a user at
//   the session screen has a goal (onboarding forces creation; when goal
//   deletion is supported, users will require a goal to start a session, 
//   so callers will need to handle the no-goals case explicitly.

import type { Goal } from '../api/goals';
import type { Stimulus } from '../api/stimuli';

/**
 * The subset of `stimuli` the user may use, given their goals.
 *
 * A stimulus is allowed when it produces the required features of at least
 * one goal component. With no goals, no stimulus is allowed.
 */
export function allowedStimuli(goals: Goal[], stimuli: Stimulus[]): Stimulus[] {
    const requiredSets = goals
        .flatMap((goal) => goal.components)
        .map((component) => new Set(component.required_features));

    return stimuli.filter((stimulus) => {
        const produced = new Set(stimulus.features);
        return requiredSets.some((required) => {
            for (const feature of required) {
                if (!produced.has(feature)) return false;
            }
            return true;
        });
    });
}