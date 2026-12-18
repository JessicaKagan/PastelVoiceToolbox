// Report screen tests (M4 ticket §6).
//
// DESIGN NOTE
// -----------
// Assertions target the component's contract via stable hooks (data-testid +
// data-* attributes) rather than display copy, so copy changes don't break
// the tests.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { getDashboard } from '../api/dashboard';
import { deleteRecording, getContour, getReport, undeleteRecording } from '../api/sessions';
import { ReportScreen } from './ReportScreen';

vi.mock('../api/dashboard', () => ({ getDashboard: vi.fn() }));
vi.mock('../api/sessions', () => ({
    getReport: vi.fn(),
    getContour: vi.fn(),
    deleteRecording: vi.fn(),
    undeleteRecording: vi.fn(),
}));
// Recharts' ResponsiveContainer needs ResizeObserver (absent in jsdom); stub
// the chart components so the screen's logic is what gets tested.
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    LineChart: () => <div data-testid="line-chart" />,
    Line: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
    CartesianGrid: () => null,
}));

const mockGetDashboard = vi.mocked(getDashboard);
const mockGetReport = vi.mocked(getReport);
const mockGetContour = vi.mocked(getContour);
const mockDeleteRecording = vi.mocked(deleteRecording);
const mockUndeleteRecording = vi.mocked(undeleteRecording);

function renderReport() {
    const queryClient = new QueryClient();
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={['/sessions/1/report']}>
                <Routes>
                    <Route path="/sessions/:sessionId/report" element={<ReportScreen />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('ReportScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetDashboard.mockResolvedValue({ goals: [], sessions: [] });
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'analyzed',
            recordings: [
                {
                    id: 1,
                    stimulus_id: 1,
                    quality: { checks: { snr: 'pass', duration: 'pass' } },
                    features: { f0_mean_sustained: 200, f2_a: 700 },
                    extractor_version: 'v1',
                },
                {
                    id: 2,
                    stimulus_id: 1,
                    quality: { checks: { snr: 'pass', duration: 'pass' } },
                    features: { f0_mean_sustained: 220, f2_a: 740 },
                    extractor_version: 'v1',
                },
            ],
        });
        mockGetContour.mockResolvedValue({
            recording_id: 1,
            feature: 'f0',
            times: [0, 0.01],
            values: [200, 201],
        });
        mockDeleteRecording.mockResolvedValue(undefined);
        mockUndeleteRecording.mockResolvedValue(undefined);
    });

    it('renders per-trial quality, median features, and the pitch contour', async () => {
        renderReport();

        // Quality: one entry per trial; all checks pass, so each trial shows
        // the all-passed state (issue #84).
        const firstTrial = await screen.findByTestId('quality-trial-0');
        expect(JSON.parse(firstTrial.dataset.checks ?? '{}')).toEqual({
            snr: 'pass',
            duration: 'pass',
        });
        expect(firstTrial.dataset.qualityState).toBe('passed');
        expect(within(firstTrial).getByText('All quality checks passed')).toBeInTheDocument();
        expect(screen.getByTestId('quality-trial-1')).toBeInTheDocument();

        // Features: median of [200, 220] = 210; median of [700, 740] = 720.
        expect(screen.getByTestId('feature-f0_mean_sustained').dataset.value).toBe('210');
        expect(screen.getByTestId('feature-f2_a').dataset.value).toBe('720');

        // Pretty feature names render; raw slugs are absent (issue #86).
        expect(screen.getByText('Pitch (F0)')).toBeInTheDocument();
        expect(screen.getByText('Resonance (F2)')).toBeInTheDocument();
        expect(screen.queryByText('f0_mean_sustained')).not.toBeInTheDocument();
        expect(screen.queryByText('f2_a')).not.toBeInTheDocument();

        // Contour: the chart renders inside the contour card.
        const contourCard = screen.getByTestId('report-contour');
        expect(await within(contourCard).findByTestId('line-chart')).toBeInTheDocument();
    });

    it('shows only the failed checks with pretty names and severity icons', async () => {
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'analyzed',
            recordings: [
                {
                    id: 1,
                    stimulus_id: 1,
                    quality: {
                        checks: { snr: 'reject', duration: 'pass', device_change: 'flag' },
                    },
                    features: { f0_mean_sustained: 200 },
                    extractor_version: 'v1',
                },
            ],
        });

        renderReport();

        const trial = await screen.findByTestId('quality-trial-0');
        expect(trial.dataset.qualityState).toBe('failed');

        // Pretty labels are shown; the raw slugs are not.
        expect(within(trial).getByText('Signal-to-noise ratio')).toBeInTheDocument();
        expect(within(trial).getByText('Recording device')).toBeInTheDocument();
        expect(within(trial).queryByText('snr')).not.toBeInTheDocument();
        expect(within(trial).queryByText('device_change')).not.toBeInTheDocument();

        // The passing check is hidden.
        expect(within(trial).queryByText('Duration')).not.toBeInTheDocument();

        // Each failed check row carries its internal name + result for the UI contract.
        const snrRow = within(trial).getByText('Signal-to-noise ratio').closest('li');
        expect(snrRow?.dataset.checkName).toBe('snr');
        expect(snrRow?.dataset.checkResult).toBe('reject');
        const deviceRow = within(trial).getByText('Recording device').closest('li');
        expect(deviceRow?.dataset.checkName).toBe('device_change');
        expect(deviceRow?.dataset.checkResult).toBe('flag');
    });

    it('opens a failed check\u2019s toggletip to explain the check and how to fix it', async () => {
        const user = userEvent.setup();
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'analyzed',
            recordings: [
                {
                    id: 1,
                    stimulus_id: 1,
                    quality: { checks: { snr: 'reject' } },
                    features: { f0_mean_sustained: 200 },
                    extractor_version: 'v1',
                },
            ],
        });

        renderReport();

        const trial = await screen.findByTestId('quality-trial-0');
        const trigger = within(trial).getByRole('button', {
            name: /what does signal-to-noise ratio mean/i,
        });
        await user.click(trigger);

        // The toggletip content (what the check measures + how to fix it) is revealed.
        expect(await screen.findByText(/how much louder your voice is/i)).toBeInTheDocument();
        expect(screen.getByText(/record in a quiet room/i)).toBeInTheDocument();
    });

    it('opens a feature toggletip to explain what the measurement means', async () => {
        const user = userEvent.setup();
        renderReport();

        const trigger = await screen.findByRole('button', {
            name: /what does pitch \(f0\) mean/i,
        });
        expect(trigger).not.toHaveAttribute('aria-expanded', 'true');
        await user.click(trigger);
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        // The toggletip content is revealed in a popover dialog (stable
        // structural hook — the copy is a placeholder awaiting the owner).
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('shows an error state when no features were extracted from any recording', async () => {
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'analyzed',
            recordings: [
                {
                    id: 1,
                    stimulus_id: 1,
                    quality: { checks: { snr: 'pass' } },
                    features: null,
                    extractor_version: 'v1',
                },
                {
                    id: 2,
                    stimulus_id: 1,
                    quality: { checks: { snr: 'pass' } },
                    features: null,
                    extractor_version: 'v1',
                },
            ],
        });

        renderReport();

        expect(await screen.findByTestId('measurements-empty')).toBeInTheDocument();
        // The table (and its feature rows) is replaced by the error state.
        expect(screen.queryByTestId('feature-f0_mean_sustained')).not.toBeInTheDocument();
    });

    it('shows an empty state when the session has no trials', async () => {
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'analyzed',
            recordings: [],
        });

        renderReport();

        expect(await screen.findByTestId('quality-empty')).toBeInTheDocument();
    });

    it('computes baseline deltas from the baseline session report', async () => {
        mockGetDashboard.mockResolvedValue({
            goals: [
                {
                    id: 1,
                    name: 'Raise pitch',
                    status: 'active',
                    baseline_session_id: 2,
                    last_progress: null,
                    components: [],
                },
            ],
            sessions: [],
        });
        mockGetReport.mockImplementation((sessionId) =>
            Promise.resolve({
                session_id: sessionId,
                user_session_number: sessionId,
                status: 'analyzed',
                recordings: [
                    {
                        id: sessionId,
                        stimulus_id: 1,
                        quality: { checks: {} },
                        // Baseline (2) f0 = 190; current (1) f0 = 200.
                        features: {
                            f0_mean_sustained: sessionId === 2 ? 190 : 200,
                            f2_a: 700,
                        },
                        extractor_version: 'v1',
                    },
                ],
            }),
        );

        renderReport();

        // The baseline report loads asynchronously; wait for the deltas.
        await waitFor(() =>
            expect(screen.getByTestId('feature-f0_mean_sustained').dataset.delta).toBe('+10'),
        );
        expect(screen.getByTestId('feature-f2_a').dataset.delta).toBe('+0');
    });

    it('explains that the contour is unavailable when the audio was not retained', async () => {
        mockGetContour.mockRejectedValue(new ApiError(404, 'Contour unavailable'));

        renderReport();

        const contourCard = await screen.findByTestId('report-contour');
        expect(
            await within(contourCard).findByText(/raw audio was not retained/i),
        ).toBeInTheDocument();
        expect(within(contourCard).queryByTestId('line-chart')).not.toBeInTheDocument();
    });

    it('shows a failure state and suppresses empty cards when analysis failed', async () => {
        // Issue #39: a failed session has no measurements — show a clear
        // failure card instead of empty Quality/Measurements/Contour cards.
        mockGetReport.mockResolvedValue({
            session_id: 1,
            user_session_number: 1,
            status: 'failed',
            recordings: [],
        });

        renderReport();

        expect(await screen.findByTestId('report-failed')).toBeInTheDocument();
        expect(screen.getByText(/analysis didn't complete/i)).toBeInTheDocument();
        // The empty measurement cards are suppressed.
        expect(screen.queryByTestId('report-quality')).not.toBeInTheDocument();
        expect(screen.queryByTestId('report-measurements')).not.toBeInTheDocument();
        expect(screen.queryByTestId('report-contour')).not.toBeInTheDocument();
    });

    it('soft-deletes a trial and offers undo', async () => {
        const user = userEvent.setup();
        renderReport();

        const firstTrial = await screen.findByTestId('quality-trial-0');
        await user.click(within(firstTrial).getByRole('button', { name: /delete/i }));

        await waitFor(() => expect(mockDeleteRecording).toHaveBeenCalledWith(1));
        await waitFor(() =>
            expect(within(firstTrial).getByRole('button', { name: /undo/i })).toBeInTheDocument(),
        );
        expect(firstTrial.dataset.deleted).toBe('true');
    });

    it('restores a deleted trial on undo', async () => {
        const user = userEvent.setup();
        renderReport();

        const firstTrial = await screen.findByTestId('quality-trial-0');
        await user.click(within(firstTrial).getByRole('button', { name: /delete/i }));
        await waitFor(() =>
            expect(within(firstTrial).getByRole('button', { name: /undo/i })).toBeInTheDocument(),
        );

        await user.click(within(firstTrial).getByRole('button', { name: /undo/i }));

        await waitFor(() => expect(mockUndeleteRecording).toHaveBeenCalledWith(1));
        await waitFor(() =>
            expect(within(firstTrial).getByRole('button', { name: /delete/i })).toBeInTheDocument(),
        );
        expect(firstTrial.dataset.deleted).toBe('false');
    });

    it('excludes a deleted trial from the session medians', async () => {
        const user = userEvent.setup();
        renderReport();

        // Median f0 of [200, 220] = 210 before deletion.
        await waitFor(() =>
            expect(screen.getByTestId('feature-f0_mean_sustained').dataset.value).toBe('210'),
        );

        const firstTrial = await screen.findByTestId('quality-trial-0');
        await user.click(within(firstTrial).getByRole('button', { name: /delete/i }));

        // After deleting the 200 Hz trial, the median is the remaining 220.
        await waitFor(() =>
            expect(screen.getByTestId('feature-f0_mean_sustained').dataset.value).toBe('220'),
        );
    });
});