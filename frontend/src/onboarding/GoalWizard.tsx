// Goal wizard (M3 ticket §8).
//
// DESIGN NOTES
// ------------
// - Always creates exactly one Goal (M3 decision). The direction picker maps
//   to components: raise/lower pitch → f0_target (direction raise/lower),
//   brighten/darker resonance → resonance_trend (direction brighter/darker),
//   raise both / lower both → both components. Composition is weighted_sum
//   except for androgyny, which combines three zone_target components with
//   all_required (M2 §7.3).
// - The F0 range is a placeholder (180–220 Hz, M3 §12), clearly labeled as
//   adjustable and not clinically validated. Published reference ranges are a
//   backlog item (spec §14).
// - "Androgynous voice" is the spec's "balance" option (§10.2), implemented
//   with the zone_target goal type (issue #9): converge F0, resonance, and
//   variability to perceptual middles instead of maximizing or minimizing.
// - Direction is plain state (a choice UI, not validated input); the F0 range
//   is a React Hook Form + Zod form because it has real validation rules
//   (bounds + min < max).

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { cn } from 'cn';
import { z } from 'zod';

import { ApiError } from '../api/client';
import { createGoal } from '../api/goals';
import type { CreateGoalInput } from '../api/goals';
import { Button } from '../components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

type Direction =
    | 'raise_pitch'
    | 'brighten_resonance'
    | 'lower_pitch'
    | 'raise_both'
    | 'darker_resonance'
    | 'darker_both'
    | 'androgyny';

// Metadata for the direction buttons displayed to users.
const DIRECTIONS: Array<{ value: Direction; label: string; description: string }> = [
    {
        value: 'raise_pitch',
        label: 'Raise pitch',
        description: 'Work toward a higher, more feminine-typical pitch range',
    },
    {
        value: 'lower_pitch',
        label: 'Lower pitch',
        description: 'Work toward a lower, more masculine-typical pitch range',
    },
    {
        value: 'brighten_resonance',
        label: 'Brighten resonance',
        description: 'Shift resonance toward a brighter, more forward placement',
    },
    {
        value: 'raise_both',
        label: 'Raise both',
        description: 'Work on raising pitch and brightening resonance together',
    },
    {
        value: 'darker_resonance',
        label: 'Lower resonance',
        description: 'Shift resonance toward a darker, more masculine-typical placement',
    },
    {
        value: 'darker_both',
        label: 'Lower both',
        description: 'Work on lowering pitch and darkening resonance together',
    },
    {
        value: 'androgyny',
        label: 'Androgynous voice',
        description:
            "Work toward a voice that's not obviously feminine or masculine — a perceptual middle",
    },
];

// A keyed lookup for goal names, which are used when creating user goal objects
// in the backend. Keys here must match values in DIRECTIONS, and the names are
// later displayed to users in the dashboard and goal management screens.
const DIRECTION_NAMES: Record<Direction, string> = {
    raise_pitch: 'Raise pitch',
    brighten_resonance: 'Brighten resonance',
    lower_pitch: 'Lower pitch',
    raise_both: 'Raise pitch + brighten resonance',
    darker_resonance: 'Lower resonance',
    darker_both: 'Lower pitch + darker resonance',
    androgyny: 'Androgynous voice',
};

// Placeholder ranges (M3 §12, issue #48): not clinically validated; 
// adjustable in-wizard. The higher range is for transfeminine goals, 
// and the lower range is for transmasculine goals.
const DEFAULT_HIGHER_F0_RANGE = { f0Min: 180, f0Max: 220 };
const DEFAULT_LOWER_F0_RANGE = { f0Min: 100, f0Max: 140 };

// Androgyny zone defaults (issue #9): middle-range placeholders, same status
// as the F0 ranges above. Only the F0 zone is adjustable in-wizard; the F2
// and variability zones are fixed placeholders, editable later in goal
// management (every androgyny component is a zone_target the screen edits).
const DEFAULT_ANDROGYNY_F0_ZONE = { f0Min: 150, f0Max: 190 };
const DEFAULT_ANDROGYNY_F2_ZONE = [1100, 1500] as const;
const DEFAULT_ANDROGYNY_VARIABILITY_ZONE = [20, 40] as const;

const f0Schema = z
    .object({
        f0Min: z.coerce
            .number()
            .min(50, 'Min must be at least 50 Hz')
            .max(400, 'Min must be at most 400 Hz'),
        f0Max: z.coerce
            .number()
            .min(50, 'Max must be at least 50 Hz')
            .max(400, 'Max must be at most 400 Hz'),
    })
    .refine((values) => values.f0Min < values.f0Max, {
        message: 'Minimum must be below maximum',
        path: ['f0Max'],
    });

type F0FormValues = z.infer<typeof f0Schema>;

interface GoalWizardProps {
    onCreated: () => void;
}

export function GoalWizard({ onCreated }: GoalWizardProps) {
    const [direction, setDirection] = useState<Direction | null>(null);
    const [error, setError] = useState<string | null>(null);

    const needsF0 =
        direction === 'raise_pitch' ||
        direction === 'lower_pitch' ||
        direction === 'raise_both' ||
        direction === 'darker_both' ||
        direction === 'androgyny';

    // z.coerce.number() makes the schema input type `unknown` (the raw string
    // from the input); the explicit generics tell RHF the field type is the
    // schema input and the submit payload is the schema output (numbers).
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<z.input<typeof f0Schema>, unknown, z.output<typeof f0Schema>>({
        resolver: zodResolver(f0Schema),
        defaultValues: DEFAULT_HIGHER_F0_RANGE,
    });

    // Reset the F0 form to the direction-appropriate default when the direction
    // changes (issue #48): lower-pitch goals start from a lower range.
    useEffect(() => {
        reset(
            direction === 'androgyny'
                ? DEFAULT_ANDROGYNY_F0_ZONE
                : direction === 'lower_pitch' || direction === 'darker_both'
                  ? DEFAULT_LOWER_F0_RANGE
                  : DEFAULT_HIGHER_F0_RANGE,
        );
    }, [direction, reset]);

    const createMutation = useMutation({
        mutationFn: (input: CreateGoalInput) => createGoal(input),
        onSuccess: onCreated,
        onError: (err) => {
            setError(
                err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
            );
        },
    });

    const buildGoal = (f0: F0FormValues): CreateGoalInput => {
        // Androgyny is a composite zone goal: F0, resonance, and variability
        // must all converge, so it uses all_required composition (M2 §7.3).
        if (direction === 'androgyny') {
            return {
                name: DIRECTION_NAMES.androgyny,
                composition: { strategy: 'all_required' },
                components: [
                    {
                        goal_type: 'zone_target',
                        config: {
                            feature_id: 'f0_mean_sustained',
                            target_zone: [f0.f0Min, f0.f0Max],
                        },
                        weight: 1,
                    },
                    {
                        goal_type: 'zone_target',
                        config: {
                            feature_id: 'f2_a',
                            target_zone: [...DEFAULT_ANDROGYNY_F2_ZONE],
                        },
                        weight: 1,
                    },
                    {
                        goal_type: 'zone_target',
                        config: {
                            feature_id: 'f0_sd_speech',
                            target_zone: [...DEFAULT_ANDROGYNY_VARIABILITY_ZONE],
                        },
                        weight: 1,
                    },
                ],
            };
        }
        const components: CreateGoalInput['components'] = [];
        const wantsF0 =
            direction === 'raise_pitch' ||
            direction === 'lower_pitch' ||
            direction === 'raise_both' ||
            direction === 'darker_both';
        const wantsResonance =
            direction === 'brighten_resonance' ||
            direction === 'raise_both' ||
            direction === 'darker_resonance' ||
            direction === 'darker_both';
        if (wantsF0) {
            components.push({
                goal_type: 'f0_target',
                config: {
                    target_f0_range: [f0.f0Min, f0.f0Max],
                    // Direction records intent (issue #48); the shape is
                    // symmetric, so the range expresses the actual target.
                    direction:
                        direction === 'lower_pitch' || direction === 'darker_both'
                            ? 'lower'
                            : 'raise',
                },
                weight: 1,
            });
        }
        if (wantsResonance) {
            components.push({
                goal_type: 'resonance_trend',
                // Explicit direction (issue #59): the backend defaults to
                // "brighter", but the wizard output is self-describing.
                config: {
                    direction:
                        direction === 'darker_resonance' || direction === 'darker_both'
                            ? 'darker'
                            : 'brighter',
                },
                weight: 1,
            });
        }
        return {
            name: DIRECTION_NAMES[direction as Direction],
            composition: { strategy: 'weighted_sum' },
            components,
        };
    };

    const handleConfirm = (f0: F0FormValues) => {
        if (direction === null) return;
        createMutation.mutate(buildGoal(f0));
    };

    const handleConfirmWithoutF0 = () => {
        if (direction === null) return;
        // F0 values are unused for a resonance-only goal; pass defaults.
        createMutation.mutate(buildGoal(DEFAULT_HIGHER_F0_RANGE));
    };

    return (
        <div className="flex min-h-svh items-center justify-center p-4">
            <Card className="w-full max-w-lg">
                <CardHeader>
                    <CardTitle>Set up your goal</CardTitle>
                    <CardDescription>What would you like to work toward?</CardDescription>
                </CardHeader>
                <CardContent>
                    {/* Direction picker: the choice maps to goal components (see
                        buildGoal) — a plain button list, not a validated form. */}
                    <div className="flex flex-col gap-3">
                        <ul className="flex flex-col gap-3">
                        {DIRECTIONS.map((option) => (
                            <li key={option.value}>
                                <button
                                    type="button"
                                    onClick={() => setDirection(option.value)}
                                    aria-pressed={direction === option.value}
                                    className={cn(
                                        'flex w-full flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                                        direction === option.value
                                            ? 'border-primary bg-primary/5'
                                            : 'border-border hover:bg-muted',
                                    )}
                                >
                                    <span className="font-medium">{option.label}</span>
                                    <span className="text-sm text-muted-foreground">
                                        {option.description}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                        {/* F0 form: shown only for pitch-involving directions; the
                            target range is a validated RHF + Zod form (bounds, min < max). */}
                        {needsF0 && (
                            <form
                                onSubmit={handleSubmit(handleConfirm)}
                                className="mt-2 flex flex-col gap-4"
                                noValidate
                            >
                                <div>
                                    <p className="text-sm text-muted-foreground">
                                        Suggested target range — a placeholder, adjust to your
                                        voice:
                                    </p>
                                    <div className="mt-2 flex items-end gap-3">
                                        <div className="flex flex-col gap-2">
                                            <Label htmlFor="f0Min">Min (Hz)</Label>
                                            <Input
                                                id="f0Min"
                                                type="number"
                                                inputMode="numeric"
                                                aria-invalid={errors.f0Min ? true : undefined}
                                                {...register('f0Min')}
                                            />
                                            {errors.f0Min && (
                                                <p className="text-sm text-destructive">
                                                    {errors.f0Min.message}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-2">
                                            <Label htmlFor="f0Max">Max (Hz)</Label>
                                            <Input
                                                id="f0Max"
                                                type="number"
                                                inputMode="numeric"
                                                aria-invalid={errors.f0Max ? true : undefined}
                                                {...register('f0Max')}
                                            />
                                            {errors.f0Max && (
                                                <p className="text-sm text-destructive">
                                                    {errors.f0Max.message}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                {error && (
                                    <p
                                        role="alert"
                                        aria-live="polite"
                                        className="text-sm text-destructive"
                                    >
                                        {error}
                                    </p>
                                )}
                                <Button type="submit" disabled={createMutation.isPending}>
                                    {createMutation.isPending ? 'Creating…' : 'Create goal'}
                                </Button>
                            </form>
                        )}

                        {/* Resonance-only path: no F0 form — create with the default
                            F0 range (the values are unused for a resonance goal). */}
                        {(direction === 'brighten_resonance' || direction === 'darker_resonance') && (
                            <>
                                {error && (
                                    <p
                                        role="alert"
                                        aria-live="polite"
                                        className="text-sm text-destructive"
                                    >
                                        {error}
                                    </p>
                                )}
                                <Button
                                    onClick={handleConfirmWithoutF0}
                                    disabled={createMutation.isPending}
                                    className="mt-2"
                                >
                                    {createMutation.isPending ? 'Creating…' : 'Create goal'}
                                </Button>
                            </>
                        )}
                    </div>
                </CardContent>
                <CardFooter className="justify-center">
                    <p className="text-sm text-muted-foreground">You can adjust your goal later.</p>
                </CardFooter>
            </Card>
        </div>
    );
}
