// Goal API calls (M3 ticket §8).
//
// DESIGN NOTES
// ------------
// - `listGoals` drives onboarding state (has the user created a goal yet?) and
//   will drive the M4 dashboard.
// - `createGoal` mirrors the backend `CreateGoalRequest` shape exactly: name,
//   composition strategy, and components. The wizard builds this payload.

import { api } from './client';

export interface GoalComponent {
    id: number;
    goal_type: string;
    config: Record<string, unknown>;
    weight: number;
}

export interface Goal {
    id: number;
    name: string;
    composition: Record<string, unknown>;
    status: string;
    baseline_session_id: number | null;
    components: GoalComponent[];
}

export interface CreateGoalInput {
    name: string;
    composition: { strategy: string };
    components: Array<{
        goal_type: string;
        config: Record<string, unknown>;
        weight: number;
    }>;
}

export function listGoals(): Promise<Goal[]> {
    return api.get<Goal[]>('/goals');
}

export function createGoal(input: CreateGoalInput): Promise<Goal> {
    return api.post<Goal>('/goals', input);
}
