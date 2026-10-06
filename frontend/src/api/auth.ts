// Auth API calls (M3 ticket §7).
//
// DESIGN NOTE
// -----------
// These are thin wrappers over the shared client. Keeping them as named
// functions (rather than calling `api.post` inline in screens) means the
// endpoint paths and response shapes live in one place, and screens depend
// on intent ("register") rather than transport details.

import { api } from './client';

export interface AuthResponse {
    access_token: string;
    token_type: string;
}

export function register(email: string, password: string): Promise<AuthResponse> {
    return api.post<AuthResponse>('/auth/register', { email, password });
}

export function login(email: string, password: string): Promise<AuthResponse> {
    return api.post<AuthResponse>('/auth/login', { email, password });
}
