import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// Mock the logger module before importing githubClient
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

describe('githubLog.error wrapper', () => {
    it('calls debug for 304 status messages', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'GET /repos/owner/repo/contents/file - 304 ';

        githubLog.error(message);

        expect(mockedLogger.debug).toHaveBeenCalledWith(message);
        expect(mockedLogger.warn).not.toHaveBeenCalled();
    });

    it('calls debug for 403 status messages', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'GET /repos/owner/repo/contents/file - 403 ';

        githubLog.error(message);

        expect(mockedLogger.debug).toHaveBeenCalledWith(message);
        expect(mockedLogger.warn).not.toHaveBeenCalled();
    });

    it('calls debug for 404 status messages', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'GET /repos/owner/repo/contents/file - 404 ';

        githubLog.error(message);

        expect(mockedLogger.debug).toHaveBeenCalledWith(message);
        expect(mockedLogger.warn).not.toHaveBeenCalled();
    });

    it('calls warn for unexpected status (500) and not debug', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'GET /repos/owner/repo/contents/file - 500 ';

        githubLog.error(message);

        expect(mockedLogger.warn).toHaveBeenCalledWith(message);
        expect(mockedLogger.debug).not.toHaveBeenCalled();
    });

    it('calls warn for other unexpected status (422) and not debug', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'POST /repos/owner/repo/hooks - 422 ';

        githubLog.error(message);

        expect(mockedLogger.warn).toHaveBeenCalledWith(message);
        expect(mockedLogger.debug).not.toHaveBeenCalled();
    });

    it('calls warn for message without status marker', async () => {
        const { githubLog } = await import('@/lib/githubClient');
        const message = 'Some generic error message';

        githubLog.error(message);

        expect(mockedLogger.warn).toHaveBeenCalledWith(message);
        expect(mockedLogger.debug).not.toHaveBeenCalled();
    });
});