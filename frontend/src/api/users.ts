// User profile API calls (M3 ticket §7.3, M5 ticket §5.4).
//
// DESIGN NOTES
// ------------
// - `getMe` is the onboarding state source: `consent_version` vs
//   `current_consent_version` tells the frontend whether the consent screen
//   still needs to show (never accepted, or accepted version out of date).
// - `acceptConsent` returns the updated profile so the caller can update the
//   TanStack Query cache synchronously (no refetch flicker).

import { api } from './client';

export interface UserProfile {
    id: number;
    email: string;
    consent_accepted_at: string | null;
    // Latest consent version the user accepted (M5 §4.4); null if never.
    consent_version: number | null;
    // Current consent version in code (M5 §5.5). The frontend compares this
    // against consent_version to decide whether to re-prompt. Never hardcoded
    // here — the backend is the single source of truth.
    current_consent_version: number;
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
