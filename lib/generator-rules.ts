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

/**
 * Why a doc or standard must not be generated, or null if it may be. FEATURES
 * and METRICS only have placeholder templates, and a license is a legal choice
 * the owner has to ask for by itself.
 */
export function docSkipReason(type: string, { includeLicense = false } = {}): string | null {
  if (type === 'features' || type === 'metrics') {
    return 'only a placeholder template exists; write it from the project\'s real data';
  }
  if (type === 'license' && !includeLicense) {
    return 'choosing a license is up to you; add it with its own Fix button';
  }
  return null;
}

/** The workflow a deploy badge may point at, or null when the repo has none. */
export function deployWorkflow(workflowFiles: string[]): string | null {
  const yaml = workflowFiles.filter((f) => /\.ya?ml$/i.test(f));
  const preferred = ['deploy', 'cd', 'production'];
  for (const name of preferred) {
    const found = yaml.find((f) => f.toLowerCase().replace(/\.ya?ml$/, '') === name);
    if (found) return found;
  }
  return yaml.find((f) => /deploy|release|publish|pages/i.test(f)) ?? null;
}

/** README with a deploy badge under its title, or null if it already has one. */
export function addDeployBadge(readme: string, owner: string, repo: string, workflow: string): string | null {
  const base = `https://github.com/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflow)}`;
  if (readme.includes(`${base}/badge.svg`)) return null;
  const lines = readme.split('\n');
  const heading = lines.findIndex((l) => l.trim().startsWith('#'));
  let index = (heading >= 0 ? heading : lines.findIndex((l) => l.trim() !== '')) + 1;
  if (heading >= 0) {
    while (index < lines.length && (lines[index].trim() === '' || lines[index].trim().startsWith('**TL;DR'))) index++;
  }
  lines.splice(index, 0, '', '<!-- Deployment Status -->', `[![Deploy Status](${base}/badge.svg)](${base})`, '');
  return lines.join('\n');
}
