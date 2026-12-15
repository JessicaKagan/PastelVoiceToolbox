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
                        required_features: ['f0_mean_sustained'],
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
                // A goal with no direction defaults to "raise" on save.
                config: { target_f0_range: [170, 220], direction: 'raise' },
                weight: 1,
            }),
        );
    });

    it('preserves an existing lower direction on save', async () => {
        mockListGoals.mockResolvedValue([
            {
                id: 2,
                name: 'Lower pitch',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 2,
                        goal_type: 'f0_target',
                        config: { target_f0_range: [100, 140], direction: 'lower' },
                        weight: 1,
                        required_features: ['f0_mean_sustained'],
                    },
                ],
            },
        ]);
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Lower pitch');
        const minInput = screen.getByLabelText('Min (Hz)');
        await user.clear(minInput);
        await user.type(minInput, '110');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(mockUpdateGoalComponent).toHaveBeenCalledWith(2, 2, {
                goal_type: 'f0_target',
                config: { target_f0_range: [110, 140], direction: 'lower' },
                weight: 1,
            }),
        );
    });

    it('preserves a darker resonance direction on save', async () => {
        mockListGoals.mockResolvedValue([
            {
                id: 3,
                name: 'Lower resonance',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 3,
                        goal_type: 'resonance_trend',
                        config: { direction: 'darker' },
                        weight: 1,
                        required_features: ['f1_a', 'f2_a', 'f3_a'],
                    },
                ],
            },
        ]);
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Lower resonance');
        // The editor surfaces the existing darker direction (issue #59).
        expect(screen.getByLabelText('Direction')).toHaveValue('darker');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(mockUpdateGoalComponent).toHaveBeenCalledWith(3, 3, {
                goal_type: 'resonance_trend',
                config: { direction: 'darker' },
                weight: 1,
            }),
        );
    });

    it('updates a zone_target component via PATCH, preserving the feature', async () => {
        mockListGoals.mockResolvedValue([
            {
                id: 4,
                name: 'Androgynous voice',
                composition: { strategy: 'all_required' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 4,
                        goal_type: 'zone_target',
                        config: { feature_id: 'f2_a', target_zone: [1100, 1500] },
                        weight: 1,
                        required_features: ['f2_a'],
                    },
                ],
            },
        ]);
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Androgynous voice');
        // A single-component fixture avoids getByLabelText ambiguity — a real
        // androgyny goal renders three zone_target editors (spec note).
        const minInput = screen.getByLabelText('Zone min');
        await user.clear(minInput);
        await user.type(minInput, '1200');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(mockUpdateGoalComponent).toHaveBeenCalledWith(4, 4, {
                goal_type: 'zone_target',
                // feature_id is preserved; only the range and weight change.
                config: { feature_id: 'f2_a', target_zone: [1200, 1500] },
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

    // Toggletip coverage (issue #82). These assert on the stable trigger
    // accessible names and the aria-expanded state, NOT on the tooltip copy —
    // the owner authors the final prose, so the tests must survive copy edits.
    it('renders toggletip triggers for the f0 editor and re-baseline', async () => {
        renderGoals();

        await screen.findByText('Raise pitch');
        expect(screen.getByRole('button', { name: 'What does Weight mean?' })).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'What does the minimum pitch (Hz) mean?' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'What does the maximum pitch (Hz) mean?' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'What does Re-baseline mean?' }),
        ).toBeInTheDocument();
    });

    it('opens a toggletip on click (copy-independent)', async () => {
        const user = userEvent.setup();
        renderGoals();

        await screen.findByText('Raise pitch');
        const trigger = screen.getByRole('button', { name: 'What does Weight mean?' });
        expect(trigger).not.toHaveAttribute('aria-expanded', 'true');
        await user.click(trigger);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('renders toggletip triggers for the resonance and zone editors', async () => {
        mockListGoals.mockResolvedValue([
            {
                id: 5,
                name: 'Mixed goal',
                composition: { strategy: 'weighted_sum' },
                status: 'active',
                baseline_session_id: null,
                components: [
                    {
                        id: 5,
                        goal_type: 'resonance_trend',
                        config: { direction: 'brighter' },
                        weight: 1,
                        required_features: ['f1_a', 'f2_a', 'f3_a'],
                    },
                    {
                        id: 6,
                        goal_type: 'zone_target',
                        config: { feature_id: 'f2_a', target_zone: [1100, 1500] },
                        weight: 1,
                        required_features: ['f2_a'],
                    },
                ],
            },
        ]);
        renderGoals();

        await screen.findByText('Mixed goal');
        expect(
            screen.getByRole('button', { name: 'What does resonance direction mean?' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'What does Zone min mean?' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'What does Zone max mean?' })).toBeInTheDocument();
    });
});