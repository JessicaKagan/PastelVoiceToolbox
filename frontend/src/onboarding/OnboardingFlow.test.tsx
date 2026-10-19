// Onboarding flow tests (M5 §5.5): the consent step shows for never-accepted
// users AND when the accepted consent version is out of date; re-consent for a
// user with a goal returns to the app instead of re-running the goal wizard.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listGoals } from '../api/goals';
import { acceptConsent, getMe, type UserProfile } from '../api/users';
import { OnboardingFlow } from './OnboardingFlow';

vi.mock('../api/users', () => ({
    getMe: vi.fn(),
    acceptConsent: vi.fn(),
}));
vi.mock('../api/goals', () => ({
    listGoals: vi.fn(),
}));

const mockGetMe = vi.mocked(getMe);
const mockAcceptConsent = vi.mocked(acceptConsent);
const mockListGoals = vi.mocked(listGoals);

function profile(overrides: Partial<UserProfile> = {}) {
    return {
        id: 1,
        email: 'a@b.c',
        consent_accepted_at: '2026-10-01T00:00:00Z',
        consent_version: 1,
        current_consent_version: 1,
        ...overrides,
    };
}

function renderFlow() {
    const queryClient = new QueryClient();
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={['/onboarding']}>
                <Routes>
                    <Route path="/" element={<div>home screen</div>} />
                    <Route path="/onboarding" element={<OnboardingFlow />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('OnboardingFlow', () => {
    beforeEach(() => {
        mockGetMe.mockReset();
        mockAcceptConsent.mockReset();
        mockListGoals.mockReset();
    });

    it('shows the consent screen when the accepted version is out of date, even with a goal', async () => {
        mockGetMe.mockResolvedValue(profile({ consent_version: 1, current_consent_version: 2 }));
        mockListGoals.mockResolvedValue([
            {
                id: 1,
                name: 'Raise pitch',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [],
            },
        ]);
        renderFlow();

        expect(await screen.findByRole('button', { name: /i understand/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /raise pitch/i })).not.toBeInTheDocument();
    });

    it('returns to the app after re-consent when the user already has a goal', async () => {
        mockGetMe.mockResolvedValue(profile({ consent_version: 1, current_consent_version: 2 }));
        mockListGoals.mockResolvedValue([
            {
                id: 1,
                name: 'Raise pitch',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [],
            },
        ]);
        mockAcceptConsent.mockResolvedValue(
            profile({ consent_version: 2, current_consent_version: 2 }),
        );
        renderFlow();

        const user = userEvent.setup();
        await user.click(await screen.findByRole('button', { name: /i understand/i }));

        await waitFor(() => expect(screen.getByText('home screen')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: /raise pitch/i })).not.toBeInTheDocument();
    });

    it('continues to the goal wizard after first-time consent', async () => {
        mockGetMe.mockResolvedValue(
            profile({ consent_accepted_at: null, consent_version: null, current_consent_version: 1 }),
        );
        mockListGoals.mockResolvedValue([]);
        mockAcceptConsent.mockResolvedValue(profile({ consent_version: 1, current_consent_version: 1 }));
        renderFlow();

        const user = userEvent.setup();
        await user.click(await screen.findByRole('button', { name: /i understand/i }));

        await waitFor(() =>
            expect(screen.getByRole('button', { name: /raise pitch/i })).toBeInTheDocument(),
        );
    });
});