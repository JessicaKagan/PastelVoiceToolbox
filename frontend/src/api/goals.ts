// Goal API calls (M3 ticket §8, M4 ticket §5.4).
//
// DESIGN NOTES
// ------------
// - `listGoals` drives onboarding state (has the user created a goal yet?) and
//   the M4 dashboard.
// - `createGoal` mirrors the backend `CreateGoalRequest` shape exactly: name,
//   composition strategy, and components. The wizard builds this payload.
// - The M4 goal management screen uses `updateGoalComponent` / `removeGoalComponent`
//   (backend CRUD) and `reBaseline` (POST /goals/{id}/baseline).

import { api } from './client';

export interface GoalComponent {
    id: number;
    goal_type: string;
    config: Record<string, unknown>;
    weight: number;
    // Effective required features (issue #73): what this component needs to
    // score, resolved by the backend (zone_target → [config.feature_id]).
    required_features: string[];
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

export interface UpdateGoalComponentInput {
    goal_type: string;
    config: Record<string, unknown>;
    weight: number;
}

export function updateGoalComponent(
    goalId: number,
    componentId: number,
    input: UpdateGoalComponentInput,
): Promise<GoalComponent> {
    return api.patch<GoalComponent>(`/goals/${goalId}/components/${componentId}`, input);
}

export function removeGoalComponent(goalId: number, componentId: number): Promise<void> {
    return api.delete<void>(`/goals/${goalId}/components/${componentId}`);
}

export function reBaseline(goalId: number): Promise<Goal> {
    return api.post<Goal>(`/goals/${goalId}/baseline`);
}
