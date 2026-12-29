// Stale ("zombie") branches that may be deleted on GitHub. The list is read live
// with the caller's own token, both to show it and again right before deleting,
// so a request can never delete a branch that is not stale at that moment.
import type { Octokit } from '@octokit/rest';
import { getZombieBranches } from '@/lib/github/repos';
import type { BranchDeletion, StaleBranch } from '@/types/repo';

export async function listStaleBranches(octokit: Octokit, owner: string, repo: string): Promise<StaleBranch[]> {
    const [stale, info, protectedBranches, openPulls] = await Promise.all([
        getZombieBranches(octokit, owner, repo, undefined, true),
        octokit.repos.get({ owner, repo }),
        octokit.paginate(octokit.repos.listBranches, { owner, repo, protected: true, per_page: 100 }),
        octokit.paginate(octokit.pulls.list, { owner, repo, state: 'open', per_page: 100 }),
    ]);
    const defaultBranch = info.data.default_branch;
    const protectedNames = new Set(protectedBranches.map((b) => b.name));
    const fullName = `${owner}/${repo}`.toLowerCase();
    // Deleting either end of an open pull request closes it.
    const inPulls = new Set<string>();
    for (const pull of openPulls) {
        inPulls.add(pull.base.ref);
        if (pull.head.repo?.full_name.toLowerCase() === fullName) inPulls.add(pull.head.ref);
    }

    return stale
        .filter((b) => b.name !== defaultBranch)
        .map((b) => ({
            ...b,
            blocked: protectedNames.has(b.name) ? 'protected' : inPulls.has(b.name) ? 'has an open pull request' : null,
        }));
}

export async function deleteStaleBranches(
    octokit: Octokit,
    owner: string,
    repo: string,
    names: string[]
): Promise<BranchDeletion[]> {
    const current = new Map((await listStaleBranches(octokit, owner, repo)).map((b) => [b.name, b]));
    // A fork's branch can be the head of a pull request in its parent, which
    // the fork's own pull list does not show.
    const { data: info } = await octokit.repos.get({ owner, repo });
    const parent = info.parent;
    const results: BranchDeletion[] = [];
    for (const name of names) {
        const branch = current.get(name);
        if (!branch || branch.blocked) {
            results.push({ name, deleted: false, error: branch?.blocked ?? 'not a stale branch' });
            continue;
        }
        try {
            if (parent) {
                const upstream = await octokit.pulls.list({
                    owner: parent.owner.login,
                    repo: parent.name,
                    head: `${owner}:${name}`,
                    state: 'open',
                    per_page: 1,
                });
                if (upstream.data.length > 0) {
                    results.push({ name, deleted: false, error: 'has an open pull request in the parent repository' });
                    continue;
                }
            }
            const ref = `heads/${name}`;
            const { data } = await octokit.git.getRef({ owner, repo, ref });
            await octokit.git.deleteRef({ owner, repo, ref });
            results.push({ name, deleted: true, sha: data.object.sha });
        } catch (error) {
            results.push({ name, deleted: false, error: (error as Error).message || 'GitHub refused' });
        }
    }
    return results;
}
