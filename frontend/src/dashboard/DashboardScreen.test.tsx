// Dashboard screen tests (M4 ticket §6).
//
// DESIGN NOTE
// -----------
// These tests assert on the component's *contract* (data → structure) via
// stable hooks — data-testid + data-* attributes and the chart data captured
// by the Recharts mock — rather than on display copy. Copy changes and new
// sections don't break them; only a change to the data contract does.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDashboard, getTrends } from '../api/dashboard';
import { reBaseline } from '../api/goals';
import { cancelSession } from '../api/sessions';
import { formatDate } from '../lib/format';
import { normalize } from '../lib/stats';
import { DashboardScreen } from './DashboardScreen';

vi.mock('../api/dashboard', () => ({ getDashboard: vi.fn(), getTrends: vi.fn() }));
vi.mock('../api/goals', () => ({ reBaseline: vi.fn() }));
vi.mock('../api/sessions', () => ({ cancelSession: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
// Recharts' ResponsiveContainer needs ResizeObserver (absent in jsdom). The
// LineChart stub captures the `data` prop so tests can assert the transformed
// chart data without rendering the chart.
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    // Rendering `children` keeps the axis stubs (YAxis below) in the DOM so
    // tests can capture their props; the data contract stays on the div itself.
    LineChart: ({ data, children }: { data?: unknown; children?: ReactNode }) => (
        <div data-testid="line-chart" data-chart-data={JSON.stringify(data)}>{children}</div>
    ),
    Line: () => null,
    XAxis: () => null,
    // Capture the YAxis props (keyed by yAxisId) so tests can assert the
    // axis configuration — e.g. the issue #88 integer F0 domain — without
    // rendering the chart.
    YAxis: (props: Record<string, unknown>) => (
        <div
            data-testid={`y-axis-${String(props.yAxisId ?? 'default')}`}
            data-yaxis-props={JSON.stringify(props)}
        />
    ),
    Tooltip: () => null,
    CartesianGrid: () => null,
    Legend: () => null,
}));

const mockGetDashboard = vi.mocked(getDashboard);
const mockGetTrends = vi.mocked(getTrends);
const mockReBaseline = vi.mocked(reBaseline);
const mockCancelSession = vi.mocked(cancelSession);

const SESSION_DATE = '2026-10-09T12:00:00';

function renderDashboard() {
    const queryClient = new QueryClient();
    render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={['/dashboard']}>
                <Routes>
                    <Route path="/dashboard" element={<DashboardScreen />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

function chartData(testId: string): unknown {
    const chart = within(screen.getByTestId(testId)).getByTestId('line-chart');
    return JSON.parse(chart.dataset.chartData ?? 'null');
}

function yAxisProps(testId: string, yAxisId: string): Record<string, unknown> {
    const chart = within(screen.getByTestId(testId));
    const axis = chart.getByTestId(`y-axis-${yAxisId}`);
    return JSON.parse(axis.dataset.yaxisProps ?? 'null') as Record<string, unknown>;
}

describe('DashboardScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetDashboard.mockResolvedValue({
            goals: [
                {
                    id: 1,
                    name: 'Raise pitch',
                    status: 'active',
                    baseline_session_id: null,
                    last_progress: { components: {}, overall: 0.5 },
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
            ],
            sessions: [
                {
                    id: 1,
                    user_session_number: 1,
                    status: 'analyzed',
                    self_rating: { comfort: 5 },
                    created_at: SESSION_DATE,
                },
            ],
        });
        mockGetTrends.mockResolvedValue({
            sessions: [
                {
                    id: 1,
                    user_session_number: 1,
                    created_at: SESSION_DATE,
                    features: { f0_mean_sustained: 200, f1_a: 700, f2_a: 1200, f3_a: 2800 },
                },
            ],
        });
    });

    it('positions the F0 gauge marker and target band from the goal config', async () => {
        renderDashboard();

        const gauge = await screen.findByTestId('f0-gauge');
        // Gauge scale is 80–300 Hz; target [180, 220]; current F0 200.
        expect(Number(gauge.dataset.markerLeft)).toBeCloseTo(normalize(200, 80, 300) * 100, 4);
        expect(Number(gauge.dataset.bandLeft)).toBeCloseTo(normalize(180, 80, 300) * 100, 4);
        expect(Number(gauge.dataset.bandWidth)).toBeCloseTo(
            (normalize(220, 80, 300) - normalize(180, 80, 300)) * 100,
            4,
        );
    });

    it('exposes each goal with its overall progress', async () => {
        renderDashboard();

        const goalCard = await screen.findByTestId('goal-1');
        expect(goalCard.dataset.progress).toBe('0.5');
    });

    it('feeds the resonance chart the per-session F1/F2/F3 series', async () => {
        renderDashboard();

        await screen.findByTestId('resonance-chart');
        expect(chartData('resonance-chart')).toEqual([
            { date: formatDate(SESSION_DATE), f1: 700, f2: 1200, f3: 2800 },
        ]);
    });

    it('feeds the dual-track chart the objective F0 and subjective comfort', async () => {
        renderDashboard();

        await screen.findByTestId('dual-track-chart');
        expect(chartData('dual-track-chart')).toEqual([
            { date: formatDate(SESSION_DATE), f0: 200, comfort: 5 },
        ]);
    });

    it('forces an integer F0 y-axis domain with a minimum 1 Hz gap (issue #88)', async () => {
        // A sub-1 Hz F0 span makes Recharts' auto domain emit fractional ticks
        // (e.g. 0.2 Hz) whose labels wrap and get clipped. The fix pins the
        // domain to whole Hz with a minimum 1 Hz gap and disallows decimals.
        mockGetTrends.mockResolvedValue({
            sessions: [
                {
                    id: 1,
                    user_session_number: 1,
                    created_at: SESSION_DATE,
                    features: { f0_mean_sustained: 200.1, f1_a: 700, f2_a: 1200, f3_a: 2800 },
                },
                {
                    id: 2,
                    user_session_number: 2,
                    created_at: SESSION_DATE,
                    features: { f0_mean_sustained: 200.4, f1_a: 700, f2_a: 1200, f3_a: 2800 },
                },
            ],
        });
        renderDashboard();

        await screen.findByTestId('dual-track-chart');
        const f0Axis = yAxisProps('dual-track-chart', 'f0');
        expect(f0Axis.domain).toEqual([200, 201]);
        expect(f0Axis.allowDecimals).toBe(false);
    });

    it('expands the F0 y-axis domain to a 1 Hz gap when all values are identical (issue #88)', async () => {
        mockGetTrends.mockResolvedValue({
            sessions: [
                {
                    id: 1,
                    user_session_number: 1,
                    created_at: SESSION_DATE,
                    features: { f0_mean_sustained: 200, f1_a: 700, f2_a: 1200, f3_a: 2800 },
                },
                {
                    id: 2,
                    user_session_number: 2,
                    created_at: SESSION_DATE,
                    features: { f0_mean_sustained: 200, f1_a: 700, f2_a: 1200, f3_a: 2800 },
                },
            ],
        });
        renderDashboard();

        await screen.findByTestId('dual-track-chart');
        const f0Axis = yAxisProps('dual-track-chart', 'f0');
        expect(f0Axis.domain).toEqual([200, 201]);
        expect(f0Axis.allowDecimals).toBe(false);
    });

    it('triggers re-baseline on confirmation', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        const user = userEvent.setup();
        renderDashboard();

        await screen.findByTestId('goal-1');
        await user.click(screen.getByRole('button', { name: 'Re-baseline' }));

        await waitFor(() => expect(mockReBaseline).toHaveBeenCalledWith(1));
    });

    it('links recent sessions by global id while displaying the per-user number', async () => {
        // Distinct values prove the link uses `id` (the route param the
        // backend keys reports on) and only the label uses the per-user number.
        mockGetDashboard.mockResolvedValue({
            goals: [],
            sessions: [
                {
                    id: 42,
                    user_session_number: 3,
                    status: 'analyzed',
                    self_rating: null,
                    created_at: SESSION_DATE,
                },
            ],
        });
        renderDashboard();

        const link = await screen.findByRole('link', { name: /Session #3/ });
        expect(link).toHaveAttribute('href', '/sessions/42/report');
    });

    it('turns the start button into Continue last session when a pending session exists', async () => {
        // Issue #79: a pending session drives the "Continue last session" entry
        // point, linking to the resume route rather than a fresh session.
        mockGetDashboard.mockResolvedValue({
            goals: [],
            sessions: [
                {
                    id: 7,
                    user_session_number: 1,
                    status: 'pending',
                    self_rating: null,
                    created_at: SESSION_DATE,
                },
            ],
        });
        renderDashboard();

        const button = await screen.findByRole('link', { name: /continue last session/i });
        expect(button).toHaveAttribute('href', '/session?resume=7');
    });

    it('renders Continue/Cancel (no report link) for a pending session row', async () => {
        // Issue #79: a pending session is not reportable — it gets Continue +
        // Cancel actions, while analyzed sessions keep their report link.
        mockGetDashboard.mockResolvedValue({
            goals: [],
            sessions: [
                {
                    id: 7,
                    user_session_number: 1,
                    status: 'pending',
                    self_rating: null,
                    created_at: SESSION_DATE,
                },
                {
                    id: 42,
                    user_session_number: 3,
                    status: 'analyzed',
                    self_rating: null,
                    created_at: SESSION_DATE,
                },
            ],
        });
        renderDashboard();

        const continueLink = await screen.findByRole('link', { name: 'Continue' });
        expect(continueLink).toHaveAttribute('href', '/session?resume=7');
        expect(screen.getByRole('button', { name: /^cancel$/i })).toBeInTheDocument();

        // The pending session must not link to its report…
        expect(screen.queryByRole('link', { name: /Session #1/ })).not.toBeInTheDocument();
        // …while the analyzed session still does.
        expect(screen.getByRole('link', { name: /Session #3/ })).toHaveAttribute(
            'href',
            '/sessions/42/report',
        );
    });

    it('cancels a pending session via the cancelSession API', async () => {
        mockCancelSession.mockResolvedValue(undefined);
        mockGetDashboard.mockResolvedValue({
            goals: [],
            sessions: [
                {
                    id: 7,
                    user_session_number: 1,
                    status: 'pending',
                    self_rating: null,
                    created_at: SESSION_DATE,
                },
            ],
        });
        const user = userEvent.setup();
        renderDashboard();

        await screen.findByRole('button', { name: /^cancel$/i });
        await user.click(screen.getByRole('button', { name: /^cancel$/i }));

        await waitFor(() => expect(mockCancelSession).toHaveBeenCalledWith(7));
    });
});