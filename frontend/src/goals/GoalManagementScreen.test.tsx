// Goal management screen tests (M4 ticket §6): edit component → PATCH
// payload; remove; re-baseline.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
    listGoals,
    reBaseline,
    removeGoalComponent,
    updateGoalComponent,
} from '../api/goals';
import { GoalManagementScreen } from './GoalManagementScreen';

vi.mock('../api/goals', () => ({
    listGoals: vi.fn(),
    updateGoalComponent: vi.fn(),
    removeGoalComponent: vi.fn(),
    reBaseline: vi.fn(),
}));

const mockListGoals = vi.mocked(listGoals);
const mockUpdateGoalComponent = vi.mocked(updateGoalComponent);
const mockRemoveGoalComponent = vi.mocked(removeGoalComponent);
const mockReBaseline = vi.mocked(reBaseline);

function renderGoals() {
    const queryClient = new QueryClient();
    // The screen uses <Link>, so it must be inside a Router in tests.
    render(
        <MemoryRouter>
            <QueryClientProvider client={queryClient}>
                <GoalManagementScreen />
            </QueryClientProvider>
        </MemoryRouter>,
    );
}

describe('GoalManagementScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockListGoals.mockResolvedValue([
            {
                id: 1,
                name: 'Raise pitch',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 1,
                        goal_type: 'f0_target',
                        config: { target_f0_range: [180, 220] },
                        weight: 1,
                    },
                ],
            },
        ]);
    });

    it('updates an f0_target component via PATCH', async () => {
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Raise pitch');
        const minInput = screen.getByLabelText('Min (Hz)');
        await user.clear(minInput);
        await user.type(minInput, '170');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(mockUpdateGoalComponent).toHaveBeenCalledWith(1, 1, {
                goal_type: 'f0_target',
                config: { target_f0_range: [170, 220] },
                weight: 1,
            }),
        );
    });

    it('removes a component', async () => {
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Raise pitch');
        await user.click(screen.getByRole('button', { name: 'Remove' }));

        await waitFor(() => expect(mockRemoveGoalComponent).toHaveBeenCalledWith(1, 1));
    });

    it('re-baselines after confirmation', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Raise pitch');
        await user.click(screen.getByRole('button', { name: 'Re-baseline' }));

        await waitFor(() => expect(mockReBaseline).toHaveBeenCalledWith(1));
    });
});