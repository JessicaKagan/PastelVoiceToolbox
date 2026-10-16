// User profile API calls (M3 ticket §7.3, M5 ticket §5.4).
//
// DESIGN NOTES
// ------------
// - `getMe` is the onboarding state source: `consent_accepted_at` tells the
//   frontend whether the consent screen still needs to show.
// - `acceptConsent` returns the updated profile so the caller can update the
//   TanStack Query cache synchronously (no refetch flicker).

import { api } from './client';

export interface UserProfile {
    id: number;
    email: string;
    consent_accepted_at: string | null;
}

export function getMe(): Promise<UserProfile> {
    return api.get<UserProfile>('/users/me');
}

export function acceptConsent(): Promise<UserProfile> {
    return api.post<UserProfile>('/users/me/consent');
}

// Delete the account and all data immediately (M5 §5.4). Irreversible — the
// settings screen confirms first.
export function deleteAccount(): Promise<void> {
    return api.delete<void>('/users/me');
}
