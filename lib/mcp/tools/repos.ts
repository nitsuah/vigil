import { getNeonClient, ensureSchema } from '@/lib/db';
import { REPO_TIER_IDS, isRepoTier } from '@/lib/repo-tier';
import { healthGrade } from '@/lib/health-grade';
import { InvalidParamsError, ToolCallError, type Row } from '@/lib/mcp/helpers';

// ---------------------------------------------------------------------------
// Tool handlers: repositories and their tasks
// ---------------------------------------------------------------------------

export async function getRepoHealth(args: Row): Promise<string> {
  const name = String(args.name ?? '');
  if (!name) throw new InvalidParamsError('"name" is required');

  const db = getNeonClient();
  // repos.tier is added by a migration; don't depend on another route having run it.
  await ensureSchema(db);
  const rows = await db`
    SELECT name, full_name, url, health_score, health_profile, tier, ci_status, language,
           open_prs, last_commit_date,
           vuln_alert_count, vuln_critical_count, vuln_high_count
    FROM repos
    WHERE name = ${name} OR full_name = ${name}
    LIMIT 1
  `;

  if (rows.length === 0) {
    throw new ToolCallError(`Repository "${name}" not found in Vigil`);
  }

  const r = rows[0] as Row;
  return JSON.stringify({
    name:                r.name,
    full_name:           r.full_name,
    url:                 r.url,
    health_score:        r.health_score,
    health_profile:      r.health_profile ?? 'production',
    tier:                r.tier ?? null,
    health_grade:        healthGrade(r.health_score ?? 0),
    ci_status:           r.ci_status,
    language:            r.language,
    open_prs:            r.open_prs ?? 0,
    last_commit_date:    r.last_commit_date,
    vuln_alert_count:    r.vuln_alert_count ?? 0,
    vuln_critical_count: r.vuln_critical_count ?? 0,
    vuln_high_count:     r.vuln_high_count ?? 0,
  });
}

export async function listTasks(args: Row): Promise<string> {
  const name   = String(args.name   ?? '');
  const status = typeof args.status === 'string' ? args.status : null;
  if (!name) throw new InvalidParamsError('"name" is required');

  const db = getNeonClient();
  const rows = status
    ? await db`
        SELECT title, status, section, subsection
        FROM tasks
        WHERE repo_id = (SELECT id FROM repos WHERE name = ${name} OR full_name = ${name})
          AND status = ${status}
        ORDER BY created_at ASC
      `
    : await db`
        SELECT title, status, section, subsection
        FROM tasks
        WHERE repo_id = (SELECT id FROM repos WHERE name = ${name} OR full_name = ${name})
        ORDER BY status, created_at ASC
      `;

  return JSON.stringify({
    tasks: (rows as Row[]).map((t) => ({
      title:      t.title,
      status:     t.status,
      section:    t.section    ?? null,
      subsection: t.subsection ?? null,
    })),
    count: rows.length,
  });
}

export async function listRepos(args: Row): Promise<string> {
  const minHealth = typeof args.min_health === 'number' ? args.min_health : 0;
  const language  = typeof args.language   === 'string' ? args.language   : null;
  const type      = typeof args.type       === 'string' ? args.type       : null;
  const hasVulns  = typeof args.has_vulns  === 'boolean' ? args.has_vulns : null;
  const tier      = isRepoTier(args.tier) || args.tier === 'untiered' ? args.tier : null;
  if (args.tier !== undefined && tier === null) {
    throw new InvalidParamsError(`tier must be one of: ${[...REPO_TIER_IDS, 'untiered'].join(', ')}`);
  }

  const db = getNeonClient();
  await ensureSchema(db);
  let repos = (await db`
    SELECT name, full_name, url, health_score, ci_status, language, repo_type, tier,
           open_prs, open_issues_count, last_commit_date, vuln_alert_count, is_hidden
    FROM repos
    WHERE is_hidden = false
    ORDER BY health_score ASC NULLS LAST
  `) as Row[];

  if (minHealth > 0) repos = repos.filter(r => (r.health_score ?? 0) >= minHealth);
  if (language)      repos = repos.filter(r => r.language?.toLowerCase() === language.toLowerCase());
  if (type)          repos = repos.filter(r => r.repo_type === type);
  if (hasVulns === true)  repos = repos.filter(r => (r.vuln_alert_count ?? 0) > 0);
  if (hasVulns === false) repos = repos.filter(r => (r.vuln_alert_count ?? 0) === 0);
  if (tier === 'untiered') repos = repos.filter(r => !isRepoTier(r.tier));
  else if (tier)           repos = repos.filter(r => r.tier === tier);

  return JSON.stringify({
    repos: repos.map(r => ({
      name:             r.name,
      full_name:        r.full_name,
      url:              r.url,
      health_score:     r.health_score ?? null,
      health_grade:     healthGrade(r.health_score ?? 0),
      ci_status:        r.ci_status,
      language:         r.language,
      repo_type:        r.repo_type,
      tier:             r.tier ?? null,
      open_prs:         r.open_prs ?? 0,
      open_issues:      r.open_issues_count ?? 0,
      last_commit_date: r.last_commit_date,
      vuln_alert_count: r.vuln_alert_count ?? 0,
    })),
    count: repos.length,
    filters_applied: {
      min_health: minHealth || null,
      language,
      type,
      has_vulns: hasVulns,
      tier,
    },
  });
}

export async function getRepoDetails(args: Row): Promise<string> {
  const name = String(args.name ?? '');
  if (!name) throw new InvalidParamsError('"name" is required');

  /** Maximum rows fetched per paginated query; used to detect truncation. */
  const ROADMAP_ROW_LIMIT = 100;

  const db = getNeonClient();
  const repoRows = await db`
    SELECT id, name, full_name, health_score, language, repo_type, description
    FROM repos
    WHERE name = ${name} OR full_name = ${name}
    LIMIT 1
  `;

  if (repoRows.length === 0) {
    throw new ToolCallError(`Repository "${name}" not found in Vigil`);
  }

  const repo = repoRows[0] as Row;

  const [tasks, roadmapItems, docStatuses, bestPractices, communityStandards] =
    await db.transaction([
      db`SELECT title, status, section FROM tasks WHERE repo_id = ${repo.id} ORDER BY created_at DESC LIMIT 100`,
      db`SELECT title, quarter, status, linked_pr_number FROM roadmap_items WHERE repo_id = ${repo.id} ORDER BY created_at DESC LIMIT ${ROADMAP_ROW_LIMIT}`,
      db`SELECT doc_type, "exists", health_state FROM doc_status WHERE repo_id = ${repo.id}`,
      db`SELECT practice_type, status FROM best_practices WHERE repo_id = ${repo.id}`,
      db`SELECT standard_type, status FROM community_standards WHERE repo_id = ${repo.id}`,
    ]);

  const taskRows      = tasks             as Row[];
  const roadmapRows   = roadmapItems      as Row[];
  const bestPracRows  = bestPractices     as Row[];
  const communityRows = communityStandards as Row[];

  return JSON.stringify({
    name:        repo.name,
    full_name:   repo.full_name,
    health_score: repo.health_score,
    health_grade: healthGrade(repo.health_score ?? 0),
    language:    repo.language,
    repo_type:   repo.repo_type,
    description: repo.description,
    tasks: {
      total: taskRows.length,
      by_status: {
        todo:        taskRows.filter(t => t.status === 'todo').length,
        in_progress: taskRows.filter(t => t.status === 'in-progress').length,
        done:        taskRows.filter(t => t.status === 'done').length,
      },
      items: taskRows,
    },
    roadmap: {
      returned_count: roadmapRows.length,
      truncated:   roadmapRows.length === ROADMAP_ROW_LIMIT,
      by_status: {
        planned:     roadmapRows.filter(r => r.status === 'planned').length,
        in_progress: roadmapRows.filter(r => r.status === 'in-progress').length,
        completed:   roadmapRows.filter(r => r.status === 'completed').length,
      },
      items: roadmapRows,
    },
    documentation: docStatuses,
    best_practices: {
      healthy: bestPracRows.filter(p => p.status === 'healthy').length,
      total:   bestPracRows.length,
      items:   bestPracRows,
    },
    community_standards: {
      healthy: communityRows.filter(s => s.status === 'healthy').length,
      total:   communityRows.length,
      items:   communityRows,
    },
  });
}

export async function searchRepos(args: Row): Promise<string> {
  const query = String(args.query ?? '').trim();
  if (!query) throw new InvalidParamsError('"query" is required');

  const db = getNeonClient();
  const escaped = query.toLowerCase().replace(/[\\%_]/g, c => `\\${c}`);
  const pattern = `%${escaped}%`;
  const rows = (await db`
    SELECT name, full_name, description, language, repo_type, health_score, topics, url
    FROM repos
    WHERE is_hidden = false
      AND (
        LOWER(name) LIKE ${pattern} ESCAPE '\'
        OR LOWER(COALESCE(description, '')) LIKE ${pattern} ESCAPE '\'
        OR LOWER(COALESCE(language, '')) LIKE ${pattern} ESCAPE '\'
      )
    ORDER BY health_score DESC NULLS LAST
    LIMIT 20
  `) as Row[];

  return JSON.stringify({
    query,
    results: rows.map(r => ({
      name:         r.name,
      full_name:    r.full_name,
      description:  r.description,
      url:          r.url,
      language:     r.language,
      repo_type:    r.repo_type,
      health_score: r.health_score ?? null,
      health_grade: healthGrade(r.health_score ?? 0),
      topics:       r.topics ?? [],
    })),
    count: rows.length,
  });
}
