// Shared repository and detail types

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: 'todo' | 'in-progress' | 'done';
  section: string | null;
  subsection?: string | null;
  /** P0–P3, from a `- Priority:` sub-bullet, an inline `(P2, M)` tag, or a `### P1 - High` heading. */
  priority?: TaskPriority | null;
  /** From an `- Owner:` / `- Assignee:` sub-bullet; null when unassigned. */
  owner?: string | null;
}

export type TaskPriority = 'P0' | 'P1' | 'P2' | 'P3';

export interface RoadmapItem {
  id: string;
  title: string;
  quarter: string | null;
  status: 'planned' | 'in-progress' | 'completed';
  linked_pr_number?: number | null;
  agent_task_id?: string | null;
}

export interface DocStatus {
  doc_type: string;
  exists: boolean;
  health_state?: string;
}

export interface Metric {
  name: string;
  value: number;
  unit: string | null;
}

export interface Feature {
  id: string;
  category: string;
  title: string;
  description: string;
  items: string[];
}

export interface BestPractice {
  practice_type: string;
  status: string;
  details: Record<string, unknown>;
}

export interface CommunityStandard {
  standard_type: string;
  status: string;
  details: Record<string, unknown>;
}

export type SecurityStatus = boolean | null;

/** Display/API status keeps lack of access distinct from confirmed disabled. */
export type SecurityDisplayStatus = boolean | 'unknown';

export interface SecurityConfig {
  hasSecurityPolicy: SecurityDisplayStatus;
  hasSecurityAdvisories: SecurityDisplayStatus;
  privateVulnerabilityReportingEnabled: SecurityDisplayStatus;
  dependabotAlertsEnabled: SecurityDisplayStatus;
  dependabotAlertCount: number;
  codeScanningEnabled: SecurityDisplayStatus;
  codeScanningAlertCount: number;
  secretScanningEnabled: SecurityDisplayStatus;
  secretScanningAlertCount: number;
}

export interface Repo {
  health_profile?: 'starter' | 'production' | 'enterprise';
  id: string;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  branches_count: number;
  url: string;
  homepage: string | null;
  topics: string[];
  last_synced: string;
  is_fork?: boolean;
  repo_type?: string;
  /** User-assigned importance tier (lib/repo-tier.ts); null = untiered. */
  tier?: 'T1' | 'T2' | 'T3' | 'T4' | null;
  health_score?: number;
  testing_status?: string;
  coverage_score?: number;
  ai_summary?: string;
  ai_summary_generated_at?: string | null;
  last_commit_date?: string | null;
  open_prs?: number;
  prs_ready_count?: number;
  prs_blocked_count?: number;
  stale_review_count?: number;
  stale_review_pr_numbers?: number[] | null;
  zombie_branch_count?: number;
  token_density?: number | null;
  comment_to_code_ratio?: number | null;
  open_issues?: number;
  open_issues_count?: number | null;
  stale_issues_count?: number | null;
  issue_category_counts?: { total: number; vulnerability: number; bug: number; feedback: number; other: number; complete: boolean } | null;
  readme_last_updated?: string | null;
  total_loc?: number;
  loc_language_breakdown?: Record<string, number>;
  test_case_count?: number;
  test_describe_count?: number;
  ci_status?: string;
  ci_last_run?: string | null;
  ci_workflow_name?: string | null;
  vuln_alert_count?: number;
  vuln_critical_count?: number;
  vuln_high_count?: number;
  vuln_last_checked?: string | null;
  contributor_count?: number;
  commit_frequency?: number;
  bus_factor?: number;
  avg_pr_merge_time_hours?: number;
  is_hidden?: boolean;
  is_archived?: boolean;
  has_security_policy?: SecurityStatus;
  has_security_advisories?: SecurityStatus;
  private_vuln_reporting_enabled?: SecurityStatus;
  dependabot_alerts_enabled?: SecurityStatus;
  dependabot_alert_count?: number;
  code_scanning_enabled?: SecurityStatus;
  code_scanning_alert_count?: number;
  secret_scanning_enabled?: SecurityStatus;
  secret_scanning_alert_count?: number;
  security_last_checked?: string | null;
}

export interface RepoDetails {
  tasks: Task[];
  roadmapItems: RoadmapItem[];
  docStatuses: DocStatus[];
  metrics: Metric[];
  features: Feature[];
  bestPractices: BestPractice[];
  communityStandards: CommunityStandard[];
  securityConfig?: SecurityConfig;
  /** Signed-out view: protections and alert counts were left out of the response. */
  postureHidden?: boolean;
}

/** Most branches one bulk-delete request may name (keeps within the subrequest budget). */
export const MAX_BRANCH_DELETIONS = 12;

export interface StaleBranch {
  name: string;
  lastCommitDate: string | null;
  daysInactive: number | null;
  /** Why Vigil will not delete this branch, or null if it may. */
  blocked: string | null;
}

export interface BranchDeletion {
  name: string;
  deleted: boolean;
  /** Tip commit of a deleted branch, so it can be restored. */
  sha?: string;
  error?: string;
}
