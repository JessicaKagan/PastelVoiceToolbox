// Goal management screen (M4 ticket §5.4).
//
// DESIGN NOTES
// ------------
// - The wizard (M3) remains the goal *creation* path; this screen edits an
//   existing goal's components (config + weight), removes components, and
//   re-baselines. The backend CRUD already exists.
// - Each component type gets its own editor with a Zod schema (RHF), matching
//   the project's form approach. The editor dispatches on `goal_type`.
// - Mutations invalidate the `goals` query so the list reflects edits.

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import { listGoals, reBaseline, removeGoalComponent, updateGoalComponent } from '../api/goals';
import type { Goal, GoalComponent, UpdateGoalComponentInput } from '../api/goals';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

const f0Schema = z
    .object({
        f0Min: z.coerce.number().min(50, 'Min ≥ 50 Hz').max(400, 'Min ≤ 400 Hz'),
        f0Max: z.coerce.number().min(50, 'Max ≥ 50 Hz').max(400, 'Max ≤ 400 Hz'),
        weight: z.coerce.number().min(0, 'Weight ≥ 0').max(10, 'Weight ≤ 10'),
    })
    .refine((values) => values.f0Min < values.f0Max, {
        message: 'Min must be below max',
        path: ['f0Max'],
    });

const resonanceSchema = z.object({
    direction: z.enum(['brighter', 'darker']),
    weight: z.coerce.number().min(0, 'Weight ≥ 0').max(10, 'Weight ≤ 10'),
});

interface EditorProps {
    component: GoalComponent;
    onSave: (input: UpdateGoalComponentInput) => void;
    onRemove: () => void;
    isSaving: boolean;
}

function F0ComponentEditor({ component, onSave, onRemove, isSaving }: EditorProps) {
    const range = (component.config.target_f0_range as [number, number] | undefined) ?? [180, 220];
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<z.input<typeof f0Schema>, unknown, z.output<typeof f0Schema>>({
        resolver: zodResolver(f0Schema),
        defaultValues: { f0Min: range[0], f0Max: range[1], weight: component.weight },
    });

    const submit = (values: z.output<typeof f0Schema>) =>
        onSave({
            goal_type: 'f0_target',
            config: {
                target_f0_range: [values.f0Min, values.f0Max],
                // Preserve the goal's direction on save (issue #48) so editing
                // a lower-pitch goal doesn't drop the metadata. Existing goals
                // without the field default to "raise".
                direction:
                    (component.config.direction as 'raise' | 'lower' | undefined) ?? 'raise',
            },
            weight: values.weight,
        });

    return (
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-3" noValidate>
            <p className="text-sm font-medium">Pitch target (f0_target)</p>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                    <Label htmlFor={`f0Min-${component.id}`}>Min (Hz)</Label>
                    <Input
                        id={`f0Min-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('f0Min')}
                    />
                    {errors.f0Min && (
                        <p className="text-xs text-destructive">{errors.f0Min.message}</p>
                    )}
                </div>
                <div className="flex flex-col gap-1">
                    <Label htmlFor={`f0Max-${component.id}`}>Max (Hz)</Label>
                    <Input
                        id={`f0Max-${component.id}`}
                        type="number"
                        className="w-24"
                        {...register('f0Max')}
                    />
                    {errors.f0Max && (
                        <p className="text-xs text-destructive">{errors.f0Max.message}</p>
                    )}
                </div>
                <div className="flex flex-col gap-1">
                    <Label htmlFor={`weight-${component.id}`}>Weight</Label>
                    <Input
                        id={`weight-${component.id}`}
                        type="number"
                        step="0.1"
                        className="w-24"
                        {...register('weight')}
                    />
                    {errors.weight && (
                        <p className="text-xs text-destructive">{errors.weight.message}</p>
                    )}
                </div>
                <Button type="submit" size="sm" disabled={isSaving}>
                    Save
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={onRemove}>
                    Remove
                </Button>
            </div>
        </form>
    );
}

function ResonanceComponentEditor({ component, onSave, onRemove, isSaving }: EditorProps) {
    const direction = (component.config.direction as 'brighter' | 'darker' | undefined) ?? 'brighter';
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<z.input<typeof resonanceSchema>, unknown, z.output<typeof resonanceSchema>>({
        resolver: zodResolver(resonanceSchema),
        defaultValues: { direction, weight: component.weight },
    });

    const submit = (values: z.output<typeof resonanceSchema>) =>
        onSave({
            goal_type: 'resonance_trend',
            config: { direction: values.direction },
            weight: values.weight,
        });

    return (
        <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-3" noValidate>
            <p className="text-sm font-medium">Resonance direction (resonance_trend)</p>
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                    <Label htmlFor={`direction-${component.id}`}>Direction</Label>
                    <select
                        id={`direction-${component.id}`}
                        className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                        {...register('direction')}
                    >
                        <option value="brighter">Brighter (F2 up)</option>
                        <option value="darker">Darker (F2 down)</option>
                    </select>
                </div>
                <div className="flex flex-col gap-1">
                    <Label htmlFor={`weight-${component.id}`}>Weight</Label>
                    <Input
                        id={`weight-${component.id}`}
                        type="number"
                        step="0.1"
                        className="w-24"
                        {...register('weight')}
                    />
                    {errors.weight && (
                        <p className="text-xs text-destructive">{errors.weight.message}</p>
                    )}
                </div>
                <Button type="submit" size="sm" disabled={isSaving}>
                    Save
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={onRemove}>
                    Remove
                </Button>
            </div>
        </form>
    );
}

function ComponentEditor(props: EditorProps) {
    if (props.component.goal_type === 'f0_target') return <F0ComponentEditor {...props} />;
    if (props.component.goal_type === 'resonance_trend')
        return <ResonanceComponentEditor {...props} />;
    return (
        <p className="text-sm text-muted-foreground">
            Unsupported component type: {props.component.goal_type}
        </p>
    );
}

export function GoalManagementScreen() {
    const queryClient = useQueryClient();
    const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: listGoals });

    const invalidateGoals = () => queryClient.invalidateQueries({ queryKey: ['goals'] });

    const updateMutation = useMutation({
        mutationFn: (variables: {
            goalId: number;
            componentId: number;
            input: UpdateGoalComponentInput;
        }) => updateGoalComponent(variables.goalId, variables.componentId, variables.input),
        onSuccess: invalidateGoals,
    });
    const removeMutation = useMutation({
        mutationFn: (variables: { goalId: number; componentId: number }) =>
            removeGoalComponent(variables.goalId, variables.componentId),
        onSuccess: invalidateGoals,
    });
    const reBaselineMutation = useMutation({
        mutationFn: (goalId: number) => reBaseline(goalId),
        onSuccess: invalidateGoals,
    });

    const handleReBaseline = (goal: Goal) => {
        const confirmed = window.confirm(
            'Re-baseline to your most recent analyzed session? This changes the reference point for progress.',
        );
        if (confirmed) reBaselineMutation.mutate(goal.id);
    };

    if (goalsQuery.isLoading) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                Loading…
            </div>
        );
    }
    if (goalsQuery.isError || !goalsQuery.data) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load your goals.
            </div>
        );
    }

    return (
        <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-6 p-4">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Manage goals</h1>
                <Button asChild variant="outline">
                    <Link to="/dashboard">Back to dashboard</Link>
                </Button>
            </div>

            {goalsQuery.data.length === 0 && (
                <Card>
                    <CardContent className="py-6 text-center text-muted-foreground">
                        No goals yet. Create one from onboarding.
                    </CardContent>
                </Card>
            )}

            {goalsQuery.data.map((goal) => (
                <Card key={goal.id}>
                    <CardHeader className="flex-row items-center justify-between">
                        <CardTitle>{goal.name}</CardTitle>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleReBaseline(goal)}
                            disabled={reBaselineMutation.isPending}
                        >
                            Re-baseline
                        </Button>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-6">
                        {goal.components.map((component) => (
                            <ComponentEditor
                                key={component.id}
                                component={component}
                                isSaving={updateMutation.isPending}
                                onSave={(input) =>
                                    updateMutation.mutate({
                                        goalId: goal.id,
                                        componentId: component.id,
                                        input,
                                    })
                                }
                                onRemove={() =>
                                    removeMutation.mutate({
                                        goalId: goal.id,
                                        componentId: component.id,
                                    })
                                }
                            />
                        ))}
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}