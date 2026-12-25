import { GitHubClient, RepoMetadata } from '../github';
import { summarizeOpenIssues, type IssueCategorySnapshot } from '../issue-categories';
import logger from '../log';

// PostgreSQL NUMERIC columns reject Infinity/-Infinity; return null for any non-finite value.
function finiteOrNull(n: number | null | undefined): number | null {
    return n != null && Number.isFinite(n) ? n : null;
}

/** GitHub-side metrics, written to the repo row. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepoStats(repo: RepoMetadata, github: GitHubClient, db: any): Promise<void> {
    const owner = repo.fullName.split('/')[0];

    // Fetch additional metrics
    let lastCommitDate = null;
    let openPrs = 0;
    let prsReadyCount = 0;
    let prsBlockedCount = 0;
    let staleReviewCount = 0;
    let staleReviewPrNumbers: number[] = [];
    let zombieBranchCount = 0;

    try {
        // Use pushedAt from repo metadata as last commit approximation
        lastCommitDate = repo.pushedAt;
    } catch (e) {
        console.warn('Failed to get commit data for %s', repo.fullName, e);
    }

    try {
        // Get open PRs count
        const prs = await github.getPullRequests(repo.name, owner);
        openPrs = prs.length;
    } catch (e) {
        console.warn('Failed to fetch PRs for %s', repo.fullName, e);
    }

    if (openPrs > 0) {
        try {
            const readiness = await github.getPullRequestReadiness(repo.name, owner);
            prsReadyCount = readiness.readyCount;
            prsBlockedCount = readiness.blockedCount;
            staleReviewCount = readiness.staleReviewCount;
            staleReviewPrNumbers = readiness.staleReviewPrNumbers;
        } catch (e) {
            console.warn('Failed to fetch PR readiness for %s', repo.fullName, e);
        }
    }

    // Fetch branches count
    let branchesCount = 0;
    try {
        const branches = await github.getBranches(repo.name, owner);
        branchesCount = branches.length;
    } catch (e) {
        console.warn('Could not get branches for %s:', repo.name, (e as Error).message);
    }

    // Fetch zombie (stale long-lived) branches — excludes the default branch
    // since it's the active trunk.
    try {
        const zombieBranches = await github.getZombieBranches(repo.name, owner);
        zombieBranchCount = zombieBranches.filter((b) => b.name !== repo.defaultBranch).length;
    } catch (e) {
        console.warn('Could not get zombie branches for %s:', repo.name, (e as Error).message);
    }

    // Fetch README last updated
    let readmeLastUpdated: string | null = null;
    try {
        readmeLastUpdated = await github.getFileLastModified(repo.name, 'README.md', owner);
    } catch (e) {
        console.warn('Could not get README last modified for %s:', repo.name, (e as Error).message);
    }

    // Fetch LOC (Lines of Code) metrics
    let totalLoc = 0;
    let locLanguageBreakdown: Record<string, number> = {};
    try {
        const languageStats = await github.getLanguageStats(repo.name, owner);
        locLanguageBreakdown = languageStats;
        // GitHub returns bytes, rough estimate: 1 LOC ~= 50 bytes (average line length)
        totalLoc = Math.round(Object.values(languageStats).reduce((sum, bytes) => sum + bytes, 0) / 50);
    } catch (e) {
        console.warn('Could not get language stats for %s:', repo.name, (e as Error).message);
    }

    // Fetch CI/CD status from GitHub Actions
    let ciStatus = 'unknown';
    let ciLastRun: string | null = null;
    let ciWorkflowName: string | null = null;
    try {
        const workflowData = await github.getWorkflowRuns(repo.name, owner);
        ciStatus = workflowData.status;
        ciLastRun = workflowData.lastRun;
        ciWorkflowName = workflowData.workflowName;
    } catch (e) {
        console.warn('Could not get workflow runs for %s:', repo.name, (e as Error).message);
    }

    // Fetch vulnerability alerts
    let vulnAlertCount = 0;
    let vulnCriticalCount = 0;
    let vulnHighCount = 0;
    try {
        const vulnData = await github.getVulnerabilityAlerts(repo.name, owner);
        vulnAlertCount = vulnData.total;
        vulnCriticalCount = vulnData.critical;
        vulnHighCount = vulnData.high;
    } catch (e) {
        console.warn('Could not get vulnerability alerts for %s:', repo.name, (e as Error).message);
    }

    // Fetch contributor metrics
    let contributorCount = 0;
    let commitFrequency: number | null = null;
    let busFactor = 0;
    try {
        const contributorStats = await github.getContributorStats(repo.name, owner);
        contributorCount = contributorStats.contributorCount;
        commitFrequency = contributorStats.commitFrequency;
        busFactor = contributorStats.busFactor;
    } catch (e) {
        console.warn('Could not get contributor stats for %s:', repo.name, (e as Error).message);
    }

    // Fetch PR merge time
    let avgPrMergeTimeHours = 0;
    try {
        const prStats = await github.getPullRequestStats(repo.name, owner);
        avgPrMergeTimeHours = prStats.avgMergeTimeHours;
    } catch (e) {
        console.warn('Could not get PR stats for %s:', repo.name, (e as Error).message);
    }

    // Fetch issues. Both counts stay NULL if the scan fails, so the health score
    // falls back to open_issues instead of treating the repo as issue-free.
    let openIssuesCountDetailed: number | null = null;
    let staleIssuesCount: number | null = null;
    try {
        const issues = await github.getIssues(repo.name, owner, 'open', 100);
        openIssuesCountDetailed = issues.length;
        const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
        staleIssuesCount = issues.filter((issue) => new Date(issue.updatedAt).getTime() < ninetyDaysAgo).length;
    } catch (e) {
        console.warn('Could not get issues for %s:', repo.name, (e as Error).message);
    }

    let issueCategoryCounts: IssueCategorySnapshot | null = null;
    try {
        issueCategoryCounts = summarizeOpenIssues(await github.getOpenIssueLabels(repo.name, owner));
    } catch (e) {
        console.warn('Could not get issue labels for %s:', repo.name, (e as Error).message);
    }

    // Fetch security configuration
    let hasSecurityPolicy: boolean | null = null;
    let hasSecurityAdvisories: boolean | null = null;
    let privateVulnReportingEnabled: boolean | null = null;
    let dependabotAlertsEnabled: boolean | null = null;
    let dependabotAlertCount = 0;
    let codeScanningEnabled: boolean | null = null;
    let codeScanningAlertCount = 0;
    let secretScanningEnabled: boolean | null = null;
    let secretScanningAlertCount = 0;
    try {
        const securityConfig = await github.getSecurityConfig(repo.name, owner);
        hasSecurityPolicy = securityConfig.hasSecurityPolicy;
        hasSecurityAdvisories = securityConfig.hasSecurityAdvisories;
        privateVulnReportingEnabled = securityConfig.privateVulnerabilityReportingEnabled;
        dependabotAlertsEnabled = securityConfig.dependabotAlertsEnabled;
        dependabotAlertCount = securityConfig.dependabotAlertCount;
        codeScanningEnabled = securityConfig.codeScanningEnabled;
        codeScanningAlertCount = securityConfig.codeScanningAlertCount;
        secretScanningEnabled = securityConfig.secretScanningEnabled;
        secretScanningAlertCount = securityConfig.secretScanningAlertCount;
    } catch (e) {
        console.warn('Could not get security config for %s:', repo.name, (e as Error).message);
    }

    // Upsert repo with new metrics
    await db`
        INSERT INTO repos (
            name, full_name, description, language, stars, forks, open_issues, url, homepage, topics,
            last_synced, updated_at, last_commit_date, open_prs, prs_ready_count, prs_blocked_count, stale_review_count, stale_review_pr_numbers, branches_count, zombie_branch_count, readme_last_updated,
            total_loc, loc_language_breakdown, ci_status, ci_last_run, ci_workflow_name,
            vuln_alert_count, vuln_critical_count, vuln_high_count, vuln_last_checked,
            contributor_count, commit_frequency, bus_factor, avg_pr_merge_time_hours, contributors_last_checked,
            has_security_policy, has_security_advisories, private_vuln_reporting_enabled,
            dependabot_alerts_enabled, dependabot_alert_count, code_scanning_enabled, code_scanning_alert_count,
            secret_scanning_enabled, secret_scanning_alert_count, security_last_checked, private_repo, visibility_verified, is_archived,
            open_issues_count, stale_issues_count, issue_category_counts
        )
        VALUES (
            ${repo.name}, ${repo.fullName}, ${repo.description}, ${repo.language}, ${repo.stars},
            ${repo.forks}, ${repo.openIssues}, ${repo.url}, ${repo.homepage}, ${repo.topics},
            NOW(), NOW(), ${lastCommitDate}, ${openPrs}, ${prsReadyCount}, ${prsBlockedCount}, ${staleReviewCount}, ${JSON.stringify(staleReviewPrNumbers)}, ${branchesCount}, ${zombieBranchCount}, ${readmeLastUpdated},
            ${totalLoc}, ${JSON.stringify(locLanguageBreakdown)}, ${ciStatus}, ${ciLastRun}, ${ciWorkflowName},
            ${vulnAlertCount}, ${vulnCriticalCount}, ${vulnHighCount}, NOW(),
            ${contributorCount}, ${finiteOrNull(commitFrequency)}, ${busFactor}, ${finiteOrNull(avgPrMergeTimeHours)}, NOW(),
            ${hasSecurityPolicy}, ${hasSecurityAdvisories}, ${privateVulnReportingEnabled},
            ${dependabotAlertsEnabled}, ${dependabotAlertCount}, ${codeScanningEnabled}, ${codeScanningAlertCount},
            ${secretScanningEnabled}, ${secretScanningAlertCount}, NOW(), ${repo.isPrivate}, TRUE, ${repo.archived},
            ${openIssuesCountDetailed}, ${staleIssuesCount}, ${issueCategoryCounts === null ? null : JSON.stringify(issueCategoryCounts)}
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
          private_repo = EXCLUDED.private_repo,
          visibility_verified = TRUE,
          is_archived = EXCLUDED.is_archived,
          open_prs = EXCLUDED.open_prs,
          prs_ready_count = EXCLUDED.prs_ready_count,
          prs_blocked_count = EXCLUDED.prs_blocked_count,
          stale_review_count = EXCLUDED.stale_review_count,
          stale_review_pr_numbers = EXCLUDED.stale_review_pr_numbers,
          branches_count = EXCLUDED.branches_count,
          zombie_branch_count = EXCLUDED.zombie_branch_count,
          readme_last_updated = EXCLUDED.readme_last_updated,
          total_loc = EXCLUDED.total_loc,
          loc_language_breakdown = EXCLUDED.loc_language_breakdown,
          ci_status = EXCLUDED.ci_status,
          ci_last_run = EXCLUDED.ci_last_run,
          ci_workflow_name = EXCLUDED.ci_workflow_name,
          vuln_alert_count = EXCLUDED.vuln_alert_count,
          vuln_critical_count = EXCLUDED.vuln_critical_count,
          vuln_high_count = EXCLUDED.vuln_high_count,
          vuln_last_checked = EXCLUDED.vuln_last_checked,
          contributor_count = EXCLUDED.contributor_count,
          commit_frequency = COALESCE(EXCLUDED.commit_frequency, repos.commit_frequency),
          bus_factor = EXCLUDED.bus_factor,
          avg_pr_merge_time_hours = EXCLUDED.avg_pr_merge_time_hours,
          contributors_last_checked = EXCLUDED.contributors_last_checked,
          has_security_policy = EXCLUDED.has_security_policy,
          has_security_advisories = EXCLUDED.has_security_advisories,
          private_vuln_reporting_enabled = EXCLUDED.private_vuln_reporting_enabled,
          dependabot_alerts_enabled = EXCLUDED.dependabot_alerts_enabled,
          dependabot_alert_count = EXCLUDED.dependabot_alert_count,
          code_scanning_enabled = EXCLUDED.code_scanning_enabled,
          code_scanning_alert_count = EXCLUDED.code_scanning_alert_count,
          secret_scanning_enabled = EXCLUDED.secret_scanning_enabled,
          secret_scanning_alert_count = EXCLUDED.secret_scanning_alert_count,
          security_last_checked = EXCLUDED.security_last_checked,
          open_issues_count = EXCLUDED.open_issues_count,
          stale_issues_count = EXCLUDED.stale_issues_count,
          issue_category_counts = EXCLUDED.issue_category_counts;
    `;

    logger.debug(`[SYNC] ${repo.name} - Metrics collected and stored`);
}