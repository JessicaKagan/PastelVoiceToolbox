// API client tests (M3 ticket §10): mock fetch → verify JWT header, error
// handling, and FormData content-type behavior.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setToken } from '../auth/token';
import { api, setUnauthorizedHandler } from './client';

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
        localStorage.clear();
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

    it('fires the unauthorized handler on a 401 with a token attached', async () => {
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
});
