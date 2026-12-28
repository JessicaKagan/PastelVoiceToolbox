// Goal management screen (M4 ticket §5.4).
//
// DESIGN NOTES
// ------------
// - The wizard (M3) remains the goal *creation* path; this screen edits an
//   existing goal's components (config + weight), removes components, and
//   re-baselines. The backend CRUD already exists.
// - Per-type component editors live in ./editors, each with its own Zod schema
//   and RHF form; the dispatch is a registry lookup on `goal_type` (issue #9
//   refactor). This screen is deliberately thin: queries, mutations, layout.
// - Mutations invalidate the `goals` query so the list reflects edits.
// - Individual component editors were originally included inline here. 
//   Issue #9 migrates them into separate editor components with a shared registry,
//   shared UI elements, and shared form hooks.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { listGoals, reBaseline, removeGoalComponent, updateGoalComponent } from '../api/goals';
import type { Goal, UpdateGoalComponentInput } from '../api/goals';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Toggletip } from '../components/ui/toggletip';
import { REBASELINE_HELP } from '../lib/toggletipContent';
import { ComponentEditor } from './editors';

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
            {/* Header: page title + back navigation to the dashboard. */}
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Manage goals</h1>
                <Button asChild variant="outline">
                    <Link to="/dashboard">Back to dashboard</Link>
                </Button>
            </div>

            {/* Empty state: no goals yet — the wizard (onboarding) creates them. */}
            {goalsQuery.data.length === 0 && (
                <Card>
                    <CardContent className="py-6 text-center text-muted-foreground">
                        No goals yet. Create one from onboarding.
                    </CardContent>
                </Card>
            )}

            {/* One card per goal: header (name + Re-baseline with help), then a
                ComponentEditor for each of the goal's components. The editor
                dispatch is a registry lookup on goal_type (issue #9). Each card
                is a <section>-shaped region (the shadcn Card renders a div); a
                section tag would be preferred but is deferred from issue #93's 
                work as non-neutral. */}
            {goalsQuery.data.map((goal) => (
                <Card key={goal.id}>
                    <CardHeader className="flex-row items-center justify-between">
                        <CardTitle>{goal.name}</CardTitle>
                        <div className="flex items-center gap-1">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleReBaseline(goal)}
                                disabled={reBaselineMutation.isPending}
                            >
                                Re-baseline
                            </Button>
                            <Toggletip
                                label="What does Re-baseline mean?"
                                content={REBASELINE_HELP}
                            />
                        </div>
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
