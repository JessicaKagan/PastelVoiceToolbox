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

import { Navigate, Outlet } from 'react-router-dom';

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
