// Onboarding flow: consent → goal wizard (M3 ticket §7.3, §8).
//
// DESIGN NOTES
// ------------
// - The flow is a state machine driven by two TanStack Query keys: `me`
//   (consent status) and `goals` (has the user created a goal?). If both are
//   satisfied the user is redirected home — the flow is idempotent, so
//   revisiting /onboarding is safe.
// - After consent, the updated profile is written straight into the `me`
//   cache via setQueryData — synchronous, so there's no flicker back to the
//   consent screen while a refetch would complete.
// - After goal creation we navigate home; the home screen's own queries
//   refetch on mount, so no cache invalidation is needed here.

import { Navigate, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { listGoals } from '../api/goals';
import { getMe } from '../api/users';
import { ConsentScreen } from './ConsentScreen';
import { GoalWizard } from './GoalWizard';

export function OnboardingFlow() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
    const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: listGoals });

    // Derived onboarding state. `!= null` treats both null and undefined as
    // "not accepted", so these are safe to compute before the loading/error
    // guards below (data may not be loaded yet).
    const consentAccepted = meQuery.data?.consent_accepted_at != null;
    const hasGoal = (goalsQuery.data?.length ?? 0) > 0;

    if (meQuery.isLoading || goalsQuery.isLoading) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                Loading…
            </div>
        );
    }

    if (meQuery.isError || goalsQuery.isError) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load your account. Please try again.
            </div>
        );
    }

    if (consentAccepted && hasGoal) {
        return <Navigate to="/" replace />;
    }

    if (!consentAccepted) {
        return (
            <ConsentScreen
                onAccepted={(profile) => {
                    queryClient.setQueryData(['me'], profile);
                }}
            />
        );
    }

    return (
        <GoalWizard
            onCreated={() => {
                navigate('/');
            }}
        />
    );
}
