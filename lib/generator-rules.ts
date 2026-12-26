/**
 * Pure rules for what the Fix All generators write into a repository.
 */

interface TagsApi {
  repos: {
    listTags(args: { owner: string; repo: string; per_page: number }): Promise<{ data: unknown[] }>;
  };
}

/** False when the repo has no tags or they cannot be listed. */
export async function repoHasTags(octokit: TagsApi, owner: string, repo: string): Promise<boolean> {
  try {
    const { data } = await octokit.repos.listTags({ owner, repo, per_page: 1 });
    return data.length > 0;
  } catch {
    return false;
  }
}

/** Fills the CHANGELOG template; without tags it keeps only the Unreleased section. */
export function renderChangelog(
  template: string,
  { owner, repo, hasTags }: { owner: string; repo: string; hasTags: boolean }
): string {
  const text = hasTags ? template : template.replace(/\s*\n## \[0\.1\.0\][\s\S]*$/, '\n');
  return text.replaceAll('YOUR_USERNAME/YOUR_REPO', `${owner}/${repo}`);
}
