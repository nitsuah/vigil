import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GitHubClient } from './github';
import { githubCache } from './github-cache';
import {
    mockGetRepo,
    mockGetContent,
    mockCreateOrUpdateFileContents,
    mockPullsCreate,
    mockGitGetRef,
    mockGitCreateRef,
} from '@/lib/test-helpers/github-mocks';

vi.mock('@octokit/rest', async () => (await import('@/lib/test-helpers/github-mocks')).octokitRestMock());

vi.mock('@octokit/plugin-retry', () => ({
    retry: {},
}));

vi.mock('@/lib/githubClient', async () => (await import('@/lib/test-helpers/github-mocks')).githubClientMock());

describe('GitHubClient', () => {
    let client: GitHubClient;
    const originalSetTimeout = global.setTimeout;

    beforeEach(() => {
        vi.clearAllMocks();
        githubCache.clear();
        githubCache.stopPruning();
        global.setTimeout = originalSetTimeout;
        client = new GitHubClient('fake-token', 'fake-owner');
    });

    it('should create PR for a single file', async () => {
        mockGetRepo.mockResolvedValue({ data: { default_branch: 'main' } });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'abc123' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/test' } });
        mockCreateOrUpdateFileContents.mockResolvedValue({ data: {} });
        mockPullsCreate.mockResolvedValue({ data: { html_url: 'https://github.com/pr/1' } });

        const prUrl = await client.createPrForFile('repo-1', 'feat/test', 'README.md', '# hi', 'docs: update');

        expect(prUrl).toBe('https://github.com/pr/1');
        expect(mockGitCreateRef).toHaveBeenCalledWith(
            expect.objectContaining({ ref: 'refs/heads/feat/test', sha: 'abc123' })
        );
        expect(mockCreateOrUpdateFileContents).toHaveBeenCalledWith(
            expect.objectContaining({ path: 'README.md', branch: 'feat/test' })
        );
    });

    it('should create PR for multiple files', async () => {
        vi.useFakeTimers();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        mockGetRepo.mockResolvedValue({
            data: {
                default_branch: 'main',
                archived: false,
                disabled: false,
                permissions: { push: true },
            },
        });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'sha-main' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/multi' } });
        mockGetContent
            .mockRejectedValueOnce({ status: 404 })
            .mockResolvedValueOnce({ data: { sha: 'existing-sha' } });
        mockCreateOrUpdateFileContents
            .mockResolvedValueOnce({ data: { commit: { sha: 'c1' } } })
            .mockResolvedValueOnce({ data: { commit: { sha: 'c2' } } });
        mockPullsCreate.mockResolvedValue({ data: { html_url: 'https://github.com/pr/2' } });

        const prPromise = client.createPrForFiles(
            'repo-1',
            'feat/multi',
            [
                { path: '/new.txt', content: 'new file' },
                { path: 'existing.txt', content: 'updated file' },
            ],
            'chore: update files\n\nbody'
        );

        await vi.runAllTimersAsync();
        const prUrl = await prPromise;

        expect(prUrl).toBe('https://github.com/pr/2');
        expect(mockCreateOrUpdateFileContents).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ path: 'new.txt', sha: undefined })
        );
        expect(mockCreateOrUpdateFileContents).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ path: 'existing.txt', sha: 'existing-sha' })
        );

        logSpy.mockRestore();
        errorSpy.mockRestore();
        warnSpy.mockRestore();
        vi.useRealTimers();
    });

    it('should reject creating multi-file PR for archived repositories', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        mockGetRepo.mockResolvedValue({ data: { archived: true, disabled: false, permissions: {} } });

        await expect(
            client.createPrForFiles('repo-1', 'feat/blocked', [{ path: 'a.txt', content: 'x' }], 'chore: blocked')
        ).rejects.toThrow('is archived');

        errorSpy.mockRestore();
    });

    it('should reject createPrForFile when content exceeds 1 MiB', async () => {
        mockGetRepo.mockResolvedValue({ data: { default_branch: 'main' } });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'abc123' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/test' } });

        const largeContent = 'x'.repeat(1024 * 1024 + 1); // 1 MiB + 1 byte

        await expect(
            client.createPrForFile('repo-1', 'feat/test', 'large.txt', largeContent, 'docs: add large')
        ).rejects.toThrow('exceeds 1048576 byte limit');

        expect(mockCreateOrUpdateFileContents).not.toHaveBeenCalled();
        expect(mockPullsCreate).not.toHaveBeenCalled();
    });

    it('should reject non-string content before any GitHub call (GHSA-rggq-65h6-x3wx)', async () => {
        const arrayLike = { length: 2_000_000_000 } as unknown as string;

        await expect(
            client.createPrForFile('repo-1', 'feat/test', 'x.txt', arrayLike, 'docs: x')
        ).rejects.toThrow('must be a string');
        await expect(
            client.createPrForFiles('repo-1', 'feat/test', [{ path: 'x.txt', content: arrayLike }], 'docs: x')
        ).rejects.toThrow('must be a string');

        expect(mockGetRepo).not.toHaveBeenCalled();
        expect(mockCreateOrUpdateFileContents).not.toHaveBeenCalled();
    });

    it('should reject createPrForFiles when any file content exceeds 1 MiB', async () => {
        mockGetRepo.mockResolvedValue({ data: { default_branch: 'main', archived: false, disabled: false, permissions: { push: true } } });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'sha-main' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/multi' } });

        const largeContent = 'x'.repeat(1024 * 1024 + 1);

        await expect(
            client.createPrForFiles('repo-1', 'feat/multi', [{ path: 'big.txt', content: largeContent }], 'chore: add large')
        ).rejects.toThrow('exceeds 1048576 byte limit');

        expect(mockGitCreateRef).not.toHaveBeenCalled();
        expect(mockCreateOrUpdateFileContents).not.toHaveBeenCalled();
        expect(mockPullsCreate).not.toHaveBeenCalled();
    });

    it('should accept createPrForFile with content under 1 MiB', async () => {
        mockGetRepo.mockResolvedValue({ data: { default_branch: 'main' } });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'abc123' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/test' } });
        mockCreateOrUpdateFileContents.mockResolvedValue({ data: { commit: { sha: 'c1' } } });
        mockPullsCreate.mockResolvedValue({ data: { html_url: 'https://github.com/pr/1' } });

        const okContent = 'x'.repeat(1024 * 1024); // exactly 1 MiB

        const prUrl = await client.createPrForFile('repo-1', 'feat/test', 'ok.txt', okContent, 'docs: add ok');

        expect(prUrl).toBe('https://github.com/pr/1');
        expect(mockCreateOrUpdateFileContents).toHaveBeenCalled();
    });

    it('should accept createPrForFiles with all files under 1 MiB', async () => {
        vi.useFakeTimers();
        mockGetRepo.mockResolvedValue({ data: { default_branch: 'main', archived: false, disabled: false, permissions: { push: true } } });
        mockGitGetRef.mockResolvedValue({ data: { object: { sha: 'sha-main' } } });
        mockGitCreateRef.mockResolvedValue({ data: { ref: 'refs/heads/feat/multi' } });
        mockGetContent.mockRejectedValue({ status: 404 });
        mockCreateOrUpdateFileContents.mockResolvedValue({ data: { commit: { sha: 'c1' } } });
        mockPullsCreate.mockResolvedValue({ data: { html_url: 'https://github.com/pr/2' } });

        const okContent = 'x'.repeat(1024 * 1024); // exactly 1 MiB

        const prPromise = client.createPrForFiles('repo-1', 'feat/multi', [{ path: 'ok.txt', content: okContent }], 'chore: add ok');
        await vi.runAllTimersAsync();
        const prUrl = await prPromise;

        expect(prUrl).toBe('https://github.com/pr/2');
        expect(mockCreateOrUpdateFileContents).toHaveBeenCalled();

        vi.useRealTimers();
    });
});
