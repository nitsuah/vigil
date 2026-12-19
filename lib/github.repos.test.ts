import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GitHubClient } from './github';
import { githubCache } from './github-cache';
import {
    mockListForAuthenticatedUser,
    mockGetRepo,
    mockGetContent,
    mockListBranches,
    mockListCommits,
    mockListLanguages,
    mockGitGetTree,
    mockGraphql,
    mockIssuesListForRepo,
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

    it('should list repos', async () => {
        mockListForAuthenticatedUser.mockResolvedValue({
            data: [
                {
                    name: 'repo-1',
                    full_name: 'owner/repo-1',
                    description: 'desc',
                    language: 'TypeScript',
                    stargazers_count: 10,
                    forks_count: 2,
                    open_issues_count: 1,
                    default_branch: 'main',
                    html_url: 'http://github.com/owner/repo-1',
                    homepage: null,
                    topics: [],
                    created_at: '2023-01-01',
                    updated_at: '2023-01-02',
                    pushed_at: '2023-01-03',
                    fork: false,
                },
            ],
            headers: {},
        });

        const repos = await client.listRepos();
        expect(repos).toHaveLength(1);
        expect(repos[0].name).toBe('repo-1');
        expect(mockListForAuthenticatedUser).toHaveBeenCalled();
    });

    it('should use cached repos when GitHub returns 304', async () => {
        mockListForAuthenticatedUser.mockResolvedValueOnce({
            data: [
                {
                    name: 'repo-cache',
                    full_name: 'owner/repo-cache',
                    description: null,
                    language: null,
                    stargazers_count: 0,
                    forks_count: 0,
                    open_issues_count: 0,
                    default_branch: 'main',
                    html_url: 'http://github.com/owner/repo-cache',
                    homepage: null,
                    topics: [],
                    created_at: '2023-01-01',
                    updated_at: '2023-01-01',
                    pushed_at: '2023-01-01',
                    fork: false,
                    archived: false,
                },
            ],
            headers: { etag: 'etag-repos' },
        });

        mockListForAuthenticatedUser.mockRejectedValueOnce({ status: 304 });

        const first = await client.listRepos();
        const second = await client.listRepos();

        expect(first[0].name).toBe('repo-cache');
        expect(second[0].name).toBe('repo-cache');
        expect(mockListForAuthenticatedUser).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                headers: { 'If-None-Match': 'etag-repos' },
            })
        );
    });

    it('should map repo metadata from getRepo', async () => {
        mockGetRepo.mockResolvedValue({
            data: {
                name: 'repo-a',
                full_name: 'fake-owner/repo-a',
                description: 'desc',
                language: 'TypeScript',
                stargazers_count: 5,
                forks_count: 1,
                open_issues_count: 2,
                default_branch: 'main',
                html_url: 'https://github.com/fake-owner/repo-a',
                homepage: 'https://example.com',
                topics: ['nextjs'],
                created_at: '2023-01-01',
                updated_at: '2023-01-02',
                pushed_at: '2023-01-03',
                fork: true,
                archived: true,
            },
        });

        const repo = await client.getRepo('fake-owner', 'repo-a');

        expect(repo.fullName).toBe('fake-owner/repo-a');
        expect(repo.isFork).toBe(true);
        expect(repo.archived).toBe(true);
    });

    it('should get file content', async () => {
        mockGetContent.mockResolvedValue({
            data: {
                type: 'file',
                content: Buffer.from('hello world').toString('base64'),
            },
            headers: {},
        });

        const content = await client.getFileContent('repo-1', 'README.md');
        expect(content).toBe('hello world');
        expect(mockGetContent).toHaveBeenCalledWith({
            owner: 'fake-owner',
            repo: 'repo-1',
            path: 'README.md',
            headers: {},
        });
    });

    it('should return null if file not found', async () => {
        mockGetContent.mockRejectedValue({ status: 404 });
        const content = await client.getFileContent('repo-1', 'MISSING.md');
        expect(content).toBeNull();
    });

    it('should use cached file content when GitHub returns 304', async () => {
        mockGetContent.mockResolvedValueOnce({
            data: {
                type: 'file',
                content: Buffer.from('cached content').toString('base64'),
            },
            headers: { etag: 'etag-file' },
        });
        mockGetContent.mockRejectedValueOnce({ status: 304 });

        const first = await client.getFileContent('repo-1', 'README.md');
        const second = await client.getFileContent('repo-1', 'README.md');

        expect(first).toBe('cached content');
        expect(second).toBe('cached content');
        expect(mockGetContent).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ headers: { 'If-None-Match': 'etag-file' } })
        );
    });

    it('should return null when content endpoint is not a file', async () => {
        mockGetContent.mockResolvedValue({
            data: { type: 'dir' },
            headers: {},
        });

        const content = await client.getFileContent('repo-1', 'docs');
        expect(content).toBeNull();
    });

    it('should throw non-404/non-304 errors from getFileContent', async () => {
        mockGetContent.mockRejectedValue(new Error('rate limited'));

        await expect(client.getFileContent('repo-1', 'README.md')).rejects.toThrow('rate limited');
    });

    it('should get branch info', async () => {
        mockListBranches.mockResolvedValue({
            data: [
                { name: 'main', protected: true },
                { name: 'dev', protected: false },
            ],
            headers: { etag: '"abc123"' },
            status: 200,
            url: '',
        });

        const branches = await client.getBranches('repo-1');
        expect(branches).toEqual([
            { name: 'main', protected: true },
            { name: 'dev', protected: false },
        ]);
    });

    // Regression tests for the refs(first: 100) pagination gap (CodeRabbit,
    // PR #204): repos with more than 100 branches used to under-report zombie
    // branches beyond the first page, since refs are ordered most-recently-
    // committed first — the stale branches we actually care about sit at the
    // tail of the connection, past page 1.
    describe('getZombieBranches pagination', () => {
        it('should follow refs pagination to find a zombie branch beyond the first page', async () => {
            const recentDate = new Date(Date.now() - 1 * 86400000).toISOString();
            const oldDate = new Date(Date.now() - 100 * 86400000).toISOString();

            mockGraphql
                .mockResolvedValueOnce({
                    repository: {
                        refs: {
                            nodes: [{ name: 'active-branch', target: { committedDate: recentDate } }],
                            pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                        },
                    },
                })
                .mockResolvedValueOnce({
                    repository: {
                        refs: {
                            nodes: [{ name: 'zombie-branch', target: { committedDate: oldDate } }],
                            pageInfo: { hasNextPage: false, endCursor: null },
                        },
                    },
                });

            const branches = await client.getZombieBranches('repo-1', undefined, 30);

            expect(mockGraphql).toHaveBeenCalledTimes(2);
            expect(mockGraphql.mock.calls[1][1]).toMatchObject({ cursor: 'cursor-1' });
            expect(branches).toHaveLength(1);
            expect(branches[0].name).toBe('zombie-branch');
        });

        it('should cap refs pagination at the documented safety limit', async () => {
            const oldDate = new Date(Date.now() - 100 * 86400000).toISOString();
            mockGraphql.mockResolvedValue({
                repository: {
                    refs: {
                        nodes: [{ name: 'branch', target: { committedDate: oldDate } }],
                        // Always claims another page exists, to exercise the cap.
                        pageInfo: { hasNextPage: true, endCursor: 'always-more' },
                    },
                },
            });

            await client.getZombieBranches('repo-1', undefined, 30);

            // MAX_REFS_PAGES in lib/github/repos.ts — kept in sync with this test.
            expect(mockGraphql).toHaveBeenCalledTimes(3);
        });

        it('should return an empty list when the zombie branches query fails', async () => {
            mockGraphql.mockRejectedValue(new Error('GraphQL error'));
            const branches = await client.getZombieBranches('repo-1');
            expect(branches).toEqual([]);
        });
    });

    describe('getOpenIssueLabels', () => {
        const page = (n: number, extra: object = {}) =>
            Array.from({ length: n }, () => ({ labels: [], ...extra }));

        it('should paginate through multiple pages', async () => {
            mockIssuesListForRepo
                .mockResolvedValueOnce({ data: page(100) })
                .mockResolvedValueOnce({ data: page(5) });

            const result = await client.getOpenIssueLabels('repo-1');

            expect(result.issues).toHaveLength(105);
            expect(result.complete).toBe(true);
            expect(mockIssuesListForRepo).toHaveBeenCalledTimes(2);
            expect(mockIssuesListForRepo.mock.calls[1]).toMatchObject([{ page: 2 }]);
        });

        it('should extract labels and PR flag correctly', async () => {
            mockIssuesListForRepo.mockResolvedValue({
                data: [
                    { labels: ['bug', { name: 'security' }] },
                    { labels: [], pull_request: { url: 'x' } },
                ],
            });

            const result = await client.getOpenIssueLabels('repo-1');

            expect(result.issues[0].labels).toEqual(['bug', 'security']);
            expect(result.issues[0].isPullRequest).toBe(false);
            expect(result.issues[1].isPullRequest).toBe(true);
            expect(result.complete).toBe(true);
        });

        it('should cap at MAX_OPEN_ISSUE_PAGES and mark incomplete', async () => {
            mockIssuesListForRepo.mockResolvedValue({ data: page(100) });

            const result = await client.getOpenIssueLabels('repo-1');

            expect(mockIssuesListForRepo).toHaveBeenCalledTimes(2);
            expect(result.issues).toHaveLength(200);
            expect(result.complete).toBe(false);
        });

        it('should return empty result on permission error without throwing', async () => {
            mockIssuesListForRepo.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));

            const result = await client.getOpenIssueLabels('repo-1');

            expect(result).toEqual({ issues: [], complete: false });
        });

        it('should return partial results when mid-walk error occurs', async () => {
            mockIssuesListForRepo
                .mockResolvedValueOnce({ data: page(100) })
                .mockRejectedValueOnce(new Error('Network error'));

            const result = await client.getOpenIssueLabels('repo-1');

            expect(result.issues).toHaveLength(100);
            expect(result.complete).toBe(false);
        });
    });

    it('should return file last modified date when commit exists', async () => {
        mockListCommits.mockResolvedValue({
            data: [{ commit: { committer: { date: '2024-01-01T00:00:00Z' } } }],
        });

        await expect(client.getFileLastModified('repo-1', 'README.md')).resolves.toBe('2024-01-01T00:00:00Z');
    });

    it('should return null when file last modified lookup fails', async () => {
        mockListCommits.mockRejectedValue(new Error('not found'));
        await expect(client.getFileLastModified('repo-1', 'README.md')).resolves.toBeNull();
    });

    it('should list repo files using recursive git tree', async () => {
        mockGitGetTree.mockResolvedValue({
            data: {
                tree: [
                    { type: 'blob', path: 'README.md' },
                    { type: 'tree', path: 'src' },
                    { type: 'blob', path: 'src/index.ts' },
                ],
                truncated: false,
            },
        });

        const files = await client.getRepoFileList('repo-1');
        expect(files).toEqual(['README.md', 'src/index.ts']);
        expect(mockGitGetTree).toHaveBeenCalledWith({ owner: 'fake-owner', repo: 'repo-1', tree_sha: 'HEAD', recursive: '1', headers: {} });
    });

    it('should propagate errors from repo tree API', async () => {
        mockGitGetTree.mockRejectedValue(new Error('api failure'));
        await expect(client.getRepoFileList('repo-1')).rejects.toThrow('api failure');
    });

    it('should return language stats and gracefully handle failures', async () => {
        mockListLanguages.mockResolvedValueOnce({ data: { TypeScript: 1000, JavaScript: 200 } });
        mockListLanguages.mockRejectedValueOnce(new Error('forbidden'));

        await expect(client.getLanguageStats('repo-1')).resolves.toEqual({ TypeScript: 1000, JavaScript: 200 });
        await expect(client.getLanguageStats('repo-1')).resolves.toEqual({});
    });
});
