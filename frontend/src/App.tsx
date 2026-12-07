// App shell: routing + auth provider (M3 ticket §5, §7; M4 ticket §5.6).
//
// DESIGN NOTES
// ------------
// - `AuthProvider` wraps the routes so every screen can call `useAuth()`
//   without prop drilling.
// - Guards (auth/guards.tsx) keep route groups honest: `PublicOnly` for the
//   auth screens, `RequireAuth` for the authenticated screens, and
//   `RequireConsent` (nested inside RequireAuth) for everything except
//   /onboarding — a consent version bump re-prompts before any other screen
//   is reachable. App.tsx is pure route composition.
// - The logged-in home screen reads onboarding state (consent + goal) via
//   TanStack Query and points the user at /onboarding until both are done,
//   then redirects to the dashboard (the M4 home).

import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { listGoals } from './api/goals';
import { getMe } from './api/users';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { PublicOnly, RequireAuth, RequireConsent, RequireGoal } from './auth/guards';
import { LoginScreen } from './auth/LoginScreen';
import { RegisterScreen } from './auth/RegisterScreen';
import { Button } from './components/ui/button';
import { OnboardingFlow } from './onboarding/OnboardingFlow';
import { SessionFlow } from './session/SessionFlow';
import { SettingsScreen } from './settings/SettingsScreen';

// The M4 reporting screens are code-split: Recharts is heavy, and these
// screens aren't needed until a user has completed a session. They load on
// first visit, keeping the initial bundle small.
const DashboardScreen = lazy(() =>
    import('./dashboard/DashboardScreen').then((module) => ({
        default: module.DashboardScreen,
    })),
);
const ReportScreen = lazy(() =>
    import('./report/ReportScreen').then((module) => ({
        default: module.ReportScreen,
    })),
);
const GoalManagementScreen = lazy(() =>
    import('./goals/GoalManagementScreen').then((module) => ({
        default: module.GoalManagementScreen,
    })),
);

function AuthedHome() {
    const { logout } = useAuth();
    const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
    const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: listGoals });

    const loading = meQuery.isLoading || goalsQuery.isLoading;

    // Consent is current when the accepted version >= the code's current
    // version (M5 §5.5); a null accepted version (never consented) counts as
    // out of date. Defense in depth — RequireConsent normally redirects first.
    const needsReconsent = (meQuery.data?.consent_version ?? 0) < (meQuery.data?.current_consent_version ?? 0);
    const needsGoalsSet = (goalsQuery.data?.length ?? 0) === 0;
    const needsOnboarding = needsReconsent || needsGoalsSet;

    return (
        <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
            {loading ? (
                <p className="text-muted-foreground">Loading…</p>
            ) : needsOnboarding ? (
                <>
                    <div>
                        <h1 className="text-2xl font-semibold">Welcome!</h1>
                        <p className="mt-2 text-muted-foreground">
                            Choose your goals, learn how Pastel works, and get started.
                        </p>
                    </div>
                    <Button asChild>
                        <Link to="/onboarding">Complete onboarding</Link>
                    </Button>
                </>
            ) : (
                <Navigate to="/dashboard" replace />
            )}
            {!loading && needsOnboarding && (
                <Button variant="outline" onClick={logout}>
                    Log out
                </Button>
            )}
        </div>
    );
}

function HomeScreen() {
    const { token } = useAuth();

    if (token === null) {
        return (
            <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
                <div>
                    <h1 className="text-2xl font-semibold">Pastel Voice Toolbox</h1>
                    <p className="mt-2 text-muted-foreground">
                        Pastel is for every hue of voice.
                    </p>
                </div>
                <div className="flex gap-3">
                    <Button asChild>
                        <Link to="/register">Get started</Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link to="/login">Log in</Link>
                    </Button>
                </div>
            </div>
        );
    }

    return <AuthedHome />;
}

export default function App() {
    return (
        <AuthProvider>
            <Suspense
                fallback={
                    <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                        Loading…
                    </div>
                }
            >
                <Routes>
                    <Route path="/" element={<HomeScreen />} />
                    <Route element={<PublicOnly />}>
                        <Route path="/login" element={<LoginScreen />} />
                        <Route path="/register" element={<RegisterScreen />} />
                    </Route>
                    <Route element={<RequireAuth />}>
                        <Route path="/onboarding" element={<OnboardingFlow />} />
                        <Route element={<RequireConsent />}>
                            <Route element={<RequireGoal />}>
                                <Route path="/session" element={<SessionFlow />} />
                            </Route>
                            <Route path="/dashboard" element={<DashboardScreen />} />
                            <Route path="/sessions/:sessionId/report" element={<ReportScreen />} />
                            <Route path="/goals" element={<GoalManagementScreen />} />
                            <Route path="/settings" element={<SettingsScreen />} />
                        </Route>
                    </Route>
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </Suspense>
        </AuthProvider>
    );
}
