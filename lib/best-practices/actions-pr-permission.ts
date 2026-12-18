import { Octokit } from '@octokit/rest';
import { BestPractice } from '../best-practices';
import { ACTIONS_PR_PRACTICE, actionsPrHandoff } from '@/lib/visual-docs';

/**
 * Check if "Allow GitHub Actions to create and approve pull requests" is enabled.
 * Returns a BestPractice object or null if the check fails.
 */
export async function checkActionsPrPermission(
    owner: string,
    repo: string,
    octokit: Octokit,
): Promise<BestPractice | null> {
    try {
        const { data } = await octokit.request('GET /repos/{owner}/{repo}/actions/permissions/workflow', { owner, repo });
        const on = (data as { can_approve_pull_request_reviews?: boolean }).can_approve_pull_request_reviews === true;
        return {
            type: ACTIONS_PR_PRACTICE,
            status: on ? 'healthy' : 'missing',
            details: { exists: on, canApprovePullRequestReviews: on, fix: on ? null : actionsPrHandoff(`${owner}/${repo}`) },
        };
    } catch {
        return null;
    }
}