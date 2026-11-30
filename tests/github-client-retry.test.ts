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
});
