// Goal wizard tests (M3 ticket §10): direction → expected components;
// "both" → two components, one goal.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createGoal } from '../api/goals';
import { GoalWizard } from './GoalWizard';

vi.mock('../api/goals', () => ({
    createGoal: vi.fn(),
}));

const mockCreateGoal = vi.mocked(createGoal);

function renderWizard(onCreated = vi.fn()) {
    const queryClient = new QueryClient();
    render(
        <QueryClientProvider client={queryClient}>
            <GoalWizard onCreated={onCreated} />
        </QueryClientProvider>,
    );
    return { onCreated };
}

describe('GoalWizard', () => {
    beforeEach(() => {
        mockCreateGoal.mockReset();
    });

    it('creates an f0_target goal for "raise pitch"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /raise pitch/i }));
        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Raise pitch',
            composition: { strategy: 'weighted_sum' },
            components: [
                {
                    goal_type: 'f0_target',
                    config: { target_f0_range: [180, 220], direction: 'raise' },
                    weight: 1,
                },
            ],
        });
    });

    it('creates a resonance_trend goal for "brighten resonance"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /brighten resonance/i }));
        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Brighten resonance',
            composition: { strategy: 'weighted_sum' },
            components: [
                { goal_type: 'resonance_trend', config: { direction: 'brighter' }, weight: 1 },
            ],
        });
    });

    it('creates one goal with two components for "raise both"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        // Accessible name is "Raise bothWork on raising pitch and brightening
        // resonance together" (label + description concatenated), so match the
        // prefix, not the exact string.
        await user.click(screen.getByRole('button', { name: /^raise both/i }));
        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledTimes(1);
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Raise pitch + brighten resonance',
            composition: { strategy: 'weighted_sum' },
            components: [
                {
                    goal_type: 'f0_target',
                    config: { target_f0_range: [180, 220], direction: 'raise' },
                    weight: 1,
                },
                { goal_type: 'resonance_trend', config: { direction: 'brighter' }, weight: 1 },
            ],
        });
    });

    it('creates a lower-pitch f0_target goal with direction "lower"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /lower pitch/i }));

        // The form resets to the lower default range for a lower-pitch goal.
        expect(screen.getByLabelText('Min (Hz)')).toHaveValue(100);
        expect(screen.getByLabelText('Max (Hz)')).toHaveValue(140);

        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Lower pitch',
            composition: { strategy: 'weighted_sum' },
            components: [
                {
                    goal_type: 'f0_target',
                    config: { target_f0_range: [100, 140], direction: 'lower' },
                    weight: 1,
                },
            ],
        });
    });

    it('creates a resonance_trend goal with direction "darker" for "lower resonance"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /^lower resonance/i }));

        // Resonance-only: no F0 form is shown.
        expect(screen.queryByLabelText('Min (Hz)')).toBeNull();

        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Lower resonance',
            composition: { strategy: 'weighted_sum' },
            components: [
                { goal_type: 'resonance_trend', config: { direction: 'darker' }, weight: 1 },
            ],
        });
    });

    it('creates one goal with two components for "lower both"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /^lower both/i }));

        // The form resets to the lower default range for a lower-both goal.
        expect(screen.getByLabelText('Min (Hz)')).toHaveValue(100);
        expect(screen.getByLabelText('Max (Hz)')).toHaveValue(140);

        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledTimes(1);
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Lower pitch + darker resonance',
            composition: { strategy: 'weighted_sum' },
            components: [
                {
                    goal_type: 'f0_target',
                    config: { target_f0_range: [100, 140], direction: 'lower' },
                    weight: 1,
                },
                { goal_type: 'resonance_trend', config: { direction: 'darker' }, weight: 1 },
            ],
        });
    });

    it('creates an all_required zone goal with three components for "androgynous voice"', async () => {
        const user = userEvent.setup();
        const { onCreated } = renderWizard();

        await user.click(screen.getByRole('button', { name: /^androgynous voice/i }));

        // The F0 zone form resets to the middle default for androgyny.
        expect(screen.getByLabelText('Min (Hz)')).toHaveValue(150);
        expect(screen.getByLabelText('Max (Hz)')).toHaveValue(190);

        await user.click(screen.getByRole('button', { name: /create goal/i }));

        await waitFor(() => expect(onCreated).toHaveBeenCalled());
        expect(mockCreateGoal).toHaveBeenCalledTimes(1);
        expect(mockCreateGoal).toHaveBeenCalledWith({
            name: 'Androgynous voice',
            composition: { strategy: 'all_required' },
            components: [
                {
                    goal_type: 'zone_target',
                    config: { feature_id: 'f0_mean_sustained', target_zone: [150, 190] },
                    weight: 1,
                },
                {
                    goal_type: 'zone_target',
                    config: { feature_id: 'f2_a', target_zone: [1100, 1500] },
                    weight: 1,
                },
                {
                    goal_type: 'zone_target',
                    config: { feature_id: 'f0_sd_speech', target_zone: [20, 40] },
                    weight: 1,
                },
            ],
        });
    });

    it('does not create a goal before a direction is chosen', async () => {
        const user = userEvent.setup();
        renderWizard();

        expect(screen.queryByRole('button', { name: /create goal/i })).toBeNull();
        await user.click(screen.getByRole('button', { name: /raise pitch/i }));
        expect(screen.getByRole('button', { name: /create goal/i })).toBeInTheDocument();
    });
});
