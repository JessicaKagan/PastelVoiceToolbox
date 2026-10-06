// User profile API calls (M3 ticket §7.3).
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
