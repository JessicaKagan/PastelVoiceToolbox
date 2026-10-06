// API client: a thin fetch wrapper that attaches the JWT and surfaces errors.
// All API calls go through here (M3 ticket §7).
//
// DESIGN NOTES
// ------------
// - The `upload` method is separate because audio uploads are multipart form
//   data, not JSON — the browser must set the Content-Type boundary itself,
//   so we omit it here.
// - Errors surface the backend's `detail` field (e.g., "Email already
//   registered") so screens can show meaningful messages instead of raw
//   status text.
// - 204 responses (delete) return `undefined` rather than trying to parse a
//   JSON body that doesn't exist.

import { getToken } from '../auth/token';

const BASE_URL = '/api';

export class ApiError extends Error {
    status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    // FormData (audio uploads) must NOT get a Content-Type header: the browser
    // sets the multipart boundary itself. JSON bodies get application/json.
    const isFormData = options.body instanceof FormData;
    const headers: Record<string, string> = {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers as Record<string, string>),
    };
    const token = getToken();
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${BASE_URL}${path}`, { ...options, headers });

    if (!response.ok) {
        let detail = response.statusText;
        try {
            const body = await response.json();
            if (body.detail) detail = body.detail;
        } catch {
            // non-JSON error body; keep statusText
        }
        throw new ApiError(response.status, detail);
    }

    if (response.status === 204) {
        return undefined as T;
    }
    return (await response.json()) as T;
}

export const api = {
    get: <T>(path: string) => request<T>(path),
    post: <T>(path: string, body?: unknown) =>
        request<T>(path, {
            method: 'POST',
            body: body === undefined ? undefined : JSON.stringify(body),
        }),
    patch: <T>(path: string, body: unknown) =>
        request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
    delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
    // For multipart uploads (audio files) — no Content-Type; the browser sets it.
    upload: <T>(path: string, formData: FormData) =>
        request<T>(path, { method: 'POST', body: formData }),
};
