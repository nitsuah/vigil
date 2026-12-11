import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GitHubClient } from './github';
import { githubCache } from './github-cache';
import { isStaleReview, getStaleReviewPrNumbers, type PullRequestReadinessRecord } from './github/prs';
import {
    mockPullsList,
    mockGraphql,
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

    it('should get pull requests', async () => {
        mockPullsList.mockResolvedValue({
            data: [
                {
                    number: 7,
                    title: 'Improve docs',
                    state: 'open',
                    draft: false,
                    created_at: '2024-01-01',
                    updated_at: '2024-01-02',
                    user: { login: 'alice' },
                    labels: ['docs', { name: 'enhancement' }],
                },
            ],
            headers: { etag: '"prs123"' },
            status: 200,
            url: '',
        });

        const prs = await client.getPullRequests('repo-1');
        expect(prs[0]).toEqual(
            expect.objectContaining({
                number: 7,
                user: 'alice',
                labels: ['docs', 'enhancement'],
            })
        );
    });

    it('should classify open PRs by review/CI readiness', async () => {
        mockGraphql.mockResolvedValue({
            repository: {
                pullRequests: {
                    nodes: [
                        // Ready: not draft, no changes requested, CI passing
                        {
                            number: 1,
                            isDraft: false,
                            reviewDecision: 'APPROVED',
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                            reviewThreads: { nodes: [] },
                        },
                        // Blocked: draft
                        {
                            number: 2,
                            isDraft: true,
                            reviewDecision: null,
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [] },
                            reviewThreads: { nodes: [] },
                        },
                        // Blocked: changes requested (threads unresolved)
                        {
                            number: 3,
                            isDraft: false,
                            reviewDecision: 'CHANGES_REQUESTED',
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                            reviewThreads: { nodes: [{ isResolved: false }] },
                        },
                        // Blocked: CI failing
                        {
                            number: 4,
                            isDraft: false,
                            reviewDecision: null,
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] },
                            reviewThreads: { nodes: [] },
                        },
                        // Blocked: merge conflict
                        {
                            number: 5,
                            isDraft: false,
                            reviewDecision: null,
                            mergeable: 'CONFLICTING',
                            commits: { nodes: [{ commit: { statusCheckRollup: null } }] },
                            reviewThreads: { nodes: [] },
                        },
                    ],
                },
            },
        });

        const readiness = await client.getPullRequestReadiness('repo-1');
        expect(readiness.readyCount).toBe(1);
        expect(readiness.blockedCount).toBe(4);
        expect(readiness.staleReviewCount).toBe(0);
        expect(readiness.staleReviewPrNumbers).toEqual([]);
        expect(readiness.records).toHaveLength(5);
    });

    it('should flag stale reviews: CHANGES_REQUESTED with all threads resolved and CI green', async () => {
        mockGraphql.mockResolvedValue({
            repository: {
                pullRequests: {
                    nodes: [
                        // Stale review: changes requested but all threads resolved, CI green
                        {
                            number: 10,
                            isDraft: false,
                            reviewDecision: 'CHANGES_REQUESTED',
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                            reviewThreads: { nodes: [{ isResolved: true }, { isResolved: true }] },
                        },
                        // Not stale: changes requested with unresolved thread
                        {
                            number: 11,
                            isDraft: false,
                            reviewDecision: 'CHANGES_REQUESTED',
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                            reviewThreads: { nodes: [{ isResolved: true }, { isResolved: false }] },
                        },
                        // Also stale, and lower-numbered than PR 10 — verifies
                        // staleReviewPrNumbers is sorted ascending, not insertion order.
                        {
                            number: 3,
                            isDraft: false,
                            reviewDecision: 'CHANGES_REQUESTED',
                            mergeable: 'MERGEABLE',
                            commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                            reviewThreads: { nodes: [{ isResolved: true }] },
                        },
                    ],
                },
            },
        });

        const readiness = await client.getPullRequestReadiness('repo-1');
        expect(readiness.staleReviewCount).toBe(2);
        expect(readiness.staleReviewPrNumbers).toEqual([3, 10]);
        expect(readiness.records[0]).toMatchObject({ number: 10, staleReview: true });
        expect(readiness.records[1]).toMatchObject({ number: 11, staleReview: false });
        expect(readiness.records[2]).toMatchObject({ number: 3, staleReview: true });
    });

    it('should return zero counts when PR readiness query fails', async () => {
        mockGraphql.mockRejectedValue(new Error('GraphQL error'));

        const readiness = await client.getPullRequestReadiness('repo-1');
        expect(readiness).toEqual({
            readyCount: 0,
            blockedCount: 0,
            staleReviewCount: 0,
            staleReviewPrNumbers: [],
            records: [],
        });
    });

    // Regression tests for the reviewThreads(first: 50) pagination gap
    // (CodeRabbit, PR #204): a PR with more than 50 review threads used to
    // only have its first page checked for isResolved, so it could be
    // misclassified as staleReview (falsely "all resolved") when threads
    // beyond page 1 were still open.
    describe('reviewThreads pagination', () => {
        it('should follow pagination and find an unresolved thread beyond the first page', async () => {
            mockGraphql
                .mockResolvedValueOnce({
                    repository: {
                        pullRequests: {
                            nodes: [
                                {
                                    id: 'PR_kwABC',
                                    number: 20,
                                    isDraft: false,
                                    reviewDecision: 'CHANGES_REQUESTED',
                                    mergeable: 'MERGEABLE',
                                    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                    // First page: all resolved, but more pages exist.
                                    reviewThreads: {
                                        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                                        nodes: [{ isResolved: true }, { isResolved: true }],
                                    },
                                },
                            ],
                        },
                    },
                })
                .mockResolvedValueOnce({
                    // Follow-up page fetched via node(id) — contains an unresolved thread.
                    node: {
                        reviewThreads: {
                            pageInfo: { hasNextPage: false, endCursor: null },
                            nodes: [{ isResolved: false }],
                        },
                    },
                });

            const readiness = await client.getPullRequestReadiness('repo-1');

            expect(mockGraphql).toHaveBeenCalledTimes(2);
            expect(mockGraphql.mock.calls[1][1]).toMatchObject({ id: 'PR_kwABC', cursor: 'cursor-1' });
            expect(readiness.records[0]).toMatchObject({ number: 20, threadsResolved: false, staleReview: false });
            expect(readiness.staleReviewCount).toBe(0);
        });

        it('should mark threadsResolved true only once every page confirms all threads resolved', async () => {
            mockGraphql
                .mockResolvedValueOnce({
                    repository: {
                        pullRequests: {
                            nodes: [
                                {
                                    id: 'PR_kwXYZ',
                                    number: 21,
                                    isDraft: false,
                                    reviewDecision: 'CHANGES_REQUESTED',
                                    mergeable: 'MERGEABLE',
                                    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                    reviewThreads: {
                                        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                                        nodes: [{ isResolved: true }, { isResolved: true }],
                                    },
                                },
                            ],
                        },
                    },
                })
                .mockResolvedValueOnce({
                    node: {
                        reviewThreads: {
                            pageInfo: { hasNextPage: false, endCursor: null },
                            nodes: [{ isResolved: true }],
                        },
                    },
                });

            const readiness = await client.getPullRequestReadiness('repo-1');

            expect(mockGraphql).toHaveBeenCalledTimes(2);
            expect(readiness.records[0]).toMatchObject({ number: 21, threadsResolved: true, staleReview: true });
            expect(readiness.staleReviewCount).toBe(1);
        });

        it('should short-circuit without a follow-up request when an unresolved thread is on the first page', async () => {
            mockGraphql.mockResolvedValueOnce({
                repository: {
                    pullRequests: {
                        nodes: [
                            {
                                id: 'PR_kwLMN',
                                number: 22,
                                isDraft: false,
                                reviewDecision: 'CHANGES_REQUESTED',
                                mergeable: 'MERGEABLE',
                                commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                // hasNextPage true, but an unresolved thread already
                                // settles threadsResolved=false — no need to paginate further.
                                reviewThreads: {
                                    pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                                    nodes: [{ isResolved: false }, { isResolved: true }],
                                },
                            },
                        ],
                    },
                },
            });

            const readiness = await client.getPullRequestReadiness('repo-1');

            expect(mockGraphql).toHaveBeenCalledTimes(1);
            expect(readiness.records[0]).toMatchObject({ number: 22, threadsResolved: false, staleReview: false });
        });

        // Regression tests for CodeRabbit findings on PR #216 itself: the
        // pagination fix above had its own two correctness gaps.
        it('should treat a missing follow-up connection as not-resolved rather than guessing true', async () => {
            mockGraphql
                .mockResolvedValueOnce({
                    repository: {
                        pullRequests: {
                            nodes: [
                                {
                                    id: 'PR_kwMISSING',
                                    number: 23,
                                    isDraft: false,
                                    reviewDecision: 'CHANGES_REQUESTED',
                                    mergeable: 'MERGEABLE',
                                    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                    reviewThreads: {
                                        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                                        nodes: [{ isResolved: true }],
                                    },
                                },
                            ],
                        },
                    },
                })
                // Follow-up page comes back with no `node` at all (e.g. the
                // PR vanished mid-pagination) -- unexamined threads may
                // still exist, so this must NOT be reported as resolved.
                .mockResolvedValueOnce({ node: null });

            const readiness = await client.getPullRequestReadiness('repo-1');

            expect(readiness.records[0]).toMatchObject({ number: 23, threadsResolved: false, staleReview: false });
        });

        it('should isolate a follow-up pagination failure to one PR, preserving other PRs in the same repo', async () => {
            mockGraphql
                .mockResolvedValueOnce({
                    repository: {
                        pullRequests: {
                            nodes: [
                                {
                                    id: 'PR_kwFAILS',
                                    number: 24,
                                    isDraft: false,
                                    reviewDecision: 'CHANGES_REQUESTED',
                                    mergeable: 'MERGEABLE',
                                    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                    // Needs a follow-up page, which will reject below.
                                    reviewThreads: {
                                        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                                        nodes: [{ isResolved: true }],
                                    },
                                },
                                {
                                    id: 'PR_kwOK',
                                    number: 25,
                                    isDraft: false,
                                    reviewDecision: 'CHANGES_REQUESTED',
                                    mergeable: 'MERGEABLE',
                                    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
                                    reviewThreads: {
                                        pageInfo: { hasNextPage: false, endCursor: null },
                                        nodes: [{ isResolved: true }],
                                    },
                                },
                            ],
                        },
                    },
                })
                .mockRejectedValueOnce(new Error('GraphQL rate limited'));

            const readiness = await client.getPullRequestReadiness('repo-1');

            // PR #24's pagination blew up -- it's conservatively "not stale",
            // but PR #25's own (independent, already-resolved) result must
            // survive rather than the whole repository call throwing/empty.
            expect(readiness.records).toHaveLength(2);
            expect(readiness.records[0]).toMatchObject({ number: 24, threadsResolved: false, staleReview: false });
            expect(readiness.records[1]).toMatchObject({ number: 25, threadsResolved: true, staleReview: true });
        });
    });
});

describe('isStaleReview', () => {
    const base = {
        reviewDecision: 'CHANGES_REQUESTED' as string | null,
        mergeable: 'MERGEABLE',
        ciState: 'SUCCESS' as string | null,
        threadsResolved: true,
    };

    it('is true when changes are requested, every thread is resolved, CI is green, and there are no conflicts', () => {
        expect(isStaleReview(base)).toBe(true);
    });

    it('is false when the review decision is not CHANGES_REQUESTED', () => {
        expect(isStaleReview({ ...base, reviewDecision: 'APPROVED' })).toBe(false);
        expect(isStaleReview({ ...base, reviewDecision: null })).toBe(false);
    });

    it('is false when any thread is still unresolved', () => {
        expect(isStaleReview({ ...base, threadsResolved: false })).toBe(false);
    });

    it('is false when CI has not finished green — pending, failing, or unknown all count as not stale', () => {
        expect(isStaleReview({ ...base, ciState: 'PENDING' })).toBe(false);
        expect(isStaleReview({ ...base, ciState: 'FAILURE' })).toBe(false);
        expect(isStaleReview({ ...base, ciState: null })).toBe(false);
    });

    it('is false when the branch has merge conflicts, even with an otherwise-stale review', () => {
        expect(isStaleReview({ ...base, mergeable: 'CONFLICTING' })).toBe(false);
    });
});

describe('getStaleReviewPrNumbers', () => {
    const record = (overrides: Partial<PullRequestReadinessRecord>): PullRequestReadinessRecord => ({
        number: 1,
        reviewDecision: null,
        mergeable: 'MERGEABLE',
        ciState: 'SUCCESS',
        threadsResolved: true,
        staleReview: false,
        ...overrides,
    });

    it('returns an empty array when no records are stale-reviewed', () => {
        expect(getStaleReviewPrNumbers([record({ number: 5, staleReview: false })])).toEqual([]);
    });

    it('extracts only the stale-reviewed PR numbers, ignoring non-stale records', () => {
        const records = [
            record({ number: 10, staleReview: true }),
            record({ number: 11, staleReview: false }),
            record({ number: 3, staleReview: true }),
        ];
        expect(getStaleReviewPrNumbers(records)).toEqual([3, 10]);
    });

    it('sorts numerically ascending, not by insertion order or string order', () => {
        const records = [
            record({ number: 20, staleReview: true }),
            record({ number: 100, staleReview: true }),
            record({ number: 3, staleReview: true }),
        ];
        // A naive string/lexicographic sort would put 100 before 20 before 3.
        expect(getStaleReviewPrNumbers(records)).toEqual([3, 20, 100]);
    });
});
