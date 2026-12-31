// Dispatch bridge v0 — routes queued Vigil agent tasks to agent-board's
// local model runtime ("motor-pool") and reports the outcome back to the queue.
//
// The queue in app/api/agent/tasks/route.ts owns scheduling and status; this
// module owns the transport. Keeping them separate means a second runtime can
// be added by implementing AgentRuntimeBridge without touching the queue.

import logger from './log';

export type AgentTaskRecord = Record<string, unknown>;

/** The subset of a queued task the bridge needs in order to dispatch it. */
export interface DispatchableTask {
    id: string;
    type: string;
    payload: AgentTaskRecord;
    priority: string;
    meta?: AgentTaskRecord;
}

export interface AgentRuntimeBridge {
    /** Stable identifier reported back to the queue with each result. */
    readonly name: string;
    /**
     * Deliver a task. Throws RuntimeUnavailableError when nothing was delivered
     * and trying again later is safe, DispatchError when it is not.
     */
    dispatch(task: DispatchableTask, timeoutMs?: number): Promise<AgentTaskRecord>;
}

export const DEFAULT_DISPATCH_TIMEOUT_MS = 10_000;

/** Nothing can have reached a runtime: the task stays queued. */
export class RuntimeUnavailableError extends Error {}

/** The runtime rejected the task, or may already have it: never retried. */
export class DispatchError extends Error {
    constructor(message: string, readonly sessionId: string | null = null) {
        super(message);
    }
}

/** null when no runtime is configured. */
export function getMotorPoolBaseUrl(): string | null {
    return process.env.MOTOR_POOL_URL?.trim().replace(/\/$/, '') || null;
}

const UNCONFIRMED = 'It may or may not have reached the runtime';

/**
 * DNS and refused-connection failures: the request never left. Node gives a
 * cause code; Workers only a message, and reports a refused connection like a
 * dropped one, so only its DNS message counts.
 */
const NEVER_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);

function neverSent(error: unknown): boolean {
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    if (typeof cause?.code === 'string') return NEVER_SENT.has(cause.code);
    return error instanceof Error && error.message.includes('failed to lookup address information');
}

/**
 * v0 bridge to agent-board's local model runtime.
 *
 * Creates a session for the task and delivers the task body as the session's
 * first message. Delivery is all vigil learns: the run itself happens in the
 * runtime.
 */
export const motorPoolBridge: AgentRuntimeBridge = {
    name: 'motor-pool',

    async dispatch(task: DispatchableTask, timeoutMs = DEFAULT_DISPATCH_TIMEOUT_MS): Promise<AgentTaskRecord> {
        const baseUrl = getMotorPoolBaseUrl();
        if (!baseUrl) throw new RuntimeUnavailableError('No agent runtime is configured (MOTOR_POOL_URL)');

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
        const post = (path: string, body: unknown) =>
            fetch(`${baseUrl}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal,
            });

        // The first request already carries the task, so only a failure that
        // proves nothing arrived is retried.
        let sessionId: string | null = null;
        try {
            const sessionRes = await post('/api/sessions', {
                name: `overseer-${task.id}`,
                type: task.type,
                payload: task.payload,
                priority: task.priority,
                meta: task.meta ?? {},
            });
            if ([400, 413, 422].includes(sessionRes.status)) {
                throw new DispatchError(`The agent runtime rejected the task (${sessionRes.status})`);
            }
            if ([404, 429, 503].includes(sessionRes.status)) {
                throw new RuntimeUnavailableError(`The agent runtime answered ${sessionRes.status}`);
            }
            if (!sessionRes.ok) {
                throw new DispatchError(`The agent runtime answered ${sessionRes.status}. ${UNCONFIRMED}`);
            }

            const session = (await sessionRes.json().catch(() => null)) as
                | { id?: unknown; session?: { id?: unknown } }
                | null;
            const rawSessionId = session?.session?.id ?? session?.id;
            sessionId = typeof rawSessionId === 'string' && rawSessionId.trim() ? rawSessionId.trim() : null;
            if (!sessionId) throw new DispatchError(`The agent runtime returned no session id. ${UNCONFIRMED}`);

            const messageRes = await post(`/api/sessions/${encodeURIComponent(sessionId)}/message`, {
                message: JSON.stringify({ type: task.type, payload: task.payload }),
            });
            if (!messageRes.ok) {
                throw new DispatchError(`Delivery failed (${messageRes.status}); check session ${sessionId}`, sessionId);
            }

            return { runtime: motorPoolBridge.name, motorPoolSessionId: sessionId, dispatchedAt: new Date().toISOString() };
        } catch (error) {
            if (error instanceof DispatchError || error instanceof RuntimeUnavailableError) throw error;
            logger.warn('[Agent Bridge] runtime request failed:', error);
            if (sessionId) throw new DispatchError(`Delivery was not confirmed; check session ${sessionId}`, sessionId);
            if (neverSent(error)) throw new RuntimeUnavailableError('The agent runtime could not be reached');
            throw new DispatchError(`The request to the agent runtime failed or timed out. ${UNCONFIRMED}`);
        } finally {
            clearTimeout(timeoutId);
        }
    },
};
