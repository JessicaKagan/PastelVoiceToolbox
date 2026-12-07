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
// - Rule: a stimulus is allowed if it produces AT LEAST ONE feature that any
//   component across the user's goals requires (union overlap). A goal type
//   declares the features it is *about* (e.g. f0_target declares both
//   sustained and speech pitch), and any stimulus that exercises one of them
//   is usable.
// - Empty goals → no allowed stimuli. The product flow guarantees a user at
//   the session screen has a goal (onboarding forces creation; the RequireGoal
//   route guard enforces it), so callers treat the no-goals case as an error.

import type { Goal } from '../api/goals';
import type { Stimulus } from '../api/stimuli';

/**
 * The subset of `stimuli` the user may use, given their goals.
 *
 * A stimulus is allowed when it produces at least one feature that any goal
 * component requires. With no goals, no stimulus is allowed.
 */
export function allowedStimuli(goals: Goal[], stimuli: Stimulus[]): Stimulus[] {
    const required = new Set(
        goals
            .flatMap((goal) => goal.components)
            .flatMap((component) => component.required_features),
    );

    return stimuli.filter((stimulus) =>
        stimulus.features.some((feature) => required.has(feature)),
    );
}
