import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { SCHEMA_MIGRATIONS } from './schema-migrations';
import logger from './log';

// Neon serverless Postgres client
export function getNeonClient() {
    // Netlify's Neon integration uses NETLIFY_DATABASE_URL
    // Local development uses DATABASE_URL from .env.local
    const databaseUrl = process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL;
    if (!databaseUrl) {
        throw new Error('DATABASE_URL or NETLIFY_DATABASE_URL not configured');
    }
    return neon(databaseUrl);
}

let schemaEnsured = false;

/** Identifies this build's migration list; any edit to it changes the version. */
export const SCHEMA_VERSION = createHash('sha256')
    .update(JSON.stringify(SCHEMA_MIGRATIONS))
    .digest('hex')
    .slice(0, 16);

const SCHEMA_VERSION_TABLE = 'vigil_schema_versions';
// Arbitrary constant: the advisory lock every migrating request takes.
const SCHEMA_LOCK_KEY = 727_274_001;
const MIGRATION_ATTEMPTS = 3;

/**
 * Runs one migration statement, ignoring duplicate column/table/object errors.
 * It does nothing once `version` is recorded, so a request that waited on the
 * migration lock doesn't repeat the DDL the lock holder just committed.
 */
export function wrapMigration(statement: string, version: string): string {
    return (
        `DO $vigil_mig$ BEGIN IF EXISTS (SELECT 1 FROM ${SCHEMA_VERSION_TABLE} WHERE version = '${version}') THEN RETURN; END IF; ` +
        `BEGIN EXECUTE $vigil_stmt$${statement}$vigil_stmt$; ` +
        'EXCEPTION WHEN duplicate_column OR duplicate_table OR duplicate_object THEN NULL; END; END $vigil_mig$'
    );
}

// @neondatabase/serverless's HTTP driver has no built-in query timeout, and
// its tagged-template call form (the one used throughout this codebase, e.g.
// persistReceipt in app/api/agent/tasks/route.ts) exposes no abort/signal
// hook to pass one in. A hung request -- a Neon-side stall, a bad network
// path -- would otherwise block whatever awaited it forever. For
// processQueue specifically, that means runnerActive never resets and every
// later-enqueued task stalls behind it for the rest of that warm instance's
// life. Racing the query against a timer bounds *wait time*: the caller is
// guaranteed to get control back within NEON_QUERY_TIMEOUT_MS regardless of
// what the underlying HTTP request is doing (it isn't cancelled, so it may
// keep running in the background -- this trades a small amount of wasted
// background work for guaranteed forward progress, which is the actual
// requirement here).
export const NEON_QUERY_TIMEOUT_MS = 10_000;

export async function withQueryTimeout<T>(
    promise: Promise<T>,
    label: string,
    ms: number = NEON_QUERY_TIMEOUT_MS,
): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error(`${label} timed out after ${ms}ms`)),
            ms,
        );
    });

    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer!);
    }
}

async function isSchemaCurrent(db: ReturnType<typeof getNeonClient>): Promise<boolean> {
    try {
        const rows = await withQueryTimeout(
            db.query(`SELECT 1 FROM ${SCHEMA_VERSION_TABLE} WHERE version = $1`, [SCHEMA_VERSION]),
            'schema version check',
        );
        return (rows as unknown[]).length > 0;
    } catch (error) {
        // 42P01 = undefined_table: no migration has recorded a version yet.
        if ((error as { code?: string }).code === '42P01') return false;
        throw error;
    }
}

/** One transaction (one subrequest). The advisory lock lets only one migration run at a time. */
function applyMigrations(db: ReturnType<typeof getNeonClient>) {
    return db.transaction([
        db.query(`SELECT pg_advisory_xact_lock(${SCHEMA_LOCK_KEY})`),
        db.query(
            `CREATE TABLE IF NOT EXISTS ${SCHEMA_VERSION_TABLE} (version TEXT PRIMARY KEY, applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())`,
        ),
        ...SCHEMA_MIGRATIONS.map((statement) => db.query(wrapMigration(statement, SCHEMA_VERSION))),
        db.query(`INSERT INTO ${SCHEMA_VERSION_TABLE} (version) VALUES ($1) ON CONFLICT DO NOTHING`, [SCHEMA_VERSION]),
    ]);
}

/**
 * Applies SCHEMA_MIGRATIONS so the live database self-heals when code starts
 * relying on columns/indexes that haven't been added to production yet.
 *
 * A new isolate normally costs one SELECT: DDL runs only when this build's
 * SCHEMA_VERSION isn't recorded. Replaying every ALTER TABLE per isolate took
 * exclusive locks on request paths and deadlocked concurrent requests, and the
 * old statement-by-statement fallback could run past the Workers subrequest limit.
 *
 * Only the boolean is shared between requests. Don't share the in-flight
 * promise: Workers cancels a request that awaits another request's I/O.
 */
export async function ensureSchema(db: ReturnType<typeof getNeonClient>): Promise<void> {
    if (schemaEnsured) return;
    if (await isSchemaCurrent(db)) {
        schemaEnsured = true;
        return;
    }

    for (let attempt = 1; ; attempt++) {
        try {
            await withQueryTimeout(applyMigrations(db), 'schema migration');
            break;
        } catch (error) {
            // 40P01 = deadlock_detected: DDL can still collide with live traffic
            // the one time a new version is applied. Postgres rolled it all back.
            if ((error as { code?: string }).code !== '40P01' || attempt >= MIGRATION_ATTEMPTS) throw error;
            logger.warn(`Schema migration deadlocked; retrying (attempt ${attempt + 1} of ${MIGRATION_ATTEMPTS})`);
        }
    }

    schemaEnsured = true;
}

// Database types
export interface Repo {
    id: string;
    name: string;
    full_name: string;
    description: string | null;
    language: string | null;
    stars: number;
    forks: number;
    open_issues: number;
    branches_count: number;
    url: string;
    homepage: string | null;
    topics: string[];
    last_synced: string;
    created_at: string;
    updated_at: string;
    is_hidden: boolean;
    health_score: number;
    testing_status: string | null;
    coverage_score: number | null;
    ai_summary: string | null;
    ai_summary_generated_at: string | null;
    last_commit_date: string | null;
    open_prs: number;
    prs_ready_count: number;
    prs_blocked_count: number;
    stale_review_count: number;
    stale_review_pr_numbers: number[] | null;
    zombie_branch_count: number;
    token_density: number | null;
    comment_to_code_ratio: number | null;
    open_issues_count: number;
    readme_last_updated: string | null;
}

export interface Task {
    id: string;
    repo_id: string;
    task_id: string;
    title: string;
    status: 'todo' | 'in-progress' | 'done';
    section: string | null;
    created_at: string;
    updated_at: string;
}

export interface RoadmapItem {
    id: string;
    repo_id: string;
    title: string;
    quarter: string | null;
    status: 'planned' | 'in-progress' | 'completed';
    priority: 'low' | 'medium' | 'high' | null;
    created_at: string;
    updated_at: string;
}

export interface Metric {
    id: string;
    repo_id: string;
    metric_name: string;
    value: number;
    unit: string | null;
    timestamp: string;
}

export interface DocStatus {
    id: string;
    repo_id: string;
    doc_type: 'readme' | 'roadmap' | 'tasks' | 'changelog' | 'contributing' | 'metrics' | 'other';
    exists: boolean;
    last_checked: string;
}
