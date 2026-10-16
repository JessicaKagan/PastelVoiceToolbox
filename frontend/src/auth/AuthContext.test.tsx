// Auth context tests (M3 ticket §10; M5 §5.1): register/login → token stored;
// logout → token cleared + server notified; boot restore from the refresh
// cookie.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { login, logout, register } from '../api/auth';
import { refreshSession } from '../api/client';
import { clearToken, getToken } from './token';
import { AuthProvider, useAuth } from './AuthContext';

vi.mock('../api/auth', () => ({
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
}));

vi.mock('../api/client', () => ({
    setUnauthorizedHandler: vi.fn(),
    refreshSession: vi.fn(),
}));

const mockLogin = vi.mocked(login);
const mockRegister = vi.mocked(register);
const mockLogout = vi.mocked(logout);
const mockRefreshSession = vi.mocked(refreshSession);

function TestHarness() {
    const { token, booted, login, register, logout } = useAuth();
    return (
        <div>
            <span data-testid="token">{token ?? 'none'}</span>
            <span data-testid="booted">{String(booted)}</span>
            <button onClick={() => login('a@b.com', 'password123456')}>login</button>
            <button onClick={() => register('a@b.com', 'password123456')}>register</button>
            <button onClick={logout}>logout</button>
        </div>
    );
}

function renderHarness() {
    // AuthProvider calls useNavigate (M4 session-expiry UX), so it must be
    // inside a Router in tests.
    render(
        <MemoryRouter>
            <AuthProvider>
                <TestHarness />
            </AuthProvider>
        </MemoryRouter>,
    );
}

describe('AuthContext', () => {
    beforeEach(() => {
        // The access token is in-memory (M5 U8), so clear the module state
        // directly rather than localStorage.
        clearToken();
        vi.clearAllMocks();
        // Default: no session to restore on boot.
        mockRefreshSession.mockResolvedValue(null);
    });

    it('stores the token on login', async () => {
        mockLogin.mockResolvedValue({ access_token: 'jwt-1', token_type: 'bearer' });
        const user = userEvent.setup();
        renderHarness();
        await waitFor(() => expect(screen.getByTestId('booted')).toHaveTextContent('true'));

        await user.click(screen.getByRole('button', { name: 'login' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-1'));
        expect(getToken()).toBe('jwt-1');
    });

    it('stores the token on register', async () => {
        mockRegister.mockResolvedValue({ access_token: 'jwt-2', token_type: 'bearer' });
        const user = userEvent.setup();
        renderHarness();
        await waitFor(() => expect(screen.getByTestId('booted')).toHaveTextContent('true'));

        await user.click(screen.getByRole('button', { name: 'register' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-2'));
        expect(getToken()).toBe('jwt-2');
    });

    it('clears the token and notifies the server on logout', async () => {
        mockLogin.mockResolvedValue({ access_token: 'jwt-1', token_type: 'bearer' });
        mockLogout.mockResolvedValue(undefined);
        const user = userEvent.setup();
        renderHarness();
        await waitFor(() => expect(screen.getByTestId('booted')).toHaveTextContent('true'));

        await user.click(screen.getByRole('button', { name: 'login' }));
        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-1'));

        await user.click(screen.getByRole('button', { name: 'logout' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('none'));
        expect(getToken()).toBeNull();
        expect(mockLogout).toHaveBeenCalledTimes(1);
    });

    it('clears the token even if the logout request fails', async () => {
        mockLogin.mockResolvedValue({ access_token: 'jwt-1', token_type: 'bearer' });
        mockLogout.mockRejectedValue(new Error('network down'));
        const user = userEvent.setup();
        renderHarness();
        await waitFor(() => expect(screen.getByTestId('booted')).toHaveTextContent('true'));

        await user.click(screen.getByRole('button', { name: 'login' }));
        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-1'));

        await user.click(screen.getByRole('button', { name: 'logout' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('none'));
        expect(getToken()).toBeNull();
    });

    it('restores the session from the refresh cookie on boot', async () => {
        mockRefreshSession.mockResolvedValue('restored-jwt');
        renderHarness();

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('restored-jwt'));
        expect(getToken()).toBe('restored-jwt');
        expect(screen.getByTestId('booted')).toHaveTextContent('true');
    });

    it('marks boot complete with no session when the refresh fails', async () => {
        mockRefreshSession.mockResolvedValue(null);
        renderHarness();

        await waitFor(() => expect(screen.getByTestId('booted')).toHaveTextContent('true'));
        expect(screen.getByTestId('token')).toHaveTextContent('none');
        expect(getToken()).toBeNull();
    });
});
