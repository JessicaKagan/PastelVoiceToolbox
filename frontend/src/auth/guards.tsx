// Route guards (M3 ticket §7; extracted from App.tsx per review 2026-10-01).
//
// DESIGN NOTES
// ------------
// - React has no built-in route guards: routing is react-router's job, and it
//   has no CanActivate-style interface. The idiomatic replacement is a guard
//   component used as a layout route — it renders <Outlet /> only when a
//   condition holds, otherwise it redirects. This is the closest analog to
//   Angular's route-level guards and keeps App.tsx as pure route composition.
// - `redirectTo` is a prop (not hardcoded) so guards are reusable outside the
//   root app — e.g., a logged-in user hitting /login could later be sent to
//   /onboarding instead of /.
// - `PublicOnly` keeps authenticated users off the auth screens; `RequireAuth`
//   (added in Unit 5) protects onboarding/session routes from anonymous users.
// - Boot gate (M5 §5.1): while the boot refresh is in flight we don't yet know
//   whether a session exists, so redirecting would be wrong (it would bounce a
//   logged-in user to /login on every reload). Both guards render a neutral
//   placeholder until `booted` is true.
// - Consent gate (M5 §5.5): `RequireConsent` nests inside `RequireAuth` and
//   blocks every authenticated route except /onboarding until the user's
//   accepted consent version is current. A version bump in code re-prompts
//   existing users; deep links can't bypass it. It reads the shared `me` query
//   (same ['me'] cache key as AuthedHome and OnboardingFlow), so no extra
//   fetch. While `me` loads it shows the neutral placeholder; on error it
//   shows the same "Couldn't load your account" state as onboarding.

import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet } from 'react-router-dom';

import { listGoals } from '../api/goals';
import { getMe } from '../api/users';
import { useAuth } from './AuthContext';

interface GuardProps {
    redirectTo?: string;
}

// Neutral placeholder shown while the boot refresh settles (M5 §5.1).
function Booting() {
    return (
        <div
            data-testid="auth-booting"
            className="flex min-h-svh items-center justify-center p-4 text-muted-foreground"
        >
            Loading…
        </div>
    );
}

export function PublicOnly({ redirectTo = '/' }: GuardProps) {
    const { token, booted } = useAuth();
    if (!booted) {
        return <Booting />;
    }
    if (token !== null) {
        return <Navigate to={redirectTo} replace />;
    }
    return <Outlet />;
}

export function RequireAuth({ redirectTo = '/login' }: GuardProps) {
    const { token, booted } = useAuth();
    if (!booted) {
        return <Booting />;
    }
    if (token === null) {
        return <Navigate to={redirectTo} replace />;
    }
    return <Outlet />;
}

// Consent gate (M5 §5.5): nested inside RequireAuth, this wraps all
// authenticated routes except /onboarding itself. A user whose accepted
// consent version is behind the code's current version is sent to /onboarding
// to re-consent before any other screen is reachable.
export function RequireConsent({ redirectTo = '/onboarding' }: GuardProps) {
    const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });

    if (meQuery.isLoading) {
        return <Booting />;
    }

    if (meQuery.isError) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load your account. Please try again.
            </div>
        );
    }

    const needsReconsent =
        (meQuery.data?.consent_version ?? 0) < (meQuery.data?.current_consent_version ?? 0);
    if (needsReconsent) {
        return <Navigate to={redirectTo} replace />;
    }

    return <Outlet />;
}

// Goal gate (issue #72): nested inside RequireConsent, this wraps the session
// route. The session's allowed-stimuli computation needs at least one goal
// with components to work from, so a user without one is sent to /onboarding.
// Defense in depth — the product flow already forces goal creation at
// onboarding.
export function RequireGoal({ redirectTo = '/onboarding' }: GuardProps) {
    const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: listGoals });

    if (goalsQuery.isLoading) {
        return <Booting />;
    }

    if (goalsQuery.isError) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load your goals. Please try again.
            </div>
        );
    }

    const hasUsableGoal = (goalsQuery.data ?? []).some((goal) => goal.components.length > 0);
    if (!hasUsableGoal) {
        return <Navigate to={redirectTo} replace />;
    }

    return <Outlet />;
}
