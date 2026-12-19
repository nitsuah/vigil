/**
 * Fake Octokit shared by the lib/github.*.test.ts files. Each of them registers
 * the module mocks itself, because vi.mock() only applies to the file it is in:
 *
 *   vi.mock('@octokit/rest', async () => (await import('@/lib/test-helpers/github-mocks')).octokitRestMock());
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';

// Mock Octokit methods used across GitHubClient methods
export const mockListForAuthenticatedUser = vi.fn();
export const mockGetRepo = vi.fn();
export const mockGetContent = vi.fn();
export const mockListBranches = vi.fn();
export const mockListCommits = vi.fn();
export const mockListLanguages = vi.fn();
export const mockListContributors = vi.fn();
export const mockGetCommitActivityStats = vi.fn();
export const mockCreateOrUpdateFileContents = vi.fn();
export const mockPullsList = vi.fn();
export const mockPullsCreate = vi.fn();
export const mockGitGetRef = vi.fn();
export const mockGitCreateRef = vi.fn();
export const mockGitGetTree = vi.fn();
export const mockActionsListWorkflowRunsForRepo = vi.fn();
export const mockRequest = vi.fn();
export const mockGraphql = vi.fn();
export const mockIssuesListForRepo = vi.fn();

export const mockOctokitInstance = {
    repos: {
        listForAuthenticatedUser: mockListForAuthenticatedUser,
        get: mockGetRepo,
        getContent: mockGetContent,
        listBranches: mockListBranches,
        listCommits: mockListCommits,
        listLanguages: mockListLanguages,
        listContributors: mockListContributors,
        getCommitActivityStats: mockGetCommitActivityStats,
        createOrUpdateFileContents: mockCreateOrUpdateFileContents,
    },
    pulls: {
        list: mockPullsList,
        create: mockPullsCreate,
    },
    git: {
        getRef: mockGitGetRef,
        createRef: mockGitCreateRef,
        getTree: mockGitGetTree,
    },
    actions: {
        listWorkflowRunsForRepo: mockActionsListWorkflowRunsForRepo,
    },
    issues: {
        listForRepo: mockIssuesListForRepo,
    },
    request: mockRequest,
    graphql: mockGraphql,
    paginate: vi.fn(async (fn: (opts: Record<string, unknown>) => Promise<{ data: unknown[] }>, opts: Record<string, unknown>): Promise<unknown[]> => {
        const result = await fn(opts);
        return result.data;
    }),
};

export function octokitRestMock() {
    const MockOctokit: any = vi.fn(function (this: any) {
        return mockOctokitInstance;
    });
    MockOctokit.plugin = vi.fn(() => MockOctokit);
    return {
        Octokit: MockOctokit,
    };
}

export function githubClientMock() {
    return {
        createOctokitClient: vi.fn(() => mockOctokitInstance),
    };
}
