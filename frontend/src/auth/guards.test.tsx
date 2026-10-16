// Route guard tests (M5 §5.1): the boot gate must not redirect until the boot
// refresh has settled, then the token decides.

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { useAuth } from './AuthContext';
import { PublicOnly, RequireAuth } from './guards';

vi.mock('./AuthContext', () => ({
    useAuth: vi.fn(),
}));

const mockUseAuth = vi.mocked(useAuth);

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
