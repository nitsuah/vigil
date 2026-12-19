import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Octokit } from '@octokit/rest';

// Mock the logger module before importing contributors
vi.mock('@/lib/log', () => {
    const debug = vi.fn();
    const info = vi.fn();
    const warn = vi.fn();
    const error = vi.fn();
    return {
        default: { debug, info, warn, error },
        debug,
        info,
        warn,
        error,
    };
});

let mockedLogger: {
    debug: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
};

beforeEach(async () => {
    vi.clearAllMocks();
    const logModule = await import('@/lib/log');
    mockedLogger = logModule.default as typeof mockedLogger;
});

afterEach(() => {
    vi.resetModules();
});

function makeMockOctokit() {
    return {
        repos: {
            listContributors: vi.fn(),
            getCommitActivityStats: vi.fn(),
        },
    };
}

describe('getContributorStats', () => {
    it('returns contributor stats with bus factor for 3 contributors', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [
                { contributions: 100 },
                { contributions: 50 },
                { contributions: 25 },
            ],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 200,
            data: Array.from({ length: 12 }, (_, i) => ({
                total: [10, 20, 15, 10, 5, 0, 0, 0, 0, 0, 0, 0][i],
            })),
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 3, commitFrequency: 5.0, busFactor: 2 });
    });

    it('returns capped at 100 contributors with warning', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [
                { contributions: 10000 },
                ...Array.from({ length: 99 }, () => ({ contributions: 0 })),
            ],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 200,
            data: [],
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 100, commitFrequency: 0, busFactor: 1 });
        expect(mockedLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('capped at 100')
        );
    });

    it('returns null commitFrequency with warning when status 202', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [
                { contributions: 60 },
                { contributions: 40 },
            ],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 202,
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 2, commitFrequency: null, busFactor: 2 });
        expect(mockedLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('still being generated')
        );
    });

    it('returns zero contributors with commit frequency from activity', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 200,
            data: Array.from({ length: 4 }, () => ({ total: 5 })),
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 0, commitFrequency: 5.0, busFactor: 0 });
    });

    it('returns zeros on network error with warning', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [{ contributions: 100 }],
        });
        mockOctokit.repos.getCommitActivityStats.mockRejectedValue(new Error('network'));

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 0, commitFrequency: 0, busFactor: 0 });
        expect(mockedLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Failed to fetch contributor stats'),
            expect.any(Error)
        );
    });

    it('returns bus factor 3 for 4 contributors with zero activity', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [
                { contributions: 40 },
                { contributions: 30 },
                { contributions: 20 },
                { contributions: 10 },
            ],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 200,
            data: Array.from({ length: 12 }, () => ({ total: 0 })),
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 4, commitFrequency: 0.0, busFactor: 3 });
    });

    it('returns bus factor 1 when contributions are zero', async () => {
        const { getContributorStats } = await import('@/lib/github/contributors');
        const mockOctokit = makeMockOctokit();

        mockOctokit.repos.listContributors.mockResolvedValue({
            data: [
                { contributions: 0 },
                { contributions: 0 },
            ],
        });
        mockOctokit.repos.getCommitActivityStats.mockResolvedValue({
            status: 200,
            data: [{ total: 10 }],
        });

        const result = await getContributorStats(mockOctokit as unknown as Octokit, 'owner', 'repo');
        expect(result).toEqual({ contributorCount: 2, commitFrequency: 10.0, busFactor: 1 });
    });
});