// App shell: routing + auth provider (M3 ticket §5, §7).
//
// DESIGN NOTES
// ------------
// - `AuthProvider` wraps the routes so every screen can call `useAuth()`
//   without prop drilling.
// - Guards (auth/guards.tsx) keep route groups honest: `PublicOnly` for the
//   auth screens, `RequireAuth` for onboarding and the session flow. App.tsx
//   is pure route composition.
// - The logged-in home screen reads onboarding state (consent + goal) via
//   TanStack Query and points the user at /onboarding until both are done,
//   then at /session to practice.

import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { listGoals } from './api/goals';
import { getMe } from './api/users';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { PublicOnly, RequireAuth } from './auth/guards';
import { LoginScreen } from './auth/LoginScreen';
import { RegisterScreen } from './auth/RegisterScreen';
import { Button } from './components/ui/button';
import { OnboardingFlow } from './onboarding/OnboardingFlow';
import { SessionFlow } from './session/SessionFlow';

function AuthedHome() {
    const { logout } = useAuth();
    const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
    const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: listGoals });

    const loading = meQuery.isLoading || goalsQuery.isLoading;
    const needsOnboarding =
        meQuery.data?.consent_accepted_at === null || (goalsQuery.data?.length ?? 0) === 0;

    return (
        <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
            {loading ? (
                <p className="text-muted-foreground">Loading…</p>
            ) : needsOnboarding ? (
                <>
                    <div>
                        <h1 className="text-2xl font-semibold">Welcome!</h1>
                        <p className="mt-2 text-muted-foreground">
                            A couple of quick steps to set up your practice.
                        </p>
                    </div>
                    <Button asChild>
                        <Link to="/onboarding">Complete onboarding</Link>
                    </Button>
                </>
            ) : (
                <>
                    <div>
                        <h1 className="text-2xl font-semibold">You're all set</h1>
                        <p className="mt-2 text-muted-foreground">
                            Your goal is ready. Time to practice.
                        </p>
                    </div>
                    <Button asChild>
                        <Link to="/session">Start a practice session</Link>
                    </Button>
                </>
            )}
            <Button variant="outline" onClick={logout}>
                Log out
            </Button>
        </div>
    );
}

function HomeScreen() {
    const { token } = useAuth();

    if (token === null) {
        return (
            <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 text-center">
                <div>
                    <h1 className="text-2xl font-semibold">Voice Toolbox</h1>
                    <p className="mt-2 text-muted-foreground">
                        Practice your voice goals with guided recordings and objective feedback.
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
            <Routes>
                <Route path="/" element={<HomeScreen />} />
                <Route element={<PublicOnly />}>
                    <Route path="/login" element={<LoginScreen />} />
                    <Route path="/register" element={<RegisterScreen />} />
                </Route>
                <Route element={<RequireAuth />}>
                    <Route path="/onboarding" element={<OnboardingFlow />} />
                    <Route path="/session" element={<SessionFlow />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </AuthProvider>
    );
}
