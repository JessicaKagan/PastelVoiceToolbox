// API client: a thin fetch wrapper that attaches the JWT and surfaces errors.
// All API calls go through here (M3 ticket §7, M4 ticket §5.5).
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
// - Session expiry (M4): a 401 on a request that carried a token means the
//   token is invalid/expired. The registered handler (set by AuthContext)
//   clears the token and redirects to /login. A 401 WITHOUT a token (e.g., a
//   failed login attempt) is bad credentials, not an expired session — the
//   handler must NOT fire.
// - WHY a callback (M4 review): the client is a plain module, not a React
//   component — it cannot call useAuth() or useNavigate(). The callback is
//   the minimal seam: the client stays transport-only (it detects the 401 and
//   delegates the *reaction*), and whoever registers the handler (AuthContext,
//   which has both auth state and router access) owns clearing the token and
//   redirecting. Alternatives rejected: importing the router into the client
//   would couple a plain module to routing; a global event would be more
//   indirect and harder to test. The callback is explicit and testable.

import { getToken } from '../auth/token';

const BASE_URL = '/api';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
    unauthorizedHandler = handler;
}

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
        if (response.status === 401 && token) {
            unauthorizedHandler?.();
        }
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
