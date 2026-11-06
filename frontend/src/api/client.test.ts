// API client tests (M3 ticket §10): mock fetch → verify JWT header, error
// handling, and FormData content-type behavior.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearToken, getToken, setToken } from '../auth/token';
import { api, refreshSession, setUnauthorizedHandler } from './client';

function jsonResponse(status: number, body: unknown, statusText = '') {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText,
        json: async () => body,
    };
}

describe('api client', () => {
    beforeEach(() => {
        // The access token is in-memory (M5 U8), so clearing localStorage no
        // longer resets it — clear the module state directly.
        clearToken();
        setUnauthorizedHandler(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('attaches the JWT from localStorage as a Bearer header', async () => {
        setToken('test-jwt');
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
        vi.stubGlobal('fetch', fetchMock);

        await api.get('/goals');

        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/goals');
        expect(options.headers.Authorization).toBe('Bearer test-jwt');
    });

    it('sends JSON bodies with the content type set', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
        vi.stubGlobal('fetch', fetchMock);

        await api.post('/auth/login', { email: 'a@b.com', password: 'x' });

        const [, options] = fetchMock.mock.calls[0];
        expect(options.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(options.body)).toEqual({ email: 'a@b.com', password: 'x' });
    });

    it('omits Content-Type for FormData uploads so the browser sets the boundary', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: 1 }));
        vi.stubGlobal('fetch', fetchMock);

        const formData = new FormData();
        formData.append('file', new Blob(['x']), 'recording.wav');
        await api.upload('/sessions/1/recordings?stimulus_id=2', formData);

        const [, options] = fetchMock.mock.calls[0];
        expect(options.headers['Content-Type']).toBeUndefined();
        expect(options.body).toBe(formData);
    });

    it('surfaces the backend detail field on error', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse(409, { detail: 'Email already registered' }, 'Conflict'),
                ),
        );

        await expect(api.post('/auth/register', {})).rejects.toMatchObject({
            status: 409,
            message: 'Email already registered',
        });
    });

    it('flattens a Pydantic validation error array into a readable message', async () => {
        const detail = [
            {
                loc: ['body', 'email'],
                msg: 'value is not a valid email address',
                type: 'value_error',
            },
            {
                loc: ['body', 'password'],
                msg: 'String should have at least 12 characters',
                type: 'string_too_short',
            },
        ];
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse(422, { detail }, 'Unprocessable Entity'),
                ),
        );

        await expect(api.post('/auth/register', {})).rejects.toMatchObject({
            status: 422,
            message:
                'value is not a valid email address; String should have at least 12 characters',
            details: detail,
        });
    });

    it('returns undefined for 204 responses', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                status: 204,
                statusText: 'No Content',
                json: async () => {
                    throw new Error('no body');
                },
            }),
        );

        await expect(api.delete('/recordings/1')).resolves.toBeUndefined();
    });

    it('refreshes once and retries the original request with the new token', async () => {
        setToken('expired-jwt');
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(jsonResponse(401, { detail: 'expired' }))
            .mockResolvedValueOnce(jsonResponse(200, { access_token: 'fresh-jwt' }))
            .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
        vi.stubGlobal('fetch', fetchMock);

        await expect(api.get('/goals')).resolves.toEqual({ ok: true });

        // 1st call: original (expired) → 401; 2nd: refresh; 3rd: retry.
        expect(fetchMock).toHaveBeenCalledTimes(3);
        const [refreshUrl] = fetchMock.mock.calls[1];
        expect(refreshUrl).toBe('/api/auth/refresh');
        const [, retryOptions] = fetchMock.mock.calls[2];
        expect(retryOptions.headers.Authorization).toBe('Bearer fresh-jwt');
    });

    it('shares a single refresh across concurrent 401s', async () => {
        setToken('expired-jwt');
        const fetchMock = vi.fn().mockImplementation((url: string) => {
            if (url === '/api/auth/refresh') {
                return Promise.resolve(jsonResponse(200, { access_token: 'fresh-jwt' }));
            }
            return Promise.resolve(jsonResponse(401, { detail: 'expired' }));
        });
        vi.stubGlobal('fetch', fetchMock);

        await Promise.allSettled([api.get('/goals'), api.get('/goals')]);

        const refreshCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/refresh');
        expect(refreshCalls).toHaveLength(1);
    });

    it('clears the token and fires the unauthorized handler when the refresh fails', async () => {
        setToken('expired-jwt');
        const handler = vi.fn();
        setUnauthorizedHandler(handler);
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse(401, { detail: 'Invalid or expired token' }, 'Unauthorized'),
                ),
        );

        await expect(api.get('/goals')).rejects.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);
        expect(getToken()).toBeNull();
    });

    it('does not fire the unauthorized handler on a 401 without a token', async () => {
        // A failed login attempt is bad credentials, not an expired session.
        const handler = vi.fn();
        setUnauthorizedHandler(handler);
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse(401, { detail: 'Invalid credentials' }, 'Unauthorized'),
                ),
        );

        await expect(api.post('/auth/login', {})).rejects.toThrow();
        expect(handler).not.toHaveBeenCalled();
    });

    it('refreshSession posts to /auth/refresh without an Authorization header', async () => {
        setToken('stale-jwt');
        const fetchMock = vi
            .fn()
            .mockResolvedValue(jsonResponse(200, { access_token: 'new-jwt' }));
        vi.stubGlobal('fetch', fetchMock);

        const token = await refreshSession();

        expect(token).toBe('new-jwt');
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/auth/refresh');
        expect(options.method).toBe('POST');
        // Cookie-authenticated: the stale in-memory token must NOT be sent.
        expect(options.headers).toBeUndefined();
    });

    it('refreshSession returns null when there is no valid session', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(jsonResponse(401, { detail: 'Missing refresh token' })),
        );

        await expect(refreshSession()).resolves.toBeNull();
    });

    it('shares a single refresh across concurrent callers', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue(jsonResponse(200, { access_token: 'new-jwt' }));
        vi.stubGlobal('fetch', fetchMock);

        const [first, second] = await Promise.all([refreshSession(), refreshSession()]);

        expect(first).toBe('new-jwt');
        expect(second).toBe('new-jwt');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
