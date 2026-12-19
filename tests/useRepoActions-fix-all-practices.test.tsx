import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRepoActions } from '@/hooks/useRepoActions';

function stubFetch(previewBody: unknown) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const body = url.startsWith('/api/repo-details/')
            ? { bestPractices: [{ practice_type: 'docker', status: 'missing' }, { practice_type: 'linting', status: 'missing' }] }
            : previewBody;
        return { ok: true, status: 200, json: async () => body } as unknown as Response;
    }));
}

describe('useRepoActions.handleFixAllPractices skipped practices', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('does not open the selection modal when every practice was skipped, and says why', async () => {
        stubFetch({ previews: [], skipped: [{ practiceType: 'docker', reason: 'no start script' }, { practiceType: 'linting', reason: 'no package.json' }] });
        const toast = vi.fn();
        const { result } = renderHook(() => useRepoActions(vi.fn().mockResolvedValue(undefined), vi.fn(), toast));

        await act(async () => {
            await result.current.handleFixAllPractices('owner/repo');
        });

        expect(result.current.previewModalOpen).toBe(false);
        expect(toast).toHaveBeenCalledWith(expect.stringContaining('docker: no start script'));
        expect(toast).toHaveBeenCalledWith(expect.stringContaining('linting: no package.json'));
    });

    it('opens the modal with the remaining previews and reports what was skipped', async () => {
        stubFetch({
            previews: [{ path: '.gitignore', content: 'x', docType: 'gitignore', type: 'practice', practiceType: 'gitignore' }],
            skipped: [{ practiceType: 'docker', reason: 'no start script' }],
        });
        const toast = vi.fn();
        const { result } = renderHook(() => useRepoActions(vi.fn().mockResolvedValue(undefined), vi.fn(), toast));

        await act(async () => {
            await result.current.handleFixAllPractices('owner/repo');
        });

        expect(result.current.previewModalOpen).toBe(true);
        expect(toast).toHaveBeenCalledWith(expect.stringContaining('docker: no start script'));
    });
});
