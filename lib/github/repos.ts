import type { Octokit } from '@octokit/rest';
import { githubCache } from '@/lib/github-cache';
import logger from '@/lib/log';
import type { RepoMetadata, BranchInfo } from './types';

interface RepoDataInput {
  name: string;
  full_name: string;
  description: string | null | undefined;
  language: string | null | undefined;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  default_branch: string;
  html_url: string;
  homepage: string | null | undefined;
  topics?: string[];
  created_at: string | null | undefined;
  updated_at: string | null | undefined;
  pushed_at: string | null | undefined;
  fork: boolean;
  archived: boolean;
  private: boolean;
}

function mapRepo(data: RepoDataInput): RepoMetadata {
  return {
    name: data.name,
    fullName: data.full_name,
    description: data.description ?? null,
    language: data.language ?? null,
    stars: data.stargazers_count,
    forks: data.forks_count,
    openIssues: data.open_issues_count,
    defaultBranch: data.default_branch,
    url: data.html_url,
    homepage: data.homepage ?? null,
    topics: data.topics || [],
    createdAt: data.created_at || new Date().toISOString(),
    updatedAt: data.updated_at || new Date().toISOString(),
    pushedAt: data.pushed_at || new Date().toISOString(),
    isFork: data.fork || false,
    archived: data.archived || false,
    isPrivate: data.private || false,
  };
}

export async function listRepos(octokit: Octokit, since?: string): Promise<RepoMetadata[]> {
  const cacheKey = since ? `repos:list:since:${since}` : 'repos:list';
  const cached = githubCache.get(cacheKey);
  const headers: Record<string, string> = {};
  if (cached?.etag) headers['If-None-Match'] = cached.etag;

  try {
    const { data, headers: responseHeaders } = await octokit.repos.listForAuthenticatedUser({
      sort: 'updated',
      per_page: 100,
      headers,
      ...(since && { since }),
    });

    const repos = data.map(mapRepo);

    const etag = responseHeaders.etag;
    if (etag) githubCache.set(cacheKey, repos, etag);
    return repos;
  } catch (error: unknown) {
    const err = error as { status?: number };
    if (err.status === 304 && cached) {
      logger.debug('[GitHub] Using cached repo list');
      return cached.data as RepoMetadata[];
    }
    throw error;
  }
}

export async function getRepo(octokit: Octokit, owner: string, repo: string): Promise<RepoMetadata> {
  const { data } = await octokit.repos.get({ owner, repo });
  return mapRepo(data);
}

export async function getFileContent(
  octokit: Octokit,
  owner: string,
  repo: string,
  path: string
): Promise<string | null> {
  const cacheKey = `file:${owner}/${repo}/${path}`;
  try {
    const cached = githubCache.get(cacheKey);
    const headers: Record<string, string> = {};
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    const { data, headers: responseHeaders } = await octokit.repos.getContent({
      owner,
      repo,
      path,
      headers,
    });

    if ('content' in data && data.type === 'file') {
      if ('encoding' in data && data.encoding === 'none') {
        return null; // File too large to fetch via contents API
      }
      const content = Buffer.from(data.content, 'base64').toString('utf-8');
      const etag = responseHeaders.etag;
      if (etag) githubCache.set(cacheKey, content, etag);
      return content;
    }
    return null;
  } catch (error: unknown) {
    const err = error as { status?: number };
    if (err.status === 304) {
      const cached = githubCache.get(cacheKey);
      if (cached) {
        logger.debug(`[GitHub] Using cached file: ${owner}/${repo}/${path}`);
        return cached.data as string;
      }
    }
    if (err.status === 404) return null;
    throw error;
  }
}

const FILES_PER_QUERY = 50;

/**
 * Text of many default-branch files, FILES_PER_QUERY per GraphQL request. A
 * path that doesn't exist (or is binary) maps to null. Request errors throw, so
 * callers can't mistake an unreachable file for a missing one. GitHub cuts very
 * large files short: that throws too for paths in `mustBeComplete` (all of them
 * by default); other paths keep the partial text.
 */
export async function getFileContents(
  octokit: Octokit,
  owner: string,
  repo: string,
  paths: string[],
  mustBeComplete: readonly string[] = paths
): Promise<Map<string, string | null>> {
  const contents = new Map<string, string | null>();
  for (let start = 0; start < paths.length; start += FILES_PER_QUERY) {
    const chunk = paths.slice(start, start + FILES_PER_QUERY);
    // Paths come from the repo's own tree, so they travel as variables, never in the query text.
    const declarations = chunk.map((_, i) => `$e${i}: String!`).join(', ');
    const fields = chunk.map((_, i) => `f${i}: object(expression: $e${i}) { ... on Blob { text isTruncated } }`).join('\n');
    const variables = Object.fromEntries(chunk.map((path, i) => [`e${i}`, `HEAD:${path}`]));
    const result = await octokit.graphql<{ repository: Record<string, { text?: string | null; isTruncated?: boolean } | null> | null }>(
      `query($owner: String!, $repo: String!, ${declarations}) {
        repository(owner: $owner, name: $repo) {
          ${fields}
        }
      }`,
      { owner, repo, ...variables }
    );
    if (!result.repository) throw new Error('Repository contents unavailable');
    chunk.forEach((path, i) => {
      const blob = result.repository?.[`f${i}`];
      if (blob?.isTruncated && mustBeComplete.includes(path)) throw new Error(`GitHub truncated ${path}`);
      contents.set(path, blob?.text ?? null);
    });
  }
  return contents;
}

export async function getBranches(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<BranchInfo[]> {
  const cacheKey = `branches:${owner}/${repo}`;
  const cached = githubCache.get(cacheKey);
  const headers: Record<string, string> = {};
  if (cached?.etag) headers['If-None-Match'] = cached.etag;

  try {
    const { data, headers: responseHeaders } = await octokit.repos.listBranches({
      owner,
      repo,
      per_page: 100,
      headers,
    });
    const etag = responseHeaders.etag ? String(responseHeaders.etag) : undefined;
    const branches = data.map((branch) => ({ name: branch.name, protected: branch.protected }));
    if (etag) githubCache.set(cacheKey, branches, etag);
    return branches;
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      'status' in error &&
      (error as { status?: number }).status === 304 &&
      cached
    )
      return cached.data as BranchInfo[];
    throw error;
  }
}

export interface ZombieBranch {
  name: string;
  lastCommitDate: string | null;
  /** Days since the branch's last commit. */
  daysInactive: number | null;
}

interface RefsPage {
  repository: {
    refs: {
      nodes: Array<{
        name: string;
        target: { committedDate: string | null } | null;
      }>;
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    } | null;
  } | null;
}

// GitHub can't order branch refs by commit date, so stale branches can be on any
// page. Pages are capped to keep one sync step within its subrequest budget.
export const MAX_REFS_PAGES = 3;

/**
 * Fetch branches with their latest commit dates via GraphQL so stale
 * long-lived branches can be surfaced. Returns branches sorted by most
 * recently committed first.
 */
export async function getZombieBranches(
  octokit: Octokit,
  owner: string,
  repo: string,
  staleAfterDays = 30
): Promise<ZombieBranch[]> {
  try {
    const nodes: Array<{ name: string; target: { committedDate: string | null } | null }> = [];
    let cursor: string | null = null;
    let hasNextPage = true;
    let pages = 0;

    while (hasNextPage && pages < MAX_REFS_PAGES) {
      pages++;
      const result: RefsPage = await octokit.graphql<RefsPage>(
        `query($owner: String!, $repo: String!, $cursor: String) {
          repository(owner: $owner, name: $repo) {
            refs(refPrefix: "refs/heads/", first: 100, after: $cursor) {
              nodes {
                name
                target {
                  ... on Commit {
                    committedDate
                  }
                }
              }
              pageInfo { hasNextPage endCursor }
            }
          }
        }`,
        { owner, repo, cursor }
      );

      const refs = result.repository?.refs;
      if (!refs) break;
      nodes.push(...refs.nodes);
      hasNextPage = refs.pageInfo.hasNextPage;
      cursor = refs.pageInfo.endCursor;
    }

    if (hasNextPage) logger.warn(`[GitHub] Zombie-branch scan capped at ${MAX_REFS_PAGES} pages for ${owner}/${repo}`);

    const now = Date.now();
    const branches: ZombieBranch[] = nodes.map((node) => {
      const lastCommitDate = node.target?.committedDate ?? null;
      const daysInactive = lastCommitDate
        ? Math.floor((now - new Date(lastCommitDate).getTime()) / 86400000)
        : null;
      return { name: node.name, lastCommitDate, daysInactive };
    });

    // Only branches that have gone stale (excluding the default branch —
    // callers filter that out since it's the active trunk).
    return branches.filter((b) => b.daysInactive !== null && b.daysInactive >= staleAfterDays);
  } catch (error) {
    logger.warn(`[GitHub] Failed to fetch zombie branches for ${owner}/${repo}:`, error);
    return [];
  }
}

export async function getFileLastModified(
  octokit: Octokit,
  owner: string,
  repo: string,
  path: string
): Promise<string | null> {
  try {
    const { data } = await octokit.repos.listCommits({ owner, repo, path, per_page: 1 });
    if (data.length > 0 && data[0].commit.committer?.date) {
      return data[0].commit.committer.date;
    }
    return null;
  } catch {
    return null;
  }
}

export interface RepoFileTree {
  paths: string[];
  /** GitHub caps recursive trees; a truncated list can't prove a file is absent. */
  truncated: boolean;
}

/**
 * Every file path in the default branch, from one recursive tree request.
 * ETag-cached: an unchanged repo answers 304, which doesn't count against the
 * rate limit.
 */
export async function getRepoFileTree(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<RepoFileTree> {
  const cacheKey = `tree:${owner}/${repo}`;
  const cached = githubCache.get(cacheKey);
  try {
    const { data, headers } = await octokit.git.getTree({
      owner, repo, tree_sha: 'HEAD', recursive: '1',
      headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
    });
    const tree: RepoFileTree = {
      paths: data.tree.filter((item) => item.type === 'blob' && item.path).map((item) => item.path as string),
      truncated: !!data.truncated,
    };
    if (tree.truncated) {
      logger.warn(`[getRepoFileTree] Tree for ${owner}/${repo} is truncated — file list is incomplete`);
    }
    if (headers?.etag) githubCache.set(cacheKey, tree, headers.etag);
    return tree;
  } catch (error: unknown) {
    if ((error as { status?: number }).status === 304 && cached) return cached.data as RepoFileTree;
    throw error;
  }
}

export async function getRepoFileList(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<string[]> {
  return (await getRepoFileTree(octokit, owner, repo)).paths;
}

export async function getLanguageStats(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<Record<string, number>> {
  try {
    const { data } = await octokit.repos.listLanguages({ owner, repo });
    return data;
  } catch (error) {
    logger.warn(`[GitHub] Failed to fetch language stats for ${owner}/${repo}:`, error);
    return {};
  }
}

export async function getWorkflowRuns(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<{ status: string; lastRun: string | null; workflowName: string | null }> {
  try {
    const { data } = await octokit.actions.listWorkflowRunsForRepo({
      owner,
      repo,
      per_page: 1,
      status: 'completed',
    });
    if (data.workflow_runs.length === 0) {
      return { status: 'unknown', lastRun: null, workflowName: null };
    }
    const latestRun = data.workflow_runs[0];
    const conclusion = latestRun.conclusion;
    const neutralConclusions = ['cancelled', 'skipped', 'neutral', 'timed_out', 'action_required'];
    const status = conclusion === 'success'
      ? 'passing'
      : neutralConclusions.includes(conclusion || '')
        ? 'unknown'
        : 'failing';
    return {
      status,
      lastRun: latestRun.updated_at || latestRun.created_at,
      workflowName: latestRun.name || null,
    };
  } catch (error) {
    logger.warn(`[GitHub] Failed to fetch workflow runs for ${owner}/${repo}:`, error);
    return { status: 'unknown', lastRun: null, workflowName: null };
  }
}

export interface IssueInfo {
  number: number;
  title: string;
  state: 'open' | 'closed';
  labels: string[];
  createdAt: string;
  updatedAt: string;
  user: string;
  isPullRequest: boolean;
}

export async function getIssues(
  octokit: Octokit,
  owner: string,
  repo: string,
  state: 'open' | 'closed' | 'all' = 'open',
  perPage: number = 100
): Promise<IssueInfo[]> {
  try {
    const { data } = await octokit.issues.listForRepo({
      owner,
      repo,
      state,
      per_page: perPage,
    });
    return data
      .filter((issue) => !issue.pull_request) // Filter out PRs
      .map((issue) => ({
        number: issue.number,
        title: issue.title,
        state: issue.state as 'open' | 'closed',
        labels: issue.labels
          .map((l) => (typeof l === 'string' ? l : l.name))
          .filter((l): l is string => l !== undefined),
        createdAt: issue.created_at,
        updatedAt: issue.updated_at,
        user: issue.user?.login || 'unknown',
        isPullRequest: false,
      }));
  } catch (error) {
    logger.warn(`[GitHub] Failed to fetch issues for ${owner}/${repo}:`, error);
    return [];
  }
}

export interface OpenIssueLabels {
  /** Every open item the issues endpoint returned: issues and pull requests. Use isPullRequest to tell them apart. */
  issues: { labels: string[]; isPullRequest: boolean }[];
  /** false when the page cap was hit, or an API error stopped the walk. The issues collected so far are still returned. */
  complete: boolean;
}

const OPEN_ISSUES_PER_PAGE = 100;
export const MAX_OPEN_ISSUE_PAGES = 2;

/**
 * Labels of every open issue and PR in the repo, paging through
 * GET /repos/{owner}/{repo}/issues?state=open. Never throws.
 */
export async function getOpenIssueLabels(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<OpenIssueLabels> {
  const issues: OpenIssueLabels['issues'] = [];
  let complete = false;
  try {
    for (let page = 1; page <= MAX_OPEN_ISSUE_PAGES; page++) {
      const { data } = await octokit.issues.listForRepo({
        owner,
        repo,
        state: 'open',
        per_page: OPEN_ISSUES_PER_PAGE,
        page,
      });
      for (const item of data) {
        issues.push({
          labels: (item.labels ?? [])
            .map((l) => (typeof l === 'string' ? l : l.name))
            .filter((l): l is string => !!l),
          isPullRequest: !!item.pull_request,
        });
      }
      // A short page means there is no next page.
      if (data.length < OPEN_ISSUES_PER_PAGE) {
        complete = true;
        break;
      }
    }
  } catch (error) {
    // 403, 404, 5xx, network: keep what we have and mark it incomplete.
    logger.warn(`[GitHub] Failed to fetch open issue labels for ${owner}/${repo}:`, error);
  }
  if (!complete) logger.warn(`[GitHub] Open issue label scan capped or incomplete for ${owner}/${repo}`);
  return { issues, complete };
}
