// JWT storage in localStorage (M3 decision). httpOnly cookie migration is
// noted as M5 hardening.

const TOKEN_KEY = 'voice_toolbox_token';

export function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
}
