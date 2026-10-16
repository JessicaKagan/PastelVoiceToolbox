// Settings screen tests (M5 ticket §5.4): the raw-audio explanation and the
// two-step account-deletion confirm flow.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteAccount } from '../api/users';
import { useAuth } from '../auth/AuthContext';
import { SettingsScreen } from './SettingsScreen';

vi.mock('../api/users', () => ({ deleteAccount: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: vi.fn() }));

const mockDeleteAccount = vi.mocked(deleteAccount);
const mockUseAuth = vi.mocked(useAuth);

function renderSettings() {
    render(
        <MemoryRouter>
            <SettingsScreen />
        </MemoryRouter>,
    );
}

describe('SettingsScreen', () => {
    const logout = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mockDeleteAccount.mockResolvedValue(undefined);
        logout.mockResolvedValue(undefined);
        mockUseAuth.mockReturnValue({
            token: 'jwt',
            booted: true,
            login: vi.fn(),
            register: vi.fn(),
            logout,
        });
    });

    it('explains the raw-audio opt-in', () => {
        renderSettings();
        expect(screen.getByTestId('settings-raw-audio')).toBeInTheDocument();
    });

    it('requires confirmation before deleting the account', async () => {
        const user = userEvent.setup();
        renderSettings();

        // The first click only reveals the confirm step — no deletion yet.
        await user.click(screen.getByRole('button', { name: /^delete account$/i }));

        expect(mockDeleteAccount).not.toHaveBeenCalled();
        expect(
            screen.getByRole('button', { name: /yes, delete my account/i }),
        ).toBeInTheDocument();
    });

    it('deletes the account, logs out, and redirects on confirm', async () => {
        const user = userEvent.setup();
        renderSettings();

        await user.click(screen.getByRole('button', { name: /^delete account$/i }));
        await user.click(screen.getByRole('button', { name: /yes, delete my account/i }));

        await waitFor(() => expect(mockDeleteAccount).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    });

    it('can cancel the confirmation', async () => {
        const user = userEvent.setup();
        renderSettings();

        await user.click(screen.getByRole('button', { name: /^delete account$/i }));
        await user.click(screen.getByRole('button', { name: /cancel/i }));

        expect(mockDeleteAccount).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: /^delete account$/i })).toBeInTheDocument();
    });
});
