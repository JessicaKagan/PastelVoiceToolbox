// Session report screen (M4 ticket §5.2).
//
// DESIGN NOTES
// ------------
// - The report shows aggregated feature values (median across the session's
//   trials, matching the backend's trends aggregation), the quality report,
//   the pitch contour, and a comparison to the goal's baseline session.
// - The baseline comparison is computed client-side (M4 decision): fetch the
//   baseline session's report and diff per-feature medians. No backend change.
// - The contour is fetched on demand for the first recording (all trials are
//   the same /a/ stimulus, so the first is representative). A 404 means the
//   raw audio wasn't retained (M5 §5.3), so the card explains that instead of
//   showing an empty chart.
// - Deletion UX (M5 §5.4): each trial has a Delete action that soft-deletes
//   the recording and swaps to a "Deleted — Undo" affordance (no warning
//   dialog). Deleted trials are excluded from the session medians.
// - Quality card (issue #84): each trial shows either "All quality checks
//   passed" or the specific checks that failed — pretty-printed, with a
//   severity icon and a toggletip (copy in the shared content repository
//   src/lib/toggletipContent.ts, re-exported via report/qualityChecks.ts).
// - Measurements card (issue #86): feature ids are pretty-printed via
//   featureLabel() with a per-feature toggletip; a no-features error state
//   replaces the table when no features were extracted from any recording.
//   All toggletip prose and user-facing feature names live in the shared
//   content repository (src/lib/toggletipContent.ts).

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';

import { ApiError } from '../api/client';
import { getDashboard } from '../api/dashboard';
import { deleteRecording, getContour, getReport, undeleteRecording } from '../api/sessions';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { CheckIcon, RejectIcon, WarningIcon } from '../components/ui/icons';
import { Toggletip } from '../components/ui/toggletip';
import { formatValue } from '../lib/format';
import { medianFeatures } from '../lib/stats';
import { FEATURE_INFO, featureLabel } from '../lib/toggletipContent';
import { CHECK_INFO, qualityState, SEVERITY_CLASSES } from './qualityChecks';
import type { CheckResult } from './qualityChecks';

export function ReportScreen() {
    const { sessionId: sessionIdParam } = useParams();
    const sessionId = Number(sessionIdParam);
    const [deletedIds, setDeletedIds] = useState<Set<number>>(new Set());
    const [actionError, setActionError] = useState<string | null>(null);

    const reportQuery = useQuery({
        queryKey: ['report', sessionId],
        queryFn: () => getReport(sessionId),
    });
    const dashboardQuery = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard });

    const baselineSessionId =
        dashboardQuery.data?.goals.find((goal) => goal.baseline_session_id !== null)
            ?.baseline_session_id ?? null;

    const baselineQuery = useQuery({
        queryKey: ['report', baselineSessionId],
        queryFn: () => getReport(baselineSessionId as number),
        enabled: baselineSessionId !== null && baselineSessionId !== sessionId,
    });

    const firstRecordingId = reportQuery.data?.recordings[0]?.id;
    const contourQuery = useQuery({
        queryKey: ['contour', sessionId, firstRecordingId],
        queryFn: () => getContour(sessionId, firstRecordingId as number),
        enabled: firstRecordingId !== undefined,
        // A 404 means the raw audio wasn't retained (M5 §5.3) — retrying won't help.
        retry: (failureCount, error) =>
            !(error instanceof ApiError && error.status === 404) && failureCount < 3,
    });

    const handleDelete = async (recordingId: number) => {
        setActionError(null);
        try {
            await deleteRecording(recordingId);
            setDeletedIds((previous) => new Set(previous).add(recordingId));
        } catch (err) {
            setActionError(
                err instanceof ApiError ? err.message : 'Could not delete the recording.',
            );
        }
    };

    const handleUndo = async (recordingId: number) => {
        setActionError(null);
        try {
            await undeleteRecording(recordingId);
            setDeletedIds((previous) => {
                const next = new Set(previous);
                next.delete(recordingId);
                return next;
            });
        } catch (err) {
            setActionError(
                err instanceof ApiError ? err.message : 'Could not restore the recording.',
            );
        }
    };

    if (reportQuery.isLoading) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-muted-foreground">
                Loading…
            </div>
        );
    }
    if (reportQuery.isError || !reportQuery.data) {
        return (
            <div className="flex min-h-svh items-center justify-center p-4 text-destructive">
                Couldn't load this session report.
            </div>
        );
    }

    const report = reportQuery.data;
    // Issue #39: a failed analysis has no measurements to show — surface a
    // clear failure state instead of empty Quality/Measurements/Contour cards.
    // Failed-analysis state: no measurements to show — surface a clear failure
    // card instead of empty Quality/Measurements/Contour cards (issue #39).
    if (report.status === 'failed') {
        return (
            <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-6 p-4">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-semibold">Session report</h1>
                        <p className="text-sm text-muted-foreground">
                            Session #{report.user_session_number} · {report.status}
                        </p>
                    </div>
                    <Button asChild variant="outline">
                        <Link to="/dashboard">Back to dashboard</Link>
                    </Button>
                </div>
                <Card data-testid="report-failed" className="border-destructive">
                    <CardHeader>
                        <CardTitle>Analysis failed</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-sm text-destructive">
                            This session's analysis didn't complete. Please start a new session
                            and try again.
                        </p>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Soft-deleted recordings (M5 §5.4) are excluded from the session medians.
    const activeRecordings = report.recordings.filter(
        (recording) => !deletedIds.has(recording.id),
    );
    const currentFeatures = medianFeatures(activeRecordings);
    const baselineFeatures = baselineQuery.data
        ? medianFeatures(baselineQuery.data.recordings)
        : null;
    const contourData = contourQuery.data
        ? contourQuery.data.times.map((time, index) => ({
              time,
              f0: contourQuery.data.values[index],
          }))
        : [];
    const contourUnavailable =
        contourQuery.error instanceof ApiError && contourQuery.error.status === 404;

    return (
        <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-6 p-4">
            {/* Header: report title + session number, and back navigation. */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold">Session report</h1>
                    <p className="text-sm text-muted-foreground">
                        Session #{report.user_session_number} · {report.status}
                    </p>
                </div>
                <Button asChild variant="outline">
                    <Link to="/dashboard">Back to dashboard</Link>
                </Button>
            </div>

            {actionError && (
                <p role="alert" aria-live="polite" className="text-sm text-destructive">
                    {actionError}
                </p>
            )}

            {/* Quality card: per-trial pass/fail of the backend's quality checks,
                with a delete / delete-undo action per trial (M5 §5.4). */}
            <Card data-testid="report-quality">
                <CardHeader>
                    <CardTitle>Quality</CardTitle>
                </CardHeader>
                <CardContent>
                    {report.recordings.length === 0 ? (
                        <p data-testid="quality-empty" className="text-sm text-muted-foreground">
                            No trials to show — this session has no recordings.
                        </p>
                    ) : (
                        <ol className="flex flex-col gap-4">
                        {report.recordings.map((recording, index) => {
                            const checks = (recording.quality.checks ?? {}) as Record<
                                string,
                                CheckResult
                            >;
                            const state = qualityState(checks);
                            const failedChecks = Object.entries(checks).filter(
                                ([, result]) => result !== 'pass',
                            );
                            return (
                                <li
                                    key={recording.id}
                                    data-testid={`quality-trial-${index}`}
                                    data-checks={JSON.stringify(checks)}
                                    data-quality-state={state}
                                    data-deleted={deletedIds.has(recording.id)}
                                    className="flex flex-col gap-1"
                                >
                                    <div className="flex items-center justify-between">
                                        <p className="text-sm font-medium">Trial {index + 1}</p>
                                        {deletedIds.has(recording.id) ? (
                                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                <span>Deleted</span>
                                                <Button
                                                    variant="link"
                                                    size="sm"
                                                    onClick={() => handleUndo(recording.id)}
                                                >
                                                    Undo
                                                </Button>
                                            </div>
                                        ) : (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => handleDelete(recording.id)}
                                            >
                                                Delete
                                            </Button>
                                        )}
                                    </div>
                                    {state === 'passed' ? (
                                        <p
                                            data-testid={`quality-passed-${index}`}
                                            className="flex items-center gap-2 text-sm text-emerald-600"
                                        >
                                            <CheckIcon className="size-4 shrink-0" />
                                            All quality checks passed
                                        </p>
                                    ) : (
                                        <ul className="flex flex-col gap-1.5 text-sm">
                                            {failedChecks.map(([checkName, result]) => {
                                                const info = CHECK_INFO[checkName];
                                                return (
                                                    <li
                                                        key={checkName}
                                                        data-check-name={checkName}
                                                        data-check-result={result}
                                                        className={`flex items-center gap-2 ${
                                                            SEVERITY_CLASSES[result]
                                                        }`}
                                                    >
                                                        {result === 'flag' ? (
                                                            <WarningIcon className="size-4 shrink-0" />
                                                        ) : (
                                                            <RejectIcon className="size-4 shrink-0" />
                                                        )}
                                                        <span>{info?.label ?? checkName}</span>
                                                        {info && (
                                                            <Toggletip
                                                                label={`What does ${info.label} mean?`}
                                                                content={
                                                                    <>
                                                                        <p>{info.measures}</p>
                                                                        <p className="mt-2">
                                                                            {info.howToFix}
                                                                        </p>
                                                                    </>
                                                                }
                                                            />
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </li>
                            );
                        })}
                        </ol>
                    )}
                </CardContent>
            </Card>

            {/* Measurements card: per-session feature medians vs. the goal's
                baseline session (client-side diff), or an error state when no
                features were extracted (issue #86). */}
            <Card data-testid="report-measurements">
                <CardHeader>
                    <CardTitle>Measurements</CardTitle>
                </CardHeader>
                <CardContent>
                    {Object.keys(currentFeatures).length === 0 ? (
                        <p data-testid="measurements-empty" className="text-sm text-destructive">
                            We were unable to extract any measurements from this session's recordings.
                            Check the quality section for insights into potential setup problems,
                            and try recording a new session when you're ready.
                        </p>
                    ) : (
                        <>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-muted-foreground">
                                        <th className="pb-2 font-medium">Feature</th>
                                        <th className="pb-2 font-medium">This session</th>
                                        {baselineFeatures && (
                                            <>
                                                <th className="pb-2 font-medium">Baseline</th>
                                                <th className="pb-2 font-medium">Change</th>
                                            </>
                                        )}
                                    </tr>
                                </thead>
                                <tbody>
                                    {Object.entries(currentFeatures).map(([featureId, value]) => {
                                        const baselineValue = baselineFeatures?.[featureId];
                                        const delta =
                                            baselineValue !== undefined
                                                ? value - baselineValue
                                                : null;
                                        const info = FEATURE_INFO[featureId];
                                        const label = featureLabel(featureId);
                                        return (
                                            <tr
                                                key={featureId}
                                                data-testid={`feature-${featureId}`}
                                                data-value={formatValue(value)}
                                                data-delta={
                                                    delta !== null
                                                        ? `${delta >= 0 ? '+' : ''}${formatValue(delta)}`
                                                        : ''
                                                }
                                                className="border-t"
                                            >
                                                <td className="py-2">
                                                    <span className="flex items-center gap-1.5">
                                                        {label}
                                                        {info && (
                                                            <Toggletip
                                                                label={`What does ${label} mean?`}
                                                                content={
                                                                    <>
                                                                        <p>{info.measures}</p>
                                                                        <p className="mt-2">
                                                                            {info.whyItMatters}
                                                                        </p>
                                                                    </>
                                                                }
                                                            />
                                                        )}
                                                    </span>
                                                </td>
                                                <td className="py-2">{formatValue(value)}</td>
                                                {baselineFeatures && (
                                                    <>
                                                        <td className="py-2">
                                                            {baselineValue !== undefined
                                                                ? formatValue(baselineValue)
                                                                : '—'}
                                                        </td>
                                                        <td className="py-2">
                                                            {delta !== null
                                                                ? `${delta >= 0 ? '+' : ''}${formatValue(delta)}`
                                                                : '—'}
                                                        </td>
                                                    </>
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            {!baselineFeatures && (
                                <p className="mt-3 text-sm text-muted-foreground">
                                    No baseline session yet — this session becomes the baseline.
                                </p>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>

            {/* Contour card: F0 over time for the first recording, fetched on
                demand; a 404 means raw audio wasn't retained (M5 §5.3). */}
            <Card data-testid="report-contour">
                <CardHeader>
                    <CardTitle>Pitch contour</CardTitle>
                </CardHeader>
                <CardContent>
                    {contourData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={240}>
                            <LineChart data={contourData}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis
                                    dataKey="time"
                                    tickFormatter={(value: number) => `${value.toFixed(1)}s`}
                                />
                                <YAxis domain={['auto', 'auto']} unit=" Hz" />
                                <Tooltip
                                    formatter={(value) => [`${Number(value).toFixed(1)} Hz`, 'F0']}
                                    labelFormatter={(label) => `${Number(label).toFixed(2)} s`}
                                />
                                <Line
                                    type="monotone"
                                    dataKey="f0"
                                    stroke="var(--primary)"
                                    dot={false}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    ) : contourUnavailable ? (
                        <p className="text-sm text-muted-foreground">
                            Contour unavailable — raw audio was not retained.
                        </p>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {contourQuery.isLoading ? 'Loading contour…' : 'No contour available.'}
                        </p>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}