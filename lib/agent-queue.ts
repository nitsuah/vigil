/**
 * The durable agent task queue. A task stays queued until a runtime accepts it;
 * vigil never runs or imitates the work itself.
 */
import { randomUUID } from 'node:crypto';
import {
    DispatchError,
    DEFAULT_DISPATCH_TIMEOUT_MS,
    getMotorPoolBaseUrl,
    motorPoolBridge,
    type AgentTaskRecord,
} from '@/lib/agent-bridge';
import { ensureSchema, getNeonClient, withQueryTimeout } from '@/lib/db';
import logger from '@/lib/log';

export type TaskPriority = 'low' | 'normal' | 'high';
export type TaskStatus = 'queued' | 'in_progress' | 'dispatched' | 'failed' | 'cancelled';

export interface AgentTask {
    id: string;
    type: string;
    priority: TaskPriority;
    status: TaskStatus;
    payload: AgentTaskRecord;
    meta: AgentTaskRecord | null;
    result: AgentTaskRecord | null;
    /** Why it failed, or why it is still waiting. */
    error: string | null;
    createdAt: string;
    updatedAt: string;
    startedAt: string | null;
    completedAt: string | null;
}

/** Most tasks one user can have waiting at once. */
export const MAX_QUEUED_PER_USER = 50;
/** Most tasks one drain sends. */
const DRAIN_BATCH = 5;
/** after() work gets about 30s on Workers; a drain aims to end inside this. */
const DRAIN_DEADLINE_MS = 28_000;
/** Cap on each query a drain makes per task. */
const DRAIN_QUERY_MS = 3_000;
/**
 * No task is claimed after this much of a drain: its claim, dispatch, status
 * update and receipt might not finish, and a cut-off claim is failed.
 */
export const DRAIN_BUDGET_MS = DRAIN_DEADLINE_MS - DEFAULT_DISPATCH_TIMEOUT_MS - 3 * DRAIN_QUERY_MS;

export class QueueFullError extends Error {}

export const runtimeConfigured = (): boolean => getMotorPoolBaseUrl() !== null;

const iso = (value: unknown): string | null =>
    value ? new Date(value as string | Date).toISOString() : null;

function toTask(row: Record<string, unknown>): AgentTask {
    return {
        id: row.id as string,
        type: row.type as string,
        priority: row.priority as TaskPriority,
        status: row.status as TaskStatus,
        payload: row.payload as AgentTaskRecord,
        meta: (row.meta ?? null) as AgentTaskRecord | null,
        result: (row.result ?? null) as AgentTaskRecord | null,
        error: (row.error ?? null) as string | null,
        createdAt: iso(row.created_at)!,
        updatedAt: iso(row.updated_at)!,
        startedAt: iso(row.started_at),
        completedAt: iso(row.completed_at),
    };
}

async function database() {
    const db = getNeonClient();
    await withQueryTimeout(ensureSchema(db), 'ensureSchema');
    return db;
}

export async function enqueueTask(input: {
    type: string;
    payload: AgentTaskRecord;
    priority: TaskPriority;
    meta?: AgentTaskRecord;
    userId: string;
    email?: string | null;
}): Promise<AgentTask> {
    const db = await database();
    // The lock serialises one user's submissions, so the limit holds. The
    // count is a later statement: it sees whatever the lock waited for.
    const [, rows] = await db.transaction([
        db`SELECT pg_advisory_xact_lock(hashtext(${`agent_tasks:${input.userId}`}))`,
        db`
            INSERT INTO agent_tasks (id, type, priority, payload, meta, submitted_by_id, submitted_by_email)
            SELECT
                ${randomUUID()}, ${input.type}, ${input.priority}, ${JSON.stringify(input.payload)}::jsonb,
                ${input.meta ? JSON.stringify(input.meta) : null}::jsonb, ${input.userId}, ${input.email ?? null}
            WHERE (
                -- claimed tasks count too: one may come back to the queue
                SELECT COUNT(*) FROM agent_tasks
                WHERE submitted_by_id = ${input.userId} AND status IN ('queued', 'in_progress')
            ) < ${MAX_QUEUED_PER_USER}
            RETURNING *
        `,
    ]);
    const row = (rows as Record<string, unknown>[])[0];
    if (!row) {
        throw new QueueFullError(`You already have ${MAX_QUEUED_PER_USER} tasks waiting; cancel some first`);
    }
    return toTask(row);
}

export async function getTask(userId: string, id: string): Promise<AgentTask | null> {
    const db = await database();
    const [row] = await db`SELECT * FROM agent_tasks WHERE id = ${id} AND submitted_by_id = ${userId}`;
    return row ? toTask(row) : null;
}

/**
 * The caller's tasks, optionally only those for one repository: every waiting
 * one (they are fewer than the limit), then the newest of the rest.
 */
export async function listTasks(userId: string, repo: string | null = null): Promise<AgentTask[]> {
    const db = await database();
    const rows = await db`
        SELECT * FROM agent_tasks
        WHERE submitted_by_id = ${userId} AND (${repo}::text IS NULL OR payload->>'repo' = ${repo})
        ORDER BY (status = 'queued') DESC, created_at DESC
        LIMIT 100
    `;
    return rows.map(toTask);
}

/** Only a waiting task can be cancelled; one already sent is the runtime's. */
export async function cancelTask(userId: string, id: string): Promise<boolean> {
    const db = await database();
    const rows = await db`
        UPDATE agent_tasks SET status = 'cancelled', error = NULL, completed_at = NOW(), updated_at = NOW()
        WHERE id = ${id} AND submitted_by_id = ${userId} AND status = 'queued'
        RETURNING id
    `;
    return rows.length > 0;
}

/** A durable record of what left the queue. Failing to write it is logged, not fatal. */
async function writeReceipt(db: ReturnType<typeof getNeonClient>, userId: string, row: Record<string, unknown>) {
    const task = toTask(row);
    const sessionId = (task.result?.motorPoolSessionId as string | undefined) ?? null;
    try {
        await withQueryTimeout(
            db`
                INSERT INTO agent_task_receipts (
                    task_id, type, priority, status, payload, meta, result, error,
                    motor_pool_session_id, submitted_by_email, submitted_by_id,
                    created_at, queued_at, started_at, completed_at
                )
                VALUES (
                    ${task.id}, ${task.type}, ${task.priority}, ${task.status},
                    ${JSON.stringify(task.payload)}, ${task.meta ? JSON.stringify(task.meta) : null},
                    ${task.result ? JSON.stringify(task.result) : null}, ${task.error},
                    ${sessionId}, ${(row.submitted_by_email ?? null) as string | null}, ${userId},
                    ${task.createdAt}, ${task.createdAt}, ${task.startedAt}, ${task.completedAt}
                )
            `,
            'receipt insert',
            DRAIN_QUERY_MS
        );
    } catch (error) {
        logger.warn(`[agent-queue] Failed to write the receipt for task ${task.id}:`, error);
    }
}

/**
 * Sends the caller's waiting tasks to the runtime, oldest and highest priority
 * first. Stops at the first sign that no runtime is reachable.
 */
export async function drainQueue(userId: string): Promise<void> {
    const started = Date.now();
    const db = await database();

    // An instance that died mid-send leaves the task claimed. It may have been
    // delivered, so it is failed rather than sent twice.
    const interrupted = await db`
        UPDATE agent_tasks
        SET status = 'failed', error = 'Interrupted while sending; it may or may not have reached the runtime',
            completed_at = NOW(), updated_at = NOW()
        WHERE submitted_by_id = ${userId} AND status = 'in_progress' AND updated_at < NOW() - INTERVAL '5 minutes'
        RETURNING *
    `;
    await Promise.all(interrupted.map((row) => writeReceipt(db, userId, row)));

    if (!runtimeConfigured()) return;

    const waiting = await db`
        SELECT id FROM agent_tasks WHERE submitted_by_id = ${userId} AND status = 'queued'
        ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at
        LIMIT ${DRAIN_BATCH}
    `;

    for (const { id } of waiting) {
        if (Date.now() - started >= DRAIN_BUDGET_MS) return;
        // The claim: of two concurrent drains, only one gets the row back.
        // A Neon query runs each time it is awaited: wrap it so it runs once.
        const claim = Promise.resolve(db`
            UPDATE agent_tasks SET status = 'in_progress', started_at = NOW(), updated_at = NOW()
            WHERE id = ${id as string} AND status = 'queued'
            RETURNING *
        `);
        const [claimed] = await withQueryTimeout(claim, 'task claim', DRAIN_QUERY_MS).catch((cause) => {
            // The query isn't cancelled. If it still claims the task, hand it back: nothing was sent.
            claim
                .then(async ([late]) => {
                    if (!late) return;
                    await db`
                        UPDATE agent_tasks SET status = 'queued', started_at = NULL, updated_at = NOW()
                        WHERE id = ${id as string} AND status = 'in_progress'
                    `;
                })
                .catch(() => {});
            throw cause;
        });
        if (!claimed) continue;
        const task = toTask(claimed);

        let status: TaskStatus = 'dispatched';
        let result: AgentTaskRecord | null = null;
        let error: string | null = null;
        try {
            result = await motorPoolBridge.dispatch({
                id: task.id,
                type: task.type,
                payload: task.payload,
                priority: task.priority,
                meta: task.meta ?? undefined,
            });
        } catch (cause) {
            error = cause instanceof Error ? cause.message : 'Dispatch failed';
            if (cause instanceof DispatchError) {
                status = 'failed';
                result = cause.sessionId ? { motorPoolSessionId: cause.sessionId } : null;
            } else {
                status = 'queued';
            }
        }

        const done = status !== 'queued';
        const [row] = await withQueryTimeout(
            db`
                UPDATE agent_tasks
                SET status = ${status}, result = ${result ? JSON.stringify(result) : null}::jsonb, error = ${error},
                    started_at = CASE WHEN ${done} THEN started_at END,
                    completed_at = CASE WHEN ${done} THEN NOW() END, updated_at = NOW()
                WHERE id = ${task.id}
                RETURNING *
            `,
            'task update',
            DRAIN_QUERY_MS
        );
        if (!done) return;
        await writeReceipt(db, userId, row);
    }
}
