import { GitHubClient, RepoMetadata } from '../github';
import { ensureSchema } from '../db';

const ORG_GITHUB_FALLBACK_CACHE = new Map<string, { files: string[]; expiresAt: number }>();
const FALLBACK_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export async function getOrgGithubFallbackFiles(github: GitHubClient, owner: string): Promise<string[]> {
    const cached = ORG_GITHUB_FALLBACK_CACHE.get(owner);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.files;
    }

    const files = await github.getRepoFileList('.github', owner);
    ORG_GITHUB_FALLBACK_CACHE.set(owner, { files, expiresAt: Date.now() + FALLBACK_CACHE_TTL_MS });
    return files;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepoMetadata(repo: RepoMetadata, db: any) {
    await ensureSchema(db);

    const lastCommitDate = repo.pushedAt; // Approximation

    await db`
        INSERT INTO repos (
            name, full_name, description, language, stars, forks, open_issues, url, homepage, topics,
            last_synced, updated_at, last_commit_date, is_archived, private_repo, visibility_verified
        )
        VALUES (
            ${repo.name}, ${repo.fullName}, ${repo.description}, ${repo.language}, ${repo.stars},
            ${repo.forks}, ${repo.openIssues}, ${repo.url}, ${repo.homepage}, ${repo.topics},
            NOW(), NOW(), ${lastCommitDate}, ${repo.archived}, ${repo.isPrivate}, TRUE
        )
        ON CONFLICT (full_name) DO UPDATE SET
          description = EXCLUDED.description,
          language = EXCLUDED.language,
          stars = EXCLUDED.stars,
          forks = EXCLUDED.forks,
          open_issues = EXCLUDED.open_issues,
          url = EXCLUDED.url,
          homepage = EXCLUDED.homepage,
          topics = EXCLUDED.topics,
          last_synced = NOW(),
          updated_at = NOW(),
          last_commit_date = EXCLUDED.last_commit_date,
          is_archived = EXCLUDED.is_archived,
          private_repo = EXCLUDED.private_repo,
          visibility_verified = TRUE
    `;
}