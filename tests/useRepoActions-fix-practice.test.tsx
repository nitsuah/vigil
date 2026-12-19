import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRepoActions } from '@/hooks/useRepoActions';

/** Regression for #646: the generate call must carry the full owner/repo name. */
describe('useRepoActions.handleFixPractice', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('sends the full owner/repo name to generate-best-practice', async () => {
        const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ content: 'x' }) }) as unknown as Response);
        vi.stubGlobal('fetch', fetchMock);
        const { result } = renderHook(() => useRepoActions(vi.fn().mockResolvedValue(undefined), vi.fn(), vi.fn()));

        await act(async () => {
            await result.current.handleFixPractice('owner/repo', 'dependabot');
        });

        const call = fetchMock.mock.calls.find((c) => (c as unknown[])[0] === '/api/repos/generate-best-practice') as unknown as [string, RequestInit] | undefined;
        expect(call).toBeDefined();
        expect(JSON.parse(String(call![1].body)).repoName).toBe('owner/repo');
    });
});
