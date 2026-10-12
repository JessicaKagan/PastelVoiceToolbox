// Auth context tests (M3 ticket §10): register/login → token stored;
// logout → token cleared.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { login, register } from '../api/auth';
import { getToken } from './token';
import { AuthProvider, useAuth } from './AuthContext';

vi.mock('../api/auth', () => ({
    login: vi.fn(),
    register: vi.fn(),
}));

const mockLogin = vi.mocked(login);
const mockRegister = vi.mocked(register);

function TestHarness() {
    const { token, login, register, logout } = useAuth();
    return (
        <div>
            <span data-testid="token">{token ?? 'none'}</span>
            <button onClick={() => login('a@b.com', 'password123')}>login</button>
            <button onClick={() => register('a@b.com', 'password123')}>register</button>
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
        localStorage.clear();
        vi.clearAllMocks();
    });

    it('stores the token on login', async () => {
        mockLogin.mockResolvedValue({ access_token: 'jwt-1', token_type: 'bearer' });
        const user = userEvent.setup();
        renderHarness();

        await user.click(screen.getByRole('button', { name: 'login' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-1'));
        expect(getToken()).toBe('jwt-1');
    });

    it('stores the token on register', async () => {
        mockRegister.mockResolvedValue({ access_token: 'jwt-2', token_type: 'bearer' });
        const user = userEvent.setup();
        renderHarness();

        await user.click(screen.getByRole('button', { name: 'register' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-2'));
        expect(getToken()).toBe('jwt-2');
    });

    it('clears the token on logout', async () => {
        mockLogin.mockResolvedValue({ access_token: 'jwt-1', token_type: 'bearer' });
        const user = userEvent.setup();
        renderHarness();

        await user.click(screen.getByRole('button', { name: 'login' }));
        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('jwt-1'));

        await user.click(screen.getByRole('button', { name: 'logout' }));

        await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('none'));
        expect(getToken()).toBeNull();
    });
});
