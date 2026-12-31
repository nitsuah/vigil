-- Repos table
CREATE TABLE IF NOT EXISTS repos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  full_name TEXT NOT NULL UNIQUE,
  description TEXT,
  language TEXT,
  stars INTEGER DEFAULT 0,
  forks INTEGER DEFAULT 0,
  open_issues INTEGER DEFAULT 0,
  open_prs INTEGER DEFAULT 0,
  prs_ready_count INTEGER DEFAULT 0,
  prs_blocked_count INTEGER DEFAULT 0,
  branches_count INTEGER DEFAULT 0,
  url TEXT NOT NULL,
  homepage TEXT,
  topics TEXT[] DEFAULT '{}',
  last_commit_date TIMESTAMP WITH TIME ZONE,
  is_fork BOOLEAN DEFAULT FALSE,
  is_archived BOOLEAN DEFAULT FALSE,
  -- Mirrors GitHub's `private` flag as of the last sync. Verified-public repos
  -- are visible to any signed-in user; everything else requires a repo_access
  -- row (see lib/repo-access.ts).
  private_repo BOOLEAN DEFAULT FALSE,
  -- TRUE once a sync has actually read private_repo from GitHub. Unverified
  -- rows fail closed in canAccessRepo (lib/repo-access.ts).
  visibility_verified BOOLEAN DEFAULT FALSE,
  is_hidden BOOLEAN DEFAULT FALSE,
  repo_type TEXT CHECK (repo_type IN ('web-app', 'game', 'tool', 'library', 'bot', 'research', 'other')) DEFAULT 'other',
  ai_summary TEXT,
  ai_summary_generated_at TIMESTAMP WITH TIME ZONE,
  health_score INTEGER DEFAULT 0,
  health_profile TEXT NOT NULL DEFAULT 'production' CHECK (health_profile IN ('starter', 'production', 'enterprise')),
  -- User-assigned importance tier (lib/repo-tier.ts); NULL = untiered.
  tier TEXT CHECK (tier IS NULL OR tier IN ('T1', 'T2', 'T3', 'T4')),
  testing_status TEXT,
  coverage_score NUMERIC,
  readme_last_updated TIMESTAMP WITH TIME ZONE,
  total_loc INTEGER,
  avg_loc_per_file INTEGER,
  max_file_size INTEGER,
  loc_language_breakdown JSONB,
  token_density NUMERIC,
  comment_to_code_ratio NUMERIC,
  test_case_count INTEGER DEFAULT 0,
  test_describe_count INTEGER DEFAULT 0,
  ci_status TEXT,
  ci_last_run TIMESTAMP WITH TIME ZONE,
  ci_workflow_name TEXT,
  vuln_alert_count INTEGER DEFAULT 0,
  vuln_critical_count INTEGER DEFAULT 0,
  vuln_high_count INTEGER DEFAULT 0,
  vuln_last_checked TIMESTAMP WITH TIME ZONE,
  contributor_count INTEGER DEFAULT 0,
  commit_frequency NUMERIC,
  bus_factor INTEGER,
  avg_pr_merge_time_hours NUMERIC,
  contributors_last_checked TIMESTAMP WITH TIME ZONE,
  open_issues_count INTEGER DEFAULT 0,
  stale_issues_count INTEGER,
  has_security_policy BOOLEAN DEFAULT FALSE,
  has_security_advisories BOOLEAN DEFAULT FALSE,
  private_vuln_reporting_enabled BOOLEAN DEFAULT FALSE,
  dependabot_alerts_enabled BOOLEAN DEFAULT FALSE,
  dependabot_alert_count INTEGER DEFAULT 0,
  code_scanning_enabled BOOLEAN DEFAULT FALSE,
  code_scanning_alert_count INTEGER DEFAULT 0,
  secret_scanning_enabled BOOLEAN DEFAULT FALSE,
  secret_scanning_alert_count INTEGER DEFAULT 0,
  security_last_checked TIMESTAMP WITH TIME ZONE,
  last_synced TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tasks table
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT CHECK (status IN ('todo', 'in-progress', 'done')) DEFAULT 'todo',
  section TEXT,
  subsection TEXT,
  priority TEXT CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
  owner TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(repo_id, task_id)
);

-- Roadmap items table
CREATE TABLE IF NOT EXISTS roadmap_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  quarter TEXT,
  status TEXT CHECK (status IN ('planned', 'in-progress', 'completed')) DEFAULT 'planned',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Metrics table
-- NOTE: Production uses 'metric_name' and 'timestamp' columns (legacy schema)
CREATE TABLE IF NOT EXISTS metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  metric_name TEXT NOT NULL,
  value NUMERIC NOT NULL,
  unit TEXT,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Doc status table
CREATE TABLE IF NOT EXISTS doc_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  exists BOOLEAN DEFAULT FALSE,
  health_state TEXT CHECK (health_state IN ('missing', 'dormant', 'malformed', 'healthy')) DEFAULT 'missing',
  last_checked TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  template_hash TEXT,
  template_version TEXT,
  content_hash TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(repo_id, doc_type)
);

-- Features table
CREATE TABLE IF NOT EXISTS features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  items TEXT[],
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Best practices table
CREATE TABLE IF NOT EXISTS best_practices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  practice_type TEXT NOT NULL,
  status TEXT CHECK (status IN ('missing', 'dormant', 'malformed', 'healthy')) DEFAULT 'missing',
  details JSONB,
  last_checked TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(repo_id, practice_type)
);

-- Community standards table
CREATE TABLE IF NOT EXISTS community_standards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  standard_type TEXT NOT NULL,
  status TEXT CHECK (status IN ('missing', 'dormant', 'malformed', 'healthy')) DEFAULT 'missing',
  details JSONB,
  last_checked TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(repo_id, standard_type)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_repos_type ON repos(repo_type);
CREATE INDEX IF NOT EXISTS idx_repos_health_score ON repos(health_score);
CREATE INDEX IF NOT EXISTS idx_repos_coverage_score ON repos(coverage_score);
CREATE INDEX IF NOT EXISTS idx_repos_last_commit ON repos(last_commit_date);
CREATE INDEX IF NOT EXISTS idx_repos_contributor_count ON repos(contributor_count);
CREATE INDEX IF NOT EXISTS idx_repos_security_policy ON repos(has_security_policy);
CREATE INDEX IF NOT EXISTS idx_tasks_repo_id ON tasks(repo_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_subsection ON tasks(subsection);
CREATE INDEX IF NOT EXISTS idx_tasks_open_priority ON tasks(priority) WHERE status <> 'done';
CREATE INDEX IF NOT EXISTS idx_roadmap_repo_id ON roadmap_items(repo_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_status ON roadmap_items(status);
CREATE INDEX IF NOT EXISTS idx_metrics_repo_id ON metrics(repo_id);
CREATE INDEX IF NOT EXISTS idx_doc_status_repo_id ON doc_status(repo_id);
CREATE INDEX IF NOT EXISTS idx_doc_status_health ON doc_status(health_state);
CREATE INDEX IF NOT EXISTS idx_features_repo_id ON features(repo_id);
CREATE INDEX IF NOT EXISTS idx_best_practices_repo_id ON best_practices(repo_id);
CREATE INDEX IF NOT EXISTS idx_community_standards_repo_id ON community_standards(repo_id);

-- Enable Row Level Security (RLS)
ALTER TABLE repos ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE roadmap_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE doc_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE features ENABLE ROW LEVEL SECURITY;
ALTER TABLE best_practices ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_standards ENABLE ROW LEVEL SECURITY;

-- Policies (allow all for now, can be restricted later)
CREATE POLICY "Allow all access to repos" ON repos FOR ALL USING (true);
CREATE POLICY "Allow all access to tasks" ON tasks FOR ALL USING (true);
CREATE POLICY "Allow all access to roadmap_items" ON roadmap_items FOR ALL USING (true);
CREATE POLICY "Allow all access to metrics" ON metrics FOR ALL USING (true);
CREATE POLICY "Allow all access to doc_status" ON doc_status FOR ALL USING (true);
CREATE POLICY "Allow all access to features" ON features FOR ALL USING (true);
CREATE POLICY "Allow all access to best_practices" ON best_practices FOR ALL USING (true);
CREATE POLICY "Allow all access to community_standards" ON community_standards FOR ALL USING (true);

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  github_id TEXT NOT NULL UNIQUE,
  github_username TEXT NOT NULL UNIQUE,
  last_sync_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Agent task receipts: durable log of agent task queue runs (session receipts)
CREATE TABLE IF NOT EXISTS agent_task_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id TEXT NOT NULL,
  type TEXT NOT NULL,
  priority TEXT NOT NULL,
  status TEXT NOT NULL,
  payload JSONB,
  meta JSONB,
  result JSONB,
  error TEXT,
  motor_pool_session_id TEXT,
  submitted_by_email TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  queued_at TIMESTAMP WITH TIME ZONE,
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_agent_task_receipts_created ON agent_task_receipts(created_at);
CREATE INDEX IF NOT EXISTS idx_agent_task_receipts_type ON agent_task_receipts(type);

-- Durable agent task queue (lib/agent-queue.ts)
CREATE TABLE IF NOT EXISTS agent_tasks (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  priority TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  payload JSONB NOT NULL,
  meta JSONB,
  result JSONB,
  error TEXT,
  submitted_by_id TEXT NOT NULL,
  submitted_by_email TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_owner ON agent_tasks(submitted_by_id, status, created_at);

-- Repo snapshots: time-series of per-repo signals for velocity/tech-debt trending
CREATE TABLE IF NOT EXISTS repo_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
  commit_frequency NUMERIC,
  avg_pr_merge_time_hours NUMERIC,
  health_score INTEGER,
  open_prs INTEGER,
  total_loc INTEGER,
  captured_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_repo_captured ON repo_snapshots(repo_id, captured_at);

-- BYOK: one row per signed-in user who has set their own AI provider key.
-- api_key_encrypted is AES-256-GCM ciphertext (lib/byok-crypto.ts) — the
-- plaintext key is never persisted.
CREATE TABLE IF NOT EXISTS user_ai_keys (
  user_email TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  api_key_encrypted TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Repo access: which signed-in GitHub users have confirmed access to a given
-- (private) repo, as of their last sync/add. Granted only by routes that just
-- fetched the repo through that user's own GitHub token (so GitHub itself
-- confirmed access) -- never inferred from the repo's presence alone, since
-- `repos` is a single shared table with no per-row owner. Public repos
-- (repos.private_repo = FALSE) skip this check entirely; see lib/repo-access.ts.
CREATE TABLE IF NOT EXISTS repo_access (
  repo_id UUID NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
  github_user_id TEXT NOT NULL,
  granted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  -- Last time GitHub confirmed this user's token reaches the repo; grants lapse
  -- after GRANT_TTL_MS unless renewed (lib/repo-access.ts).
  verified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (repo_id, github_user_id)
);

-- Enable Row Level Security (RLS)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Policies
-- Restrict access to authenticated user's own record
CREATE POLICY allow_access_to_own_user_record ON users
FOR ALL
USING (github_id = current_setting('app.current_github_id', true));

-- Durable, directed cross-repo relationships (lib/relationships.ts).
CREATE TABLE IF NOT EXISTS repo_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  target TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('depends_on', 'calls', 'deploys', 'embeds', 'shares_data', 'tracks')),
  context TEXT NOT NULL,
  evidence TEXT,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed')),
  origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'agent', 'import')),
  created_by TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  confirmed_at TIMESTAMP WITH TIME ZONE,
  CHECK (source <> target),
  UNIQUE (source, target, kind)
);
CREATE INDEX IF NOT EXISTS idx_repo_relationships_target ON repo_relationships(target);

-- Delivery metrics (vigil#456): one current row per issue and per PR, upserted
-- on each sync, plus a pre-aggregated weekly rollup per repo.
CREATE TABLE IF NOT EXISTS gh_issues (
  repo_id UUID NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open', 'closed')),
  state_reason TEXT,
  labels JSONB NOT NULL DEFAULT '[]',
  author_login TEXT NOT NULL,
  author_type TEXT NOT NULL CHECK (author_type IN ('human', 'imp', 'bot')),
  parent_number INTEGER,
  opened_at TIMESTAMP WITH TIME ZONE NOT NULL,
  closed_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
  PRIMARY KEY (repo_id, number)
);
CREATE INDEX IF NOT EXISTS idx_gh_issues_closed_at ON gh_issues(repo_id, closed_at);

CREATE TABLE IF NOT EXISTS gh_prs (
  repo_id UUID NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open', 'closed', 'merged')),
  labels JSONB NOT NULL DEFAULT '[]',
  author_login TEXT NOT NULL,
  author_type TEXT NOT NULL CHECK (author_type IN ('human', 'imp', 'bot')),
  closes_issues INTEGER[] NOT NULL DEFAULT '{}',
  opened_at TIMESTAMP WITH TIME ZONE NOT NULL,
  merged_at TIMESTAMP WITH TIME ZONE,
  closed_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
  PRIMARY KEY (repo_id, number)
);
CREATE INDEX IF NOT EXISTS idx_gh_prs_merged_at ON gh_prs(repo_id, merged_at);

CREATE TABLE IF NOT EXISTS weekly_rollups (
  repo_id UUID NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
  iso_week TEXT NOT NULL,
  issues_opened INTEGER NOT NULL DEFAULT 0,
  issues_closed INTEGER NOT NULL DEFAULT 0,
  leaf_closed INTEGER NOT NULL DEFAULT 0,
  scope_end INTEGER NOT NULL DEFAULT 0,
  prs_opened INTEGER NOT NULL DEFAULT 0,
  prs_merged INTEGER NOT NULL DEFAULT 0,
  bugs_opened INTEGER NOT NULL DEFAULT 0,
  bugs_closed INTEGER NOT NULL DEFAULT 0,
  imp_prs_opened INTEGER NOT NULL DEFAULT 0,
  imp_prs_merged INTEGER NOT NULL DEFAULT 0,
  lead_time_p50_hours NUMERIC,
  lead_time_p90_hours NUMERIC,
  PRIMARY KEY (repo_id, iso_week)
);

CREATE TABLE IF NOT EXISTS metrics_sync_state (
  repo_id UUID PRIMARY KEY REFERENCES repos(id) ON DELETE CASCADE,
  last_synced_at TIMESTAMP WITH TIME ZONE NOT NULL
);
