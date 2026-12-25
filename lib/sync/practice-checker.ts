import { GitHubClient, RepoMetadata } from '../github';
import { checkBestPractices } from '../best-practices';
import { checkCommunityStandards } from '../community-standards';
import { getOrgGithubFallbackFiles } from './repo-metadata';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepoPractices(repo: RepoMetadata, github: GitHubClient, db: any): Promise<number> {
    const owner = repo.fullName.split('/')[0];
    const repoId = await findRepoId(repo, db);
    let partialSteps = 0;

    let fileList: string[] = [];
    try {
        fileList = await github.getRepoFileList(repo.name, owner);
    } catch (e) {
        console.warn('Failed to fetch file list for %s', repo.fullName, e);
    }

    // Best Practices Detection
    try {
        const readmeContent = await github.getFileContent(repo.name, 'README.md', owner);
        const bestPracticesResult = await checkBestPractices(owner, repo.name, github.getOctokit(), fileList, readmeContent || undefined);

        await db.transaction([
            db`DELETE FROM best_practices WHERE repo_id = ${repoId}`,
            ...bestPracticesResult.practices.map((practice) => db`
                INSERT INTO best_practices (repo_id, practice_type, status, details, last_checked)
                VALUES (${repoId}, ${practice.type}, ${practice.status}, ${JSON.stringify(practice.details)}, NOW())
            `),
        ]);
    } catch (e) {
        console.warn('Failed to check best practices for %s', repo.fullName, e);
        partialSteps++;
    }

    // Community Standards Detection
    try {
        const fallbackFiles = await getOrgGithubFallbackFiles(github, owner);
        const communityStandardsResult = checkCommunityStandards(fileList, {
            fallbackFiles,
            fallbackRepo: `${owner}/.github`,
        });

        await db.transaction([
            db`DELETE FROM community_standards WHERE repo_id = ${repoId}`,
            ...communityStandardsResult.standards.map((standard) => db`
                INSERT INTO community_standards (repo_id, standard_type, status, details, last_checked)
                VALUES (${repoId}, ${standard.type}, ${standard.status}, ${JSON.stringify(standard.details)}, NOW())
            `),
        ]);
    } catch (e) {
        console.warn('Failed to check community standards for %s', repo.fullName, e);
        partialSteps++;
    }

    return partialSteps;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findRepoId(repo: RepoMetadata, db: any): Promise<string> {
    const rows = await db`SELECT id FROM repos WHERE full_name = ${repo.fullName}`;
    if (!rows[0]) throw new Error('Repo row missing; run the metrics step first');
    return rows[0].id;
}