import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GitHubClient } from './github';
import { githubCache } from './github-cache';
import {
    mockGetRepo,
    mockGetContent,
    mockListContributors,
    mockGetCommitActivityStats,
    mockPullsList,
    mockActionsListWorkflowRunsForRepo,
    mockRequest,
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

    it('should return workflow run status and fallback on errors', async () => {
        mockActionsListWorkflowRunsForRepo.mockResolvedValueOnce({
            data: {
                workflow_runs: [
                    {
                        conclusion: 'success',
                        updated_at: '2024-01-01T00:00:00Z',
                        created_at: '2023-12-31T00:00:00Z',
                        name: 'CI',
                    },
                ],
            },
        });

        mockActionsListWorkflowRunsForRepo.mockResolvedValueOnce({ data: { workflow_runs: [] } });
        mockActionsListWorkflowRunsForRepo.mockRejectedValueOnce(new Error('network'));

        await expect(client.getWorkflowRuns('repo-1')).resolves.toEqual({
            status: 'passing',
            lastRun: '2024-01-01T00:00:00Z',
            workflowName: 'CI',
        });
        await expect(client.getWorkflowRuns('repo-1')).resolves.toEqual({
            status: 'unknown',
            lastRun: null,
            workflowName: null,
        });
        await expect(client.getWorkflowRuns('repo-1')).resolves.toEqual({
            status: 'unknown',
            lastRun: null,
            workflowName: null,
        });
    });

    it('should return vulnerability alert totals', async () => {
        mockRequest.mockResolvedValueOnce({
            data: [
                { security_advisory: { severity: 'critical' } },
                { security_advisory: { severity: 'high' } },
                { security_advisory: { severity: 'high' } },
            ],
        });
        mockRequest.mockRejectedValueOnce(new Error('forbidden'));

        await expect(client.getVulnerabilityAlerts('repo-1')).resolves.toEqual({ total: 3, critical: 1, high: 2 });
        await expect(client.getVulnerabilityAlerts('repo-1')).resolves.toEqual({ total: 0, critical: 0, high: 0 });
    });

    it('should compute contributor stats and fallback on errors', async () => {
        mockListContributors.mockResolvedValueOnce({
            data: [
                { contributions: 80 },
                { contributions: 15 },
                { contributions: 5 },
            ],
        });
        mockGetCommitActivityStats.mockResolvedValueOnce({
            data: Array.from({ length: 12 }).map(() => ({ total: 6 })),
        });

        mockListContributors.mockRejectedValueOnce(new Error('denied'));

        await expect(client.getContributorStats('repo-1')).resolves.toEqual({
            contributorCount: 3,
            commitFrequency: 6,
            busFactor: 1,
        });
        await expect(client.getContributorStats('repo-1')).resolves.toEqual({
            contributorCount: 0,
            commitFrequency: 0,
            busFactor: 0,
        });
    });

    it('should compute pull request merge-time stats and fallback', async () => {
        mockPullsList.mockResolvedValueOnce({
            data: [
                {
                    created_at: '2024-01-01T00:00:00Z',
                    merged_at: '2024-01-01T10:00:00Z',
                    updated_at: '2024-01-01T10:00:00Z',
                },
                {
                    created_at: '2024-01-01T00:00:00Z',
                    merged_at: null,
                    updated_at: '2024-01-01T03:00:00Z',
                },
            ],
            headers: { etag: '"prs123"' },
            status: 200,
            url: '',
        });
        mockPullsList.mockResolvedValueOnce({ data: [] });
        mockPullsList.mockRejectedValueOnce(new Error('broken'));

        await expect(client.getPullRequestStats('repo-1')).resolves.toEqual({ avgMergeTimeHours: 10 });
        await expect(client.getPullRequestStats('repo-1')).resolves.toEqual({ avgMergeTimeHours: 0 });
        await expect(client.getPullRequestStats('repo-1')).resolves.toEqual({ avgMergeTimeHours: 0 });
    });

    it('should fetch security configuration details', async () => {
        mockGetContent.mockResolvedValueOnce({ data: { type: 'file' } });
        mockGetRepo.mockResolvedValueOnce({
            data: {
                security_and_analysis: {
                    private_vulnerability_reporting: { status: 'enabled' },
                },
            },
        });

        mockRequest.mockImplementation(async (route: string) => {
            if (route.includes('/security-advisories')) {
                return { data: [{ ghsa_id: 'GHSA-1234' }] };
            }
            if (route.includes('/dependabot/alerts')) {
                return { data: [{ id: 1 }] };
            }
            if (route.includes('/code-scanning/alerts')) {
                return { data: [{ id: 1 }, { id: 2 }] };
            }
            if (route.includes('/secret-scanning/alerts')) {
                return { data: [{ id: 1 }, { id: 2 }, { id: 3 }] };
            }
            return { data: [] };
        });

        await expect(client.getSecurityConfig('repo-1')).resolves.toEqual({
            hasSecurityPolicy: true,
            hasSecurityAdvisories: true,
            privateVulnerabilityReportingEnabled: true,
            dependabotAlertsEnabled: true,
            dependabotAlertCount: 1,
            codeScanningEnabled: true,
            codeScanningAlertCount: 2,
            secretScanningEnabled: true,
            secretScanningAlertCount: 3,
        });
    });

    it('should return hasSecurityAdvisories false for empty advisory list', async (): Promise<void> => {
        mockGetContent.mockResolvedValueOnce({ data: { type: 'file' } });
        mockGetRepo.mockResolvedValueOnce({ data: {} });

        mockRequest.mockImplementation(async (route: string): Promise<{ data: unknown[] }> => {
            if (route.includes('/security-advisories')) return { data: [] };
            if (route.includes('/dependabot/alerts')) return { data: [] };
            if (route.includes('/code-scanning/alerts')) return { data: [] };
            if (route.includes('/secret-scanning/alerts')) return { data: [] };
            return { data: [] };
        });

        const result = await client.getSecurityConfig('repo-1');
        expect(result.hasSecurityAdvisories).toBe(false);
        expect(result.privateVulnerabilityReportingEnabled).toBe(null);
    });

    it('maps explicit disabled private vulnerability reporting to false', async () => {
        mockGetContent.mockResolvedValueOnce({ data: { type: 'file' } });
        mockGetRepo.mockResolvedValueOnce({
            data: {
                security_and_analysis: {
                    private_vulnerability_reporting: { status: 'disabled' },
                },
            },
        });
        mockRequest.mockResolvedValue({ data: [] });

        await expect(client.getSecurityConfig('repo-1')).resolves.toMatchObject({
            privateVulnerabilityReportingEnabled: false,
        });
    });

    it('maps 404 to confirmed false and other unreadable controls to unknown', async () => {
        const notFound = Object.assign(new Error('not found'), { status: 404 });
        const forbidden = Object.assign(new Error('forbidden'), { status: 403 });
        const unavailable = new Error('network unavailable');

        mockGetContent.mockRejectedValueOnce(forbidden).mockRejectedValueOnce(notFound);
        mockGetRepo.mockRejectedValueOnce(forbidden);
        mockRequest.mockImplementation(async (route: string) => {
            if (route.includes('/security-advisories')) throw notFound;
            if (route.includes('/dependabot/alerts')) throw forbidden;
            if (route.includes('/code-scanning/alerts')) throw notFound;
            if (route.includes('/secret-scanning/alerts')) throw unavailable;
            return { data: [] };
        });

        await expect(client.getSecurityConfig('repo-1')).resolves.toEqual({
            hasSecurityPolicy: null,
            hasSecurityAdvisories: false,
            privateVulnerabilityReportingEnabled: null,
            dependabotAlertsEnabled: null,
            dependabotAlertCount: 0,
            codeScanningEnabled: false,
            codeScanningAlertCount: 0,
            secretScanningEnabled: null,
            secretScanningAlertCount: 0,
        });
    });

    it('marks the security policy absent only when both paths return 404', async () => {
        const notFound = Object.assign(new Error('not found'), { status: 404 });
        mockGetContent.mockRejectedValue(notFound);
        mockGetRepo.mockResolvedValueOnce({ data: { security_and_analysis: {} } });
        mockRequest.mockResolvedValue({ data: [] });

        await expect(client.getSecurityConfig('repo-1')).resolves.toMatchObject({
            hasSecurityPolicy: false,
        });
    });

    it('should preserve unknown for unreadable security controls', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        mockGetContent.mockRejectedValue(new Error('unreadable'));
        mockRequest.mockRejectedValue(new Error('unreadable'));
        mockGetRepo.mockRejectedValue(new Error('unreadable'));

        await expect(client.getSecurityConfig('repo-1')).resolves.toEqual({
            hasSecurityPolicy: null,
            hasSecurityAdvisories: null,
            privateVulnerabilityReportingEnabled: null,
            dependabotAlertsEnabled: null,
            dependabotAlertCount: 0,
            codeScanningEnabled: null,
            codeScanningAlertCount: 0,
            secretScanningEnabled: null,
            secretScanningAlertCount: 0,
        });

        errorSpy.mockRestore();
    });
});
