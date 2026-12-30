// Dashboard screen (M4 ticket §5.3).
//
// DESIGN NOTES
// ------------
// - Two queries: `getDashboard` (goals with components + recent sessions) and
//   `getTrends` (per-session feature time series). They're separate so a new
//   session only invalidates the trends query.
// - The F0 gauge reads the target range from the goal's f0_target component
//   config and the current F0 from the latest trend point.
// - The dual-track overlay joins the objective F0 series (trends) with the
//   subjective comfort rating (dashboard sessions) by session id.
// - Re-baseline uses window.confirm for M4 (a shadcn dialog is a later polish).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';

import { getDashboard, getTrends } from '../api/dashboard';
import type { DashboardGoal } from '../api/dashboard';
import { reBaseline } from '../api/goals';
import { cancelSession } from '../api/sessions';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { formatDate, formatValue } from '../lib/format';
import { normalize } from '../lib/stats';

// Fixed Hz scale for the gauge; the target band and marker are positioned
// within it.
const GAUGE_MIN_HZ = 80;
const GAUGE_MAX_HZ = 300;

// Issue #88: Recharts' auto y-axis domain can pick sub-Hz tick steps when the
// F0 span is small (e.g. ~1 Hz), producing fractional labels like "271.4 Hz"
// that wrap and get clipped. Force an integer domain with a minimum 1 Hz gap
// so tick labels stay short and never wrap.
function integerHzDomain(values: number[]): [number, number] {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const low = Math.floor(min);
    let high = Math.ceil(max);
    if (high - low < 1) high = low + 1; // guarantee at least a 1 Hz gap
    return [low, high];
}

function F0Gauge({ goal, currentF0 }: { goal: DashboardGoal; currentF0: number | null }) {
    const f0Component = goal.components.find((component) => component.goal_type === 'f0_target');
    const range = f0Component?.config.target_f0_range as [number, number] | undefined;
    if (!range) return null;

    const [low, high] = range;
    const bandLeft = normalize(low, GAUGE_MIN_HZ, GAUGE_MAX_HZ) * 100;
    const bandWidth = normalize(high, GAUGE_MIN_HZ, GAUGE_MAX_HZ) * 100 - bandLeft;
    const markerLeft =
        currentF0 !== null ? normalize(currentF0, GAUGE_MIN_HZ, GAUGE_MAX_HZ) * 100 : null;

    return (
        // The data-* attributes expose the computed gauge geometry so tests
        // can assert the math without depending on the display copy.
        <div
            className="flex flex-col gap-2"
            data-testid="f0-gauge"
            data-marker-left={markerLeft ?? ''}
            data-band-left={bandLeft}
            data-band-width={bandWidth}
        >
            <div className="relative h-6 w-full rounded-full bg-muted">
                <div
                    className="absolute inset-y-0 rounded-full bg-primary/20"
                    style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
                />
                {markerLeft !== null && (
                    <div
                        className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-primary"
                        style={{ left: `${markerLeft}%` }}
                    />
                )}
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
                <span>{GAUGE_MIN_HZ} Hz</span>
                <span>
                    Target {low}–{high} Hz
                    {currentF0 !== null ? ` · now ${formatValue(currentF0)} Hz` : ''}
                </span>
                <span>{GAUGE_MAX_HZ} Hz</span>
            </div>
        </div>
    );
}

export function DashboardScreen() {
    const { logout } = useAuth();
    const queryClient = useQueryClient();
    const dashboardQuery = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard });
    const trendsQuery = useQuery({ queryKey: ['trends'], queryFn: getTrends });

    const reBaselineMutation = useMutation({
        mutationFn: (goalId: number) => reBaseline(goalId),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    });

    // Issue #79: canceling an abandoned pending session hard-deletes it, so it
    // vanishes from "Recent sessions"; invalidate the dashboard to reflect that.
    const cancelSessionMutation = useMutation({
        mutationFn: (sessionId: number) => cancelSession(sessionId),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    });

    if (dashboardQuery.isLoading || trendsQuery.isLoading) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                Loading…
            </div>
        );
    }
    if (dashboardQuery.isError || trendsQuery.isError || !dashboardQuery.data || !trendsQuery.data) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load your dashboard.
            </div>
        );
    }

    const dashboard = dashboardQuery.data;
    const trends = trendsQuery.data.sessions;
    // Issue #79: the most recent pending session drives the "Continue last
    // session" entry point and gets Continue/Cancel actions in Recent sessions.
    const latestPending = dashboard.sessions.find((session) => session.status === 'pending');
    const latestF0 = trends.at(-1)?.features.f0_mean_sustained ?? null;
    const f0Goal = dashboard.goals.find((goal) =>
        goal.components.some((component) => component.goal_type === 'f0_target'),
    );

    const resonanceData = trends.map((point) => ({
        date: formatDate(point.created_at),
        f1: point.features.f1_a,
        f2: point.features.f2_a,
        f3: point.features.f3_a,
    }));

    const dualTrackData = trends.map((point) => {
        const session = dashboard.sessions.find((candidate) => candidate.id === point.id);
        return {
            date: formatDate(point.created_at),
            f0: point.features.f0_mean_sustained,
            comfort: session?.self_rating?.comfort ?? null,
        };
    });

    // Issue #88: the F0 y-axis must use an integer domain with a minimum 1 Hz
    // gap. With `['auto', 'auto']`, Recharts picks fractional tick steps (e.g.
    // 0.2 Hz) when the F0 span is small, and the resulting labels wrap and get
    // clipped. `allowDecimals={false}` + a fixed integer domain keeps ticks at
    // whole Hz. Sessions whose measurements failed contribute `undefined` and
    // are excluded from the domain computation.
    const f0Values = dualTrackData
        .map((point) => point.f0)
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const f0Domain = f0Values.length > 0 ? integerHzDomain(f0Values) : undefined;

    const handleReBaseline = (goalId: number) => {
        const confirmed = window.confirm(
            'Re-baseline to your most recent analyzed session? This changes the reference point for progress.',
        );
        if (confirmed) reBaselineMutation.mutate(goalId);
    };

    return (
        <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-6 p-4">
            {/* Header: page title + nav (manage goals, settings, session entry, logout). */}
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Dashboard</h1>
                <div className="flex gap-2">
                    <Button asChild variant="outline">
                        <Link to="/goals">Manage goals</Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link to="/settings">Settings</Link>
                    </Button>
                    <Button asChild>
                        <Link to={latestPending ? `/session?resume=${latestPending.id}` : '/session'}>
                            {latestPending ? 'Continue last session' : 'Start a session'}
                        </Link>
                    </Button>
                    <Button variant="outline" onClick={logout}>
                        Log out
                    </Button>
                </div>
            </div>

            {/* Empty state: no sessions yet — prompt the user to complete one. */}
            {trends.length === 0 && (
                <Card>
                    <CardContent className="py-6 text-center text-muted-foreground">
                        Complete a session to see your progress here.
                    </CardContent>
                </Card>
            )}

            {/* Goals list: one row per goal with name, overall progress, and a
                Re-baseline action (derived from dashboard.goals). */}
            {dashboard.goals.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Goals</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ul className="flex flex-col gap-4">
                            {dashboard.goals.map((goal) => (
                                <li
                                    key={goal.id}
                                    data-testid={`goal-${goal.id}`}
                                    data-progress={goal.last_progress?.overall ?? ''}
                                    className="flex items-center justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0"
                                >
                                    <div>
                                        <p className="font-medium">{goal.name}</p>
                                        <p className="text-sm text-muted-foreground">
                                            {goal.last_progress
                                                ? `${Math.round(goal.last_progress.overall * 100)}% progress`
                                                : 'No progress yet'}
                                        </p>
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleReBaseline(goal.id)}
                                        disabled={reBaselineMutation.isPending}
                                    >
                                        Re-baseline
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            )}

            {/* Pitch vs. target: the F0 gauge renders the goal's target band and
                the latest measured F0 (from the trends query). */}
            {f0Goal && (
                <Card>
                    <CardHeader>
                        <CardTitle>Pitch vs. target</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <F0Gauge goal={f0Goal} currentF0={latestF0} />
                    </CardContent>
                </Card>
            )}

            {/* Resonance trends: per-session F1/F2/F3 from the trends query. */}
            {resonanceData.length > 0 && (
                <Card data-testid="resonance-chart">
                    <CardHeader>
                        <CardTitle>Resonance trends</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ResponsiveContainer width="100%" height={240}>
                            <LineChart data={resonanceData}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="date" />
                                <YAxis domain={['auto', 'auto']} unit=" Hz" />
                                <Tooltip />
                                <Legend />
                                <Line type="monotone" dataKey="f1" stroke="#8884d8" dot={false} />
                                <Line type="monotone" dataKey="f2" stroke="#82ca9d" dot={false} />
                                <Line type="monotone" dataKey="f3" stroke="#ffc658" dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            )}

            {/* Objective vs. subjective: joins the trends F0 series with the
                dashboard sessions' comfort ratings by session id. */}
            {dualTrackData.length > 0 && (
                <Card data-testid="dual-track-chart">
                    <CardHeader>
                        <CardTitle>Objective vs. subjective</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ResponsiveContainer width="100%" height={240}>
                            <LineChart data={dualTrackData}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="date" />
                                <YAxis
                                    yAxisId="f0"
                                    domain={f0Domain ?? ['auto', 'auto']}
                                    allowDecimals={false}
                                    unit=" Hz"
                                />
                                <YAxis
                                    yAxisId="comfort"
                                    orientation="right"
                                    domain={[1, 7]}
                                    allowDecimals={false}
                                />
                                <Tooltip />
                                <Legend />
                                <Line
                                    yAxisId="f0"
                                    type="monotone"
                                    dataKey="f0"
                                    stroke="var(--primary)"
                                    dot={false}
                                />
                                <Line
                                    yAxisId="comfort"
                                    type="monotone"
                                    dataKey="comfort"
                                    stroke="#82ca9d"
                                    dot={false}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            )}

            {/* Recent sessions: up to the 5 most recent; a pending session offers
                Continue/Cancel (issue #79) instead of a report link. */}
            {dashboard.sessions.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Recent sessions</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ul className="flex flex-col gap-2">
                            {dashboard.sessions.slice(0, 5).map((session) => (
                                <li
                                    key={session.id}
                                    className="flex items-center justify-between gap-2 text-sm"
                                >
                                    {session.status === 'pending' ? (
                                        // Issue #79: a pending session is not reportable.
                                        // Offer Continue (resume-as-restart) or Cancel
                                        // (hard-delete) instead of a report link.
                                        <>
                                            <span>
                                                Session #{session.user_session_number} ·{' '}
                                                {formatDate(session.created_at)} · {session.status}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <Button asChild variant="outline" size="sm">
                                                    <Link to={`/session?resume=${session.id}`}>
                                                        Continue
                                                    </Link>
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() =>
                                                        cancelSessionMutation.mutate(session.id)
                                                    }
                                                    disabled={cancelSessionMutation.isPending}
                                                >
                                                    Cancel
                                                </Button>
                                            </div>
                                        </>
                                    ) : (
                                        // The route param is the global session id (the
                                        // backend looks reports up by id); only the
                                        // displayed label uses the per-user number.
                                        <Link
                                            to={`/sessions/${session.id}/report`}
                                            className="text-sm text-primary underline-offset-4 hover:underline"
                                        >
                                            Session #{session.user_session_number} ·{' '}
                                            {formatDate(session.created_at)} · {session.status}
                                        </Link>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}