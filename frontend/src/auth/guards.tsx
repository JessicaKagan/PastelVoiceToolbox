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

import { Navigate, Outlet } from 'react-router-dom';

import { useAuth } from './AuthContext';

interface GuardProps {
    redirectTo?: string;
}

export function PublicOnly({ redirectTo = '/' }: GuardProps) {
    const { token } = useAuth();
    if (token !== null) {
        return <Navigate to={redirectTo} replace />;
    }
    return <Outlet />;
}

export function RequireAuth({ redirectTo = '/login' }: GuardProps) {
    const { token } = useAuth();
    if (token === null) {
        return <Navigate to={redirectTo} replace />;
    }
    return <Outlet />;
}
