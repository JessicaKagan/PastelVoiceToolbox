// Auth state: JWT + login/register/logout actions (M3 decision: React
// context for client state; token in localStorage).
//
// DESIGN NOTES
// ------------
// - The context is the single source of auth state; screens call `useAuth()`
//   rather than touching localStorage directly. This keeps storage access in
//   one place.
// - Token persistence is centralized: the API call, localStorage write, and
//   state update happen together in `login`/`register`, so there's no drift
//   between storage and memory.
// - `useAuth` throws outside the provider — a common React pattern that
//   catches wiring mistakes at runtime (fail-fast) instead of failing
//   obscurely later.

import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';

import { login as apiLogin, register as apiRegister } from '../api/auth';
import { clearToken, getToken, setToken } from './token';

interface AuthContextValue {
    token: string | null;
    login: (email: string, password: string) => Promise<void>;
    register: (email: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [token, setTokenState] = useState<string | null>(getToken());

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

    const logout = () => {
        clearToken();
        setTokenState(null);
    };

    return (
        <AuthContext.Provider value={{ token, login, register, logout }}>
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
