// Auth state: access token + login/register/logout actions (M3 decision: React
// context for client state; M5 §5.1: token in memory only).
//
// DESIGN NOTES
// ------------
// - The context is the single source of auth state; screens call `useAuth()`
//   rather than touching the token module directly. This keeps token access in
//   one place.
// - Token state is centralized: the API call, the in-memory write, and the
//   state update happen together in `login`/`register`, so there's no drift
//   between the token module and React state.
// - Boot restore (M5 §5.1): on a fresh page load the in-memory token is gone,
//   so the provider calls POST /auth/refresh (cookie-authenticated) to restore
//   the session. `booted` flips true once that settles so route guards can
//   avoid redirecting before we know whether a session exists.
// - `useAuth` throws outside the provider — a common React pattern that
//   catches wiring mistakes at runtime (fail-fast) instead of failing
//   obscurely later.
// - Session expiry (M5 §5.1): the provider registers an unauthorized handler
//   with the API client. The client calls it only after a refresh attempt
//   fails; the provider clears the token and redirects to /login with an
//   "expired" flag so the login screen can explain what happened.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { login as apiLogin, logout as apiLogout, register as apiRegister } from '../api/auth';
import { refreshSession, setUnauthorizedHandler } from '../api/client';
import { clearToken, getToken, setToken } from './token';

interface AuthContextValue {
    token: string | null;
    booted: boolean;
    login: (email: string, password: string) => Promise<void>;
    register: (email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const navigate = useNavigate();
    const [token, setTokenState] = useState<string | null>(getToken());
    const [booted, setBooted] = useState(false);

    useEffect(() => {
        setUnauthorizedHandler(() => {
            clearToken();
            setTokenState(null);
            navigate('/login?expired=1');
        });
        return () => setUnauthorizedHandler(null);
    }, [navigate]);

    // Boot restore (M5 §5.1): on a fresh page load the in-memory token is gone,
    // so try to restore the session from the httpOnly refresh cookie. A null
    // result means "no session" (stay logged out). Either way, mark boot
    // complete so guards can decide whether to redirect.
    useEffect(() => {
        let cancelled = false;
        const restore = async () => {
            if (getToken() === null) {
                const restored = await refreshSession();
                if (!cancelled && restored !== null) {
                    setToken(restored);
                    setTokenState(restored);
                }
            }
            if (!cancelled) {
                setBooted(true);
            }
        };
        void restore();
        return () => {
            cancelled = true;
        };
    }, []);

    const login = async (email: string, password: string) => {
        const response = await apiLogin(email, password);
        setToken(response.access_token);
        setTokenState(response.access_token);
    };

    const register = async (email: string, password: string) => {
        const response = await apiRegister(email, password);
        setToken(response.access_token);
        setTokenState(response.access_token);
    };

    const logout = async () => {
        try {
            await apiLogout();
        } catch {
            // Best-effort: ignore server errors — the local session is cleared
            // below regardless.
        } finally {
            clearToken();
            setTokenState(null);
        }
    };

    return (
        <AuthContext.Provider value={{ token, booted, login, register, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (context === null) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
