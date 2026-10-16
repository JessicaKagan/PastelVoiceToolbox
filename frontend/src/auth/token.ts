// In-memory access-token holder (M5 U8 ticket §5.1).
//
// DESIGN NOTES
// ------------
// - M4 held the JWT in localStorage; M5 moves to a hardened method: the access token
//   lives ONLY in memory (module state). This removes the XSS-resilience gap
//   — a token readable from localStorage/document is directly stealable by an
//   injected script. Keeping it in memory means a script must be running in
//   the page at the moment it's used to exfiltrate it, which is a much smaller
//   window.
// - The refresh token never touches the JS bundle: it is an httpOnly cookie
//   set by the backend, so nothing here reads it.
// - Boot restore (M5 §5.1): on app boot there is no in-memory token, so
//   AuthProvider calls POST /auth/refresh to restore the session from the
//   cookie. A 401 means "no session" → /login; other failures are treated as
//   no-session for M5 (graceful server-error UX is backlogged).
// - localStorage is no longer touched at all in the auth path. Tests that
//   previously cleared localStorage still work because set/get/clear are now
//   pure in-memory operations.

let currentToken: string | null = null;

export function getToken(): string | null {
    return currentToken;
}

export function setToken(token: string): void {
    currentToken = token;
}

export function clearToken(): void {
    currentToken = null;
}
