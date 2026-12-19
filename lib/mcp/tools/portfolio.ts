import { getNeonClient, ensureSchema } from '@/lib/db';
import { healthGrade, buildGradeDist, buildCiDist } from '@/lib/health-grade';
import { loadOpenTasks, parseOpenTaskFilters, rollupOpenTasks } from '@/lib/task-rollup';
import { InvalidParamsError, ToolCallError, securityDisplayStatus, type Row } from '@/lib/mcp/helpers';

// ---------------------------------------------------------------------------
// Tool handlers: portfolio overview, security posture and open work
// ---------------------------------------------------------------------------

export async function getPortfolioOverview(): Promise<string> {
  const db = getNeonClient();
  const rows = (await db`
    SELECT name, full_name, health_score, ci_status, language, repo_type,
           open_prs, open_issues_count, vuln_critical_count, vuln_high_count,
           vuln_alert_count, last_commit_date, secret_scanning_alert_count
    FROM repos
    WHERE is_hidden = false
    ORDER BY health_score ASC NULLS LAST
  `) as Row[];

  const total = rows.length;
  const avgHealth = total > 0
    ? Math.round(rows.reduce((s, r) => s + (r.health_score ?? 0), 0) / total)
    : 0;

  const gradeDist = buildGradeDist(rows);
  const ciDist    = buildCiDist(rows);

  const needsAttention = rows.filter(r => (r.health_score ?? 0) < 60);
  const securityRisks  = rows.filter(r =>
    (r.vuln_critical_count ?? 0) > 0 || (r.secret_scanning_alert_count ?? 0) > 0
  );

  return JSON.stringify({
    summary: {
      total_repos:        total,
      avg_health_score:   avgHealth,
      grade_distribution: gradeDist,
      ci_distribution:    ciDist,
      total_open_prs:     rows.reduce((s, r) => s + (r.open_prs ?? 0), 0),
      total_open_issues:  rows.reduce((s, r) => s + (r.open_issues_count ?? 0), 0),
    },
    security: {
      total_critical_vulns:  rows.reduce((s, r) => s + (r.vuln_critical_count ?? 0), 0),
      total_high_vulns:      rows.reduce((s, r) => s + (r.vuln_high_count ?? 0), 0),
      repos_at_risk:         securityRisks.map(r => ({
        name:           r.name,
        vuln_critical:  r.vuln_critical_count ?? 0,
        secret_alerts:  r.secret_scanning_alert_count ?? 0,
      })),
    },
    needs_attention: needsAttention.map(r => ({
      name:         r.name,
      health_score: r.health_score,
      health_grade: healthGrade(r.health_score ?? 0),
      ci_status:    r.ci_status,
    })),
    top_repos: rows
      .filter(r => (r.health_score ?? 0) >= 80)
      .map(r => ({ name: r.name, health_score: r.health_score, health_grade: healthGrade(r.health_score ?? 0) })),
  });
}

export async function getSecuritySummary(args: Row): Promise<string> {
  const name = typeof args.name === 'string' ? args.name.trim() : null;
  const db = getNeonClient();

  if (name) {
    const rows = (await db`
      SELECT name, full_name,
             vuln_alert_count, vuln_critical_count, vuln_high_count,
             has_security_policy, dependabot_alerts_enabled, code_scanning_enabled,
             secret_scanning_enabled, secret_scanning_alert_count, code_scanning_alert_count,
             private_vuln_reporting_enabled, has_security_advisories
      FROM repos
      WHERE name = ${name} OR full_name = ${name}
      LIMIT 1
    `) as Row[];

    if (rows.length === 0) throw new ToolCallError(`Repository "${name}" not found in Vigil`);
    const r = rows[0];
    return JSON.stringify({
      scope:      'single_repo',
      name:       r.name,
      full_name:  r.full_name,
      vulnerabilities: {
        total:    r.vuln_alert_count    ?? 0,
        critical: r.vuln_critical_count ?? 0,
        high:     r.vuln_high_count     ?? 0,
      },
      secret_scanning: {
        enabled:     securityDisplayStatus(r.secret_scanning_enabled),
        alert_count: r.secret_scanning_alert_count ?? 0,
      },
      code_scanning: {
        enabled:     securityDisplayStatus(r.code_scanning_enabled),
        alert_count: r.code_scanning_alert_count ?? 0,
      },
      dependabot: { enabled: securityDisplayStatus(r.dependabot_alerts_enabled) },
      policies: {
        security_policy:        securityDisplayStatus(r.has_security_policy),
        security_advisories:    securityDisplayStatus(r.has_security_advisories),
        private_vuln_reporting: securityDisplayStatus(r.private_vuln_reporting_enabled),
      },
    });
  }

  const rows = (await db`
    SELECT name, vuln_alert_count, vuln_critical_count, vuln_high_count,
           secret_scanning_alert_count, code_scanning_alert_count, has_security_policy,
           dependabot_alerts_enabled
    FROM repos
    WHERE is_hidden = false
    ORDER BY (COALESCE(vuln_critical_count,0)*10 + COALESCE(secret_scanning_alert_count,0)*5 + COALESCE(vuln_high_count,0)) DESC
  `) as Row[];

  const withIssues = rows.filter(r =>
    (r.vuln_critical_count ?? 0) > 0 ||
    (r.secret_scanning_alert_count ?? 0) > 0 ||
    (r.vuln_high_count ?? 0) > 0
  );

  return JSON.stringify({
    scope: 'portfolio',
    totals: {
      repos_tracked:          rows.length,
      repos_with_issues:      withIssues.length,
      critical_vulns:         rows.reduce((s, r) => s + (r.vuln_critical_count ?? 0), 0),
      high_vulns:             rows.reduce((s, r) => s + (r.vuln_high_count ?? 0), 0),
      secret_scanning_alerts: rows.reduce((s, r) => s + (r.secret_scanning_alert_count ?? 0), 0),
      code_scanning_alerts:   rows.reduce((s, r) => s + (r.code_scanning_alert_count ?? 0), 0),
    },
    repos_needing_action: withIssues.map(r => ({
      name:          r.name,
      critical_vulns: r.vuln_critical_count ?? 0,
      high_vulns:    r.vuln_high_count ?? 0,
      secret_alerts: r.secret_scanning_alert_count ?? 0,
    })),
    repos_without_security_policy: rows
      .filter(r => r.has_security_policy === false)
      .map(r => r.name),
    repos_with_unknown_security_policy: rows
      .filter(r => r.has_security_policy === null || r.has_security_policy === undefined)
      .map(r => r.name),
  });
}

export async function getOpenTasks(args: Row): Promise<string> {
  let filters: ReturnType<typeof parseOpenTaskFilters>;
  try {
    filters = parseOpenTaskFilters(args);
  } catch (error) {
    throw new InvalidParamsError(error instanceof Error ? error.message : 'Invalid arguments');
  }
  const db = getNeonClient();
  // tasks.priority/owner are added by a migration; don't depend on another route having run it.
  await ensureSchema(db);
  // Bearer key = portfolio admin, so no per-user repo scoping here.
  const rollup = rollupOpenTasks(await loadOpenTasks(db), filters);
  return JSON.stringify({
    ...rollup,
    count: rollup.tasks.length,
    filters_applied: {
      repos:    filters.repos?.length ? filters.repos : null,
      priority: filters.priorities?.length ? filters.priorities : null,
      status:   filters.status ?? null,
      owner:    filters.owner ?? null,
    },
  });
}
