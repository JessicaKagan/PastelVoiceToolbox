// Quality-check display metadata for the report screen (issue #84).
//
// DESIGN NOTES
// ------------
// - The report endpoint returns each trial's quality checks under their
//   internal names (the `CHECKS` list in
//   backend/src/voice_toolbox/quality/checks.py) with a pass/flag/reject
//   result. This module is the single place that translates internal names
//   into user-facing copy (issue #84 decision: translate on the frontend;
//   the backend contract is unchanged).
// - The toggletip prose lives in the shared content repository
//   (src/lib/toggletipContent.ts, issue #86) and is re-exported here as
//   CHECK_INFO so ReportScreen's imports are unchanged.

export type CheckResult = 'pass' | 'flag' | 'reject';

export type { CheckInfo } from '../lib/toggletipContent';
export { QUALITY_CHECK_INFO as CHECK_INFO } from '../lib/toggletipContent';

/** Text color for each check result (severity metadata). */
export const SEVERITY_CLASSES: Record<CheckResult, string> = {
    pass: 'text-emerald-600',
    flag: 'text-amber-600',
    reject: 'text-destructive',
};

/**
 * The quality-card state for one trial: "passed" only when every check is
 * PASS; any FLAG or REJECT makes it "failed" (issue #84 decision — warnings
 * are surfaced, not hidden).
 */
export function qualityState(checks: Record<string, string>): 'passed' | 'failed' {
    return Object.values(checks).some((result) => result !== 'pass') ? 'failed' : 'passed';
}
