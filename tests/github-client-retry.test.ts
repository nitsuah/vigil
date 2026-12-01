import { describe, expect, it, vi } from 'vitest';
import { createOctokitClient } from '@/lib/githubClient';

describe('createOctokitClient', () => {
    it('does not retry a rate-limited (429) request', async () => {
        const fetch = vi.fn(async () => new Response('{"message":"rate limited"}', {
            status: 429,
            headers: { 'content-type': 'application/json' },
        }));
        const octokit = createOctokitClient('test-token');

        await expect(octokit.request('GET /user', { request: { fetch } })).rejects.toMatchObject({ status: 429 });

        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('retries on transient 500 and returns successful response', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(new Response('{"message":"server error"}', {
                status: 500,
                headers: { 'content-type': 'application/json' },
            }))
            .mockResolvedValueOnce(new Response('{"login":"testuser"}', {
                status: 200,
                headers: { 'content-type': 'application/json' },
            }));
        const octokit = createOctokitClient('test-token');

        const result = await octokit.request('GET /user', { request: { fetch } });

        expect(result.data).toEqual({ login: 'testuser' });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('retries on transient 503 and returns successful response', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(new Response('{"message":"service unavailable"}', {
                status: 503,
                headers: { 'content-type': 'application/json' },
            }))
            .mockResolvedValueOnce(new Response('{"login":"testuser"}', {
                status: 200,
                headers: { 'content-type': 'application/json' },
            }));
        const octokit = createOctokitClient('test-token');

        const result = await octokit.request('GET /user', { request: { fetch } });

        expect(result.data).toEqual({ login: 'testuser' });
        expect(fetch).toHaveBeenCalledTimes(2);
    });
});
