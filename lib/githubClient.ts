import { Octokit } from '@octokit/rest';
import { retry } from '@octokit/plugin-retry';
import logger from './log';

// No @octokit/plugin-throttling: its queues live at module level, shared by every
// request in a Worker isolate. Workers cancels a request whose work is resumed
// from another request ("code had hung"), and the plugin also starts GraphQL
// calls at least a second apart. An exhausted quota fails the request, and the
// sync stops with the reset time (lib/rate-limit-headers.ts).
const MyOctokit = Octokit.plugin(retry);

// The retry plugin's default exclusions plus 429: a rate limit must fail at once,
// not after three backed-off retries.
const DO_NOT_RETRY = [400, 401, 403, 404, 410, 422, 429, 451];

// Statuses the sync expects while probing: unchanged (ETag), missing files, and
// features a repo or plan doesn't offer.
const EXPECTED_PROBE_STATUS = / - (304|403|404) /;

export const githubLog = {
    debug: () => {},
    info: () => {},
    warn: (message: string) => logger.warn(message),
    error: (message: string) => {
        if (EXPECTED_PROBE_STATUS.test(message)) logger.debug(message);
        else logger.warn(message);
    },
};

/**
 * Creates and configures an Octokit client instance with the retry plugin
 * @param token - GitHub personal access token
 * @returns Configured Octokit instance
 */
export function createOctokitClient(token: string) {
    return new MyOctokit({ auth: token, log: githubLog, retry: { doNotRetry: DO_NOT_RETRY } });
}
