// Route guard tests (M5 §5.1, §5.5): the boot gate must not redirect until the
// boot refresh has settled, then the token decides; RequireConsent blocks
// authenticated routes until the accepted consent version is current.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listGoals } from '../api/goals';
import { getMe } from '../api/users';
import { useAuth } from './AuthContext';
import { PublicOnly, RequireAuth, RequireConsent, RequireGoal } from './guards';

vi.mock('./AuthContext', () => ({
    useAuth: vi.fn(),
}));
vi.mock('../api/users', () => ({
    getMe: vi.fn(),
}));
vi.mock('../api/goals', () => ({
    listGoals: vi.fn(),
}));

const mockUseAuth = vi.mocked(useAuth);
const mockGetMe = vi.mocked(getMe);
const mockListGoals = vi.mocked(listGoals);

function authValue(overrides: Partial<ReturnType<typeof useAuth>>) {
    return {
        token: null,
        booted: true,
        login: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
        ...overrides,
    };
}

function renderGuards(initialPath: string) {
    render(
        <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
                <Route path="/" element={<div>home screen</div>} />
                <Route element={<PublicOnly />}>
                    <Route path="/login" element={<div>login screen</div>} />
                </Route>
                <Route element={<RequireAuth />}>
                    <Route path="/dashboard" element={<div>dashboard screen</div>} />
                </Route>
            </Routes>
        </MemoryRouter>,
    );
}

// RequireConsent reads the `me` query, so these tests need a QueryClientProvider.
// retry:false so a rejected getMe settles into the error state immediately
// instead of holding the loading placeholder through Query's retry backoff.
function renderConsentGuards(initialPath: string) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[initialPath]}>
                <Routes>
                    <Route path="/" element={<div>home screen</div>} />
                    <Route path="/onboarding" element={<div>onboarding screen</div>} />
                    <Route element={<RequireAuth />}>
                        <Route element={<RequireConsent />}>
                            <Route path="/dashboard" element={<div>dashboard screen</div>} />
                        </Route>
                    </Route>
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

// RequireGoal reads the `goals` query, so these tests need a QueryClientProvider.
function renderGoalGuards(initialPath: string) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[initialPath]}>
                <Routes>
                    <Route path="/" element={<div>home screen</div>} />
                    <Route path="/onboarding" element={<div>onboarding screen</div>} />
                    <Route element={<RequireAuth />}>
                        <Route element={<RequireGoal />}>
                            <Route path="/session" element={<div>session screen</div>} />
                        </Route>
                    </Route>
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('route guards', () => {
    it('RequireAuth shows a placeholder while booting (no redirect)', () => {
        mockUseAuth.mockReturnValue(authValue({ token: null, booted: false }));
        renderGuards('/dashboard');

        expect(screen.getByTestId('auth-booting')).toBeInTheDocument();
        expect(screen.queryByText('dashboard screen')).not.toBeInTheDocument();
        expect(screen.queryByText('login screen')).not.toBeInTheDocument();
    });

    it('RequireAuth redirects to /login once booted with no token', () => {
        mockUseAuth.mockReturnValue(authValue({ token: null, booted: true }));
        renderGuards('/dashboard');

        expect(screen.getByText('login screen')).toBeInTheDocument();
    });

    it('RequireAuth renders the route once booted with a token', () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        renderGuards('/dashboard');

        expect(screen.getByText('dashboard screen')).toBeInTheDocument();
    });

    it('PublicOnly shows a placeholder while booting (no redirect)', () => {
        mockUseAuth.mockReturnValue(authValue({ token: null, booted: false }));
        renderGuards('/login');

        expect(screen.getByTestId('auth-booting')).toBeInTheDocument();
        expect(screen.queryByText('login screen')).not.toBeInTheDocument();
    });

    it('PublicOnly redirects an authenticated user away from /login', () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        renderGuards('/login');

        expect(screen.getByText('home screen')).toBeInTheDocument();
    });

    it('PublicOnly renders the auth screen for an anonymous user', () => {
        mockUseAuth.mockReturnValue(authValue({ token: null, booted: true }));
        renderGuards('/login');

        expect(screen.getByText('login screen')).toBeInTheDocument();
    });
});

describe('RequireConsent', () => {
    beforeEach(() => {
        mockGetMe.mockReset();
    });

    it('redirects to /onboarding when the accepted consent version is out of date', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockGetMe.mockResolvedValue({
            id: 1,
            email: 'a@b.c',
            consent_accepted_at: '2026-10-01T00:00:00Z',
            consent_version: 1,
            current_consent_version: 2,
        });
        renderConsentGuards('/dashboard');

        expect(await screen.findByText('onboarding screen')).toBeInTheDocument();
        expect(screen.queryByText('dashboard screen')).not.toBeInTheDocument();
    });

    it('redirects to /onboarding when consent was never accepted', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockGetMe.mockResolvedValue({
            id: 1,
            email: 'a@b.c',
            consent_accepted_at: null,
            consent_version: null,
            current_consent_version: 1,
        });
        renderConsentGuards('/dashboard');

        expect(await screen.findByText('onboarding screen')).toBeInTheDocument();
    });

    it('renders the route when the accepted consent version is current', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockGetMe.mockResolvedValue({
            id: 1,
            email: 'a@b.c',
            consent_accepted_at: '2026-10-01T00:00:00Z',
            consent_version: 2,
            current_consent_version: 2,
        });
        renderConsentGuards('/dashboard');

        expect(await screen.findByText('dashboard screen')).toBeInTheDocument();
    });

    it('shows a placeholder while the me query loads', () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockGetMe.mockReturnValue(new Promise(() => {}));
        renderConsentGuards('/dashboard');

        expect(screen.getByTestId('auth-booting')).toBeInTheDocument();
    });

    it('shows an error state when the me query fails', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockGetMe.mockRejectedValue(new Error('boom'));
        renderConsentGuards('/dashboard');

        expect(await screen.findByText(/couldn't load your account/i)).toBeInTheDocument();
    });
});

describe('RequireGoal', () => {
    beforeEach(() => {
        mockListGoals.mockReset();
    });

    it('redirects to /onboarding when the user has no goals', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockListGoals.mockResolvedValue([]);
        renderGoalGuards('/session');

        expect(await screen.findByText('onboarding screen')).toBeInTheDocument();
        expect(screen.queryByText('session screen')).not.toBeInTheDocument();
    });

    it('redirects to /onboarding when no goal has components', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockListGoals.mockResolvedValue([
            {
                id: 1,
                name: 'empty goal',
                composition: {},
                status: 'active',
                baseline_session_id: null,
                components: [],
            },
        ]);
        renderGoalGuards('/session');

        expect(await screen.findByText('onboarding screen')).toBeInTheDocument();
        expect(screen.queryByText('session screen')).not.toBeInTheDocument();
    });

    it('renders the session route when a goal has components', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockListGoals.mockResolvedValue([
            {
                id: 1,
                name: 'feminine voice',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 1,
                        goal_type: 'f0_target',
                        config: { target_f0_range: [180, 220] },
                        weight: 1.0,
                        required_features: ['f0_mean_sustained'],
                    },
                ],
            },
        ]);
        renderGoalGuards('/session');

        expect(await screen.findByText('session screen')).toBeInTheDocument();
    });

    it('shows a placeholder while the goals query loads', () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockListGoals.mockReturnValue(new Promise(() => {}));
        renderGoalGuards('/session');

        expect(screen.getByTestId('auth-booting')).toBeInTheDocument();
        expect(screen.queryByText('session screen')).not.toBeInTheDocument();
    });

    it('shows an error state when the goals query fails', async () => {
        mockUseAuth.mockReturnValue(authValue({ token: 'jwt', booted: true }));
        mockListGoals.mockRejectedValue(new Error('boom'));
        renderGoalGuards('/session');

        expect(await screen.findByText(/couldn't load your goals/i)).toBeInTheDocument();
        expect(screen.queryByText('session screen')).not.toBeInTheDocument();
    });
});
