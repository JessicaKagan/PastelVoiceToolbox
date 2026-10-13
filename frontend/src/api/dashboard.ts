// Dashboard API calls (M4 ticket §4.1).
//
// DESIGN NOTES
// ------------
// - `getDashboard` is the summary (goals + recent sessions); `getTrends` is
//   the per-session feature time series. They're separate endpoints so the
//   frontend can invalidate only the trends query after a new session
//   (scoped TanStack Query invalidation).

import { api } from './client';
import type { GoalComponent } from './goals';

export interface DashboardGoal {
    id: number;
    name: string;
    status: string;
    baseline_session_id: number | null;
    last_progress: { components: Record<string, number>; overall: number } | null;
    components: GoalComponent[];
}

export interface DashboardSession {
    id: number;
    // Per-user session number (assigned at creation). The global `id` is
    // meaningless to a user, so the UI displays this instead.
    user_session_number: number;
    status: string;
    self_rating: Record<string, number> | null;
    created_at: string;
}

export interface DashboardData {
    goals: DashboardGoal[];
    sessions: DashboardSession[];
}

export interface TrendPoint {
    id: number;
    user_session_number: number;
    created_at: string;
    features: Record<string, number>;
}

export interface TrendsData {
    sessions: TrendPoint[];
}

export function getDashboard(): Promise<DashboardData> {
    return api.get<DashboardData>('/dashboard');
}

export function getTrends(): Promise<TrendsData> {
    return api.get<TrendsData>('/dashboard/trends');
}