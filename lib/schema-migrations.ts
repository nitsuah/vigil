/**
 * Idempotent schema-evolution statements for the `repos`, `doc_status`, and
 * `tasks` tables.
 *
 * Historically every new column shipped as its own one-off script under
 * scripts/ (add-is-fork.ts, migrate-008-security.ts, quick-add-columns.ts,
 * etc.) or an unauthenticated API route (/api/add-columns). It was easy to
 * ship code that depended on a column without ever running the matching
 * script against the production database, causing "column does not exist"
 * sync failures.
 *
 * `ensureSchema()` (lib/db.ts) applies the list once per version of it (a hash
 * of these statements), so the live schema self-heals after a deploy that
 * changes the list. Append new
 * `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`
 * statements here when adding a column - do not create a new
 * scripts/migrate-*.ts file or API route.
 */
export const SCHEMA_MIGRATIONS: readonly string[] = [
    // repos: sync metadata
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS readme_last_updated TIMESTAMP WITH TIME ZONE`,
    // Mirrors GitHub's `private` flag as of the last sync -- see
    // lib/repo-access.ts. Defaults FALSE so pre-existing rows stay visible
    // until their next sync repopulates the real value.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS private_repo BOOLEAN DEFAULT FALSE`,
    // Set TRUE by every sync once private_repo has been read from GitHub. Rows
    // that predate it stay FALSE and FAIL CLOSED in canAccessRepo until their
    // next sync -- private_repo's own FALSE default can't be trusted for them.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS visibility_verified BOOLEAN DEFAULT FALSE`,

    // repos: when the saved AI summary was generated. NULL = before this was recorded.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS ai_summary_generated_at TIMESTAMP WITH TIME ZONE`,

    // repos: lines-of-code metrics
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS total_loc INTEGER`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS avg_loc_per_file INTEGER`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS max_file_size INTEGER`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS loc_language_breakdown JSONB`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS token_density NUMERIC`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS comment_to_code_ratio NUMERIC`,

    // repos: test coverage
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS test_case_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS test_describe_count INTEGER DEFAULT 0`,

    // repos: CI status
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS ci_status TEXT`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS ci_last_run TIMESTAMP WITH TIME ZONE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS ci_workflow_name TEXT`,

    // repos: vulnerability alerts
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS vuln_alert_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS vuln_critical_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS vuln_high_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS vuln_last_checked TIMESTAMP WITH TIME ZONE`,

    // repos: contributor / velocity metrics
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS contributor_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS commit_frequency NUMERIC`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS bus_factor INTEGER`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS avg_pr_merge_time_hours NUMERIC`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS contributors_last_checked TIMESTAMP WITH TIME ZONE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS open_issues_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS stale_issues_count INTEGER`,

    // repos: health maturity profile
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS health_profile TEXT DEFAULT 'production'`,
    `UPDATE repos SET health_profile = 'production' WHERE health_profile IS NULL`,
    `ALTER TABLE repos ALTER COLUMN health_profile SET NOT NULL`,
    `DO $$ BEGIN
      ALTER TABLE repos ADD CONSTRAINT repos_health_profile_check CHECK (health_profile IN ('starter', 'production', 'enterprise'));
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,

    // repos: user-assigned importance tier (lib/repo-tier.ts). NULL = untiered.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS tier TEXT`,
    // NOT VALID + a separate VALIDATE so the existing-row scan doesn't run
    // under ADD CONSTRAINT's ACCESS EXCLUSIVE lock (ensureSchema runs on
    // request paths). VALIDATE is a no-op once the constraint is valid.
    `DO $$ BEGIN
      ALTER TABLE repos ADD CONSTRAINT repos_tier_check CHECK (tier IS NULL OR tier IN ('T1', 'T2', 'T3', 'T4')) NOT VALID;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,
    `ALTER TABLE repos VALIDATE CONSTRAINT repos_tier_check`,

    // repos: security configuration
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS has_security_policy BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS has_security_advisories BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS private_vuln_reporting_enabled BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS dependabot_alerts_enabled BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS dependabot_alert_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS code_scanning_enabled BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS code_scanning_alert_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS secret_scanning_enabled BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS secret_scanning_alert_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS security_last_checked TIMESTAMP WITH TIME ZONE`,

    // repos: PR readiness breakdown
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS prs_ready_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS prs_blocked_count INTEGER DEFAULT 0`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS stale_review_count INTEGER DEFAULT 0`,
    // JSONB array of PR numbers currently flagged stale-reviewed, so the UI
    // can link straight to each affected PR instead of the repo's generic
    // PR list. Populated alongside stale_review_count during sync.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS stale_review_pr_numbers JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS zombie_branch_count INTEGER DEFAULT 0`,

    // repos: open issue category counts (lib/issue-categories.ts). NULL = not synced yet.
    `ALTER TABLE repos ADD COLUMN IF NOT EXISTS issue_category_counts JSONB`,

    // repos: identity keyed by full_name (owner/name) so repos with the same
    // short name across different owners don't share state. Drop the UNIQUE on
    // `name` (it would block inserting a second repo with a colliding short
    // name) and make `full_name` the conflict target for upserts.
    `ALTER TABLE repos DROP CONSTRAINT IF EXISTS repos_name_key`,
    `ALTER TABLE repos ADD CONSTRAINT repos_full_name_key UNIQUE (full_name)`,

    // GitHub repo rename nitsuah/overseer -> nitsuah/vigil. sync upserts on
    // full_name, so without this the next sync would insert a SECOND row and
    // orphan the original's tasks/roadmap/snapshots/repo_access grants. Runs
    // only if the old row exists and the new one doesn't yet, so it is a no-op
    // on fresh databases and on every re-run.
    `UPDATE repos
       SET name = 'vigil',
           full_name = 'nitsuah/vigil',
           url = REPLACE(url, 'github.com/nitsuah/overseer', 'github.com/nitsuah/vigil')
     WHERE full_name = 'nitsuah/overseer'
       AND NOT EXISTS (SELECT 1 FROM repos r2 WHERE r2.full_name = 'nitsuah/vigil')`,

    // doc_status
    `ALTER TABLE doc_status ADD COLUMN IF NOT EXISTS template_version TEXT`,
    `ALTER TABLE doc_status DROP CONSTRAINT IF EXISTS doc_status_doc_type_check`,

    // tasks
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS subsection TEXT`,
    // cross-repo open-task rollup (get_open_tasks / PMO Open work)
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority TEXT CHECK (priority IN ('P0', 'P1', 'P2', 'P3'))`,
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS owner TEXT`,

    // roadmap_items: DEV-flow handoff linkage (link a roadmap item to a
    // tracked PR and/or an Agent Task Queue entry)
    `ALTER TABLE roadmap_items ADD COLUMN IF NOT EXISTS linked_pr_number INTEGER`,
    `ALTER TABLE roadmap_items ADD COLUMN IF NOT EXISTS agent_task_id TEXT`,

    // users: table + RLS (must precede any query that references this table)
    `CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      github_id TEXT NOT NULL UNIQUE,
      github_username TEXT NOT NULL UNIQUE,
      last_sync_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    `ALTER TABLE users ENABLE ROW LEVEL SECURITY`,
    `ALTER TABLE users FORCE ROW LEVEL SECURITY`,
    `DO $$ BEGIN
      CREATE POLICY allow_access_to_own_user_record ON users FOR ALL USING (github_id = current_setting('app.current_github_id', true));
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,

    // indexes
    `CREATE INDEX IF NOT EXISTS idx_repos_health_score ON repos(health_score)`,
    `CREATE INDEX IF NOT EXISTS idx_repos_coverage_score ON repos(coverage_score)`,
    `CREATE INDEX IF NOT EXISTS idx_repos_last_commit ON repos(last_commit_date)`,
    `CREATE INDEX IF NOT EXISTS idx_repos_contributor_count ON repos(contributor_count)`,
    `CREATE INDEX IF NOT EXISTS idx_repos_security_policy ON repos(has_security_policy)`,
    `CREATE INDEX IF NOT EXISTS idx_repos_security_last_checked ON repos(security_last_checked)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_subsection ON tasks(subsection)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_open_priority ON tasks(priority) WHERE status <> 'done'`,

    // agent_tasks: the durable agent task queue (lib/agent-queue.ts). A task
    // stays 'queued' until a runtime accepts it.
    `CREATE TABLE IF NOT EXISTS agent_tasks (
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_agent_tasks_owner ON agent_tasks(submitted_by_id, status, created_at)`,

    // agent_task_receipts: persistent log of agent task queue runs (session
    // receipts): one row per task that left the queue for a runtime or failed.
    `CREATE TABLE IF NOT EXISTS agent_task_receipts (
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
    )`,
    `ALTER TABLE agent_task_receipts ADD COLUMN IF NOT EXISTS submitted_by_id TEXT`,
    `CREATE INDEX IF NOT EXISTS idx_agent_task_receipts_submitted_by_id ON agent_task_receipts(submitted_by_id)`,
    `CREATE INDEX IF NOT EXISTS idx_agent_task_receipts_created ON agent_task_receipts(created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_agent_task_receipts_type ON agent_task_receipts(type)`,

    // repo_snapshots: time-series of per-repo signals so velocity and
    // technical-debt can be trended over rolling quarters. One row per sync.
    `CREATE TABLE IF NOT EXISTS repo_snapshots (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      repo_id UUID REFERENCES repos(id) ON DELETE CASCADE,
      commit_frequency NUMERIC,
      avg_pr_merge_time_hours NUMERIC,
      health_score INTEGER,
      open_prs INTEGER,
      total_loc INTEGER,
      captured_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_repo_snapshots_repo_captured ON repo_snapshots(repo_id, captured_at)`,

    // user_ai_keys: BYOK — one row per signed-in user who has opted to use
    // their own AI provider key instead of the app's shared/default one.
    // api_key_encrypted is AES-256-GCM ciphertext (lib/byok-crypto.ts); the
    // plaintext key is never persisted. Keyed by email (the same identity
    // NextAuth session.user.email already namespaces client-side chat
    // threads by) rather than the `users` table's github_id, since a
    // session can reach this table before any users-table sync has run.
    `CREATE TABLE IF NOT EXISTS user_ai_keys (
      user_email TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      api_key_encrypted TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,

    // shared_key_rate_limits: shared (cross-instance) fixed-window counter
    // backing checkAuthedSharedKeyRateLimit's replacement in lib/repo-chat.ts
    // (reserveAuthedSharedKeySlot / releaseAuthedSharedKeySlot). Replaces a
    // process-local Map that under-enforced across Netlify's per-invocation
    // serverless instances -- every instance now reads/writes the same row,
    // and the INSERT ... ON CONFLICT DO UPDATE in reserveAuthedSharedKeySlot
    // takes a per-row lock so concurrent requests for the same user
    // serialize instead of racing. `reset_at_ms` is the epoch-ms end of the
    // user's current fixed window (compared/rolled in application code, not
    // an actual TTL/expiry column -- rows are small and keyed one-per-user,
    // so they are left in place rather than reaped).
    `CREATE TABLE IF NOT EXISTS shared_key_rate_limits (
      user_email TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      reset_at_ms BIGINT NOT NULL,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,

    // sync_progress: persistent tracking for background sync operations
    // Replaces the in-memory Map that was lost across serverless invocations.
    `CREATE TABLE IF NOT EXISTS sync_progress (
      session_id TEXT PRIMARY KEY,
      github_user_id TEXT NOT NULL,
      total_repos INTEGER NOT NULL DEFAULT 0,
      completed_repos INTEGER NOT NULL DEFAULT 0,
      current_repo TEXT NOT NULL DEFAULT '',
      phase TEXT NOT NULL DEFAULT 'metadata',
      started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sync_progress_github_user ON sync_progress(github_user_id)`,

    // Client-driven chunked sync (#305): the run's work queue and cursor live
    // in the row so each batch request is self-contained and a reload can
    // resume. Rows from before this have queue NULL and are restartable.
    `ALTER TABLE sync_progress ADD COLUMN IF NOT EXISTS queue JSONB`,
    `ALTER TABLE sync_progress ADD COLUMN IF NOT EXISTS cursor INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE sync_progress ADD COLUMN IF NOT EXISTS failed_repos INTEGER NOT NULL DEFAULT 0`,

    // repo_access: which signed-in GitHub users have confirmed access to a
    // given (private) repo, as of their last sync/add. See lib/repo-access.ts
    // and database/schema.sql for the full rationale -- `repos` is a single
    // shared table with no per-row owner, so a private repo's visibility is
    // gated by this table rather than by the repo simply existing.
    `CREATE TABLE IF NOT EXISTS repo_access (
      repo_id UUID NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
      github_user_id TEXT NOT NULL,
      granted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      PRIMARY KEY (repo_id, github_user_id)
    )`,

    // Grants lapse unless re-verified against GitHub (lib/repo-access.ts).
    `ALTER TABLE repo_access ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()`,

    // repo_relationships: durable, directed cross-repo edges ("agent-board
    // calls bb-mcp") with the context and evidence behind them. Endpoints are
    // lower-cased owner/repo TEXT, not repo FKs, so an edge can point at an
    // untracked repo. See lib/relationships.ts.
    `CREATE TABLE IF NOT EXISTS repo_relationships (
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_repo_relationships_target ON repo_relationships(target)`,
    // Delivery metrics (vigil#456): mirrors database/schema.sql.
    `CREATE TABLE IF NOT EXISTS gh_issues (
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
      )`,
    `CREATE INDEX IF NOT EXISTS idx_gh_issues_closed_at ON gh_issues(repo_id, closed_at)`,
    `CREATE TABLE IF NOT EXISTS gh_prs (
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
      )`,
    `CREATE INDEX IF NOT EXISTS idx_gh_prs_merged_at ON gh_prs(repo_id, merged_at)`,
    `CREATE TABLE IF NOT EXISTS weekly_rollups (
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
      )`,
    `CREATE TABLE IF NOT EXISTS metrics_sync_state (
        repo_id UUID PRIMARY KEY REFERENCES repos(id) ON DELETE CASCADE,
        last_synced_at TIMESTAMP WITH TIME ZONE NOT NULL
      )`,
];
