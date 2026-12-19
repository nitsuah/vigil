import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPRCreationHandlers } from '@/hooks/repo-actions/pr-creation';
import type { FilePreview } from '@/hooks/repo-actions/pr-creation';

describe('pr-creation batch with mixed success/failure', () => {
  let deps: ReturnType<typeof createMockDeps>;
  let handlers: ReturnType<typeof createPRCreationHandlers>;

  const createMockDeps = () => {
    const getPreviewRepoName = vi.fn(() => 'owner/repo');
    const setFixingDoc = vi.fn();
    const setPreviewModalOpen = vi.fn();
    const setToastMessage = vi.fn();
    return { getPreviewRepoName, setFixingDoc, setPreviewModalOpen, setToastMessage };
  };

  beforeEach(() => {
    vi.resetAllMocks();
    deps = createMockDeps();
    handlers = createPRCreationHandlers(deps);
  });

  it('confirmPRCreation batch: fix-all-docs succeeds, fix-all-standards fails - toast contains both messages, modal stays open', async () => {
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        // fix-all-docs succeeds
        ok: true,
        json: () => Promise.resolve({ prUrl: 'https://github.com/owner/repo/pull/1' }),
      })
      .mockResolvedValueOnce({
        // fix-all-standards fails
        ok: false,
        json: () => Promise.resolve({ error: 'fail' }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const coreDoc: FilePreview = {
      path: 'ROADMAP.md',
      content: '# Roadmap',
      docType: 'roadmap',
      type: 'doc',
    };
    const standardDoc: FilePreview = {
      path: 'CONTRIBUTING.md',
      content: '# Contributing',
      docType: 'contributing',
      type: 'doc',
    };

    await handlers.confirmPRCreation([coreDoc, standardDoc]);

    // Toast should contain both success and error messages
    expect(deps.setToastMessage).toHaveBeenCalled();
    const toastCalls = deps.setToastMessage.mock.calls;
    const lastToast = toastCalls[toastCalls.length - 1][0];
    expect(lastToast).toContain('Created PR with 1 documentation file(s)');
    expect(lastToast).toContain('fail');

    // Modal should stay open (not called with false)
    expect(deps.setPreviewModalOpen).not.toHaveBeenCalledWith(false);
    expect(deps.setFixingDoc).toHaveBeenCalledWith(true);
    expect(deps.setFixingDoc).toHaveBeenCalledWith(false);
  });

  it('confirmPRCreation batch: fix-all-docs succeeds, fix-all-standards throws - toast preserves success and shows failure, modal stays open', async () => {
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        // fix-all-docs succeeds
        ok: true,
        json: () => Promise.resolve({ prUrl: 'https://github.com/owner/repo/pull/1' }),
      })
      .mockRejectedValueOnce(new Error('Network error'));
    vi.stubGlobal('fetch', mockFetch);

    const coreDoc: FilePreview = {
      path: 'ROADMAP.md',
      content: '# Roadmap',
      docType: 'roadmap',
      type: 'doc',
    };
    const standardDoc: FilePreview = {
      path: 'CONTRIBUTING.md',
      content: '# Contributing',
      docType: 'contributing',
      type: 'doc',
    };

    await handlers.confirmPRCreation([coreDoc, standardDoc]);

    // Toast should contain both success and error messages
    expect(deps.setToastMessage).toHaveBeenCalled();
    const toastCalls = deps.setToastMessage.mock.calls;
    const lastToast = toastCalls[toastCalls.length - 1][0];
    expect(lastToast).toContain('Created PR with 1 documentation file(s)');
    expect(lastToast).toContain('Failed to create PR');

    // Modal should stay open (not called with false)
    expect(deps.setPreviewModalOpen).not.toHaveBeenCalledWith(false);
    expect(deps.setFixingDoc).toHaveBeenCalledWith(true);
    expect(deps.setFixingDoc).toHaveBeenCalledWith(false);
  });
});
