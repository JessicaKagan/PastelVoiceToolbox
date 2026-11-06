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
// - Session expiry (M5 §5.1): a 401 on a request that carried a token means
//   the access token is invalid/expired. The client refreshes once (sharing a
//   single refresh across concurrent 401s) and retries the original request
//   once with the new token. If the refresh fails, the registered handler (set
//   by AuthContext) clears the token and redirects to /login. A 401 WITHOUT a
//   token (e.g., a failed login attempt) is bad credentials, not an expired
//   session — the handler must NOT fire.
// - WHY a callback (M4 review): the client is a plain module, not a React
//   component — it cannot call useAuth() or useNavigate(). The callback is
//   the minimal seam: the client stays transport-only (it detects the 401 and
//   delegates the *reaction*), and whoever registers the handler (AuthContext,
//   which has both auth state and router access) owns clearing the token and
//   redirecting. Alternatives rejected: importing the router into the client
//   would couple a plain module to routing; a global event would be more
//   indirect and harder to test. The callback is explicit and testable.

import { clearToken, getToken, setToken } from '../auth/token';

const BASE_URL = '/api';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
    unauthorizedHandler = handler;
}

// A single Pydantic validation error (FastAPI 422 responses return an array of
// these under `detail`). `loc` is the path to the offending field, e.g.
// ["body", "email"].
export interface ValidationErrorDetail {
    loc: (string | number)[];
    msg: string;
    type: string;
}

export class ApiError extends Error {
    status: number;
    // Structured Pydantic validation errors, when the backend returns them.
    // `message` is always a human-readable string (the array is flattened), so
    // existing consumers that read `err.message` keep working; screens that
    // want per-field errors can read `details` instead.
    details?: ValidationErrorDetail[];

    constructor(status: number, message: string, details?: ValidationErrorDetail[]) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

// --- Refresh (M5 §5.1) -----------------------------------------------------
// The refresh token is an httpOnly cookie, so the refresh request carries NO
// Authorization header — it is cookie-authenticated. Single-flight: concurrent
// callers (boot restore + any 401s) share one in-flight refresh, so the
// rotating refresh token is only consumed once.
let refreshPromise: Promise<string | null> | null = null;

async function postRefresh(): Promise<string | null> {
    try {
        const response = await fetch(`${BASE_URL}/auth/refresh`, { method: 'POST' });
        if (!response.ok) {
            return null;
        }
        const body = (await response.json()) as { access_token: string };
        return body.access_token;
    } catch {
        return null;
    }
}

function refreshAccessToken(): Promise<string | null> {
    if (refreshPromise === null) {
        refreshPromise = postRefresh().finally(() => {
            refreshPromise = null;
        });
    }
    return refreshPromise;
}

// Boot restore (M5 §5.1): called by AuthProvider on mount when there is no
// in-memory token. Returns the restored access token, or null when there is no
// valid session. Does not mutate token state — the caller decides.
export function refreshSession(): Promise<string | null> {
    return refreshAccessToken();
}

async function send(path: string, options: RequestInit): Promise<Response> {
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
    return fetch(`${BASE_URL}${path}`, { ...options, headers });
}

async function parse<T>(response: Response): Promise<T> {
    if (!response.ok) {
        let detail: unknown = response.statusText;
        let details: ValidationErrorDetail[] | undefined;
        try {
            const body = await response.json();
            if (Array.isArray(body.detail)) {
                // Pydantic 422: `detail` is an array of { loc, msg, type }.
                // Keep the structured form on `details` and flatten it into a
                // readable message so `err.message` stays a string.
                details = body.detail as ValidationErrorDetail[];
                detail = details
                    .map((e) => e.msg ?? 'Invalid value')
                    .join('; ');
            } else if (body.detail) {
                detail = body.detail;
            }
        } catch {
            // non-JSON error body; keep statusText
        }
        throw new ApiError(response.status, String(detail), details);
    }
    if (response.status === 204) {
        return undefined as T;
    }
    return (await response.json()) as T;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    let response = await send(path, options);

    // Session expiry (M5 §5.1): a 401 on a request that carried a token means
    // the access token is invalid/expired. Refresh once (shared across
    // concurrent 401s) and retry the original request once with the new token.
    // If the refresh fails, the session is over: clear the token and let the
    // registered handler redirect to /login. A 401 WITHOUT a token (e.g., a
    // failed login) is bad credentials, not an expired session.
    if (response.status === 401 && getToken()) {
        const newToken = await refreshAccessToken();
        if (newToken !== null) {
            setToken(newToken);
            response = await send(path, options);
        } else {
            clearToken();
            unauthorizedHandler?.();
        }
    }

    return parse<T>(response);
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
