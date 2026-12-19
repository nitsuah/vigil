import { GitHubClient, RepoMetadata } from './github';
import { HEALTH_STEPS, type HealthStep } from './sync-batch';
import { syncRepoMetadata } from './sync/repo-metadata';
import { syncRepoStats } from './sync/metrics-collector';
import { syncRepoContent } from './sync/doc-syncer';
import { syncRepoPractices } from './sync/practice-checker';
import { syncRepoHealthScore } from './sync/health-scorer';

// PostgreSQL NUMERIC columns reject Infinity/-Infinity; return null for any non-finite value.
function finiteOrNull(n: number | null | undefined): number | null {
    return n != null && Number.isFinite(n) ? n : null;
}

/**
 * Outcome of a detailed sync. `partialSteps` counts the non-fatal steps
 * (best practices, community standards, health score) that failed; the sync
 * itself still completes. Only a count: no error text or repo names.
 */
export type SyncRepoResult = { partialSteps: number };

/**
 * Full health sync of one repo. With `step`, runs only that part, so that each
 * part fits in one Workers invocation; without it, runs them all in order.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepo(repo: RepoMetadata, github: GitHubClient, db: any, step?: HealthStep): Promise<SyncRepoResult> {
    let partialSteps = 0;
    for (const current of step ? [step] : HEALTH_STEPS) {
        if (current === 'metrics') await syncRepoStats(repo, github, db);
        else if (current === 'docs') await syncRepoContent(repo, github, db);
        else if (current === 'practices') partialSteps += await syncRepoPractices(repo, github, db);
    }
    // Health score is calculated after practices step completes
    if (!step || step === 'practices') {
        partialSteps += await syncRepoHealthScore(repo, db);
    }
    return { partialSteps };
}

// Re-export syncRepoMetadata for external use
export { syncRepoMetadata } from './sync/repo-metadata';

// Wrapper function to sync a single repo by name
export async function syncSingleRepo(github: GitHubClient, repoName: string) {
    const { getNeonClient } = await import('./db');
    const db = getNeonClient();

    // Get the repo metadata from GitHub
    const repos = await github.listRepos();
    const repo = repos.find((r: RepoMetadata) => r.name === repoName);

    if (!repo) {
        throw new Error(`Repository ${repoName} not found in user's repos`);
    }

    await syncRepo(repo, github, db);
}