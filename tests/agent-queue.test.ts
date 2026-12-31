/** lib/agent-queue.ts: what a drain does with each dispatch outcome. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DispatchError, motorPoolBridge, RuntimeUnavailableError } from '@/lib/agent-bridge';
import { drainQueue, enqueueTask, MAX_QUEUED_PER_USER, QueueFullError } from '@/lib/agent-queue';

/** Every statement and its values; `rows` answers by the first matching fragment. */
let calls: { sql: string; values: unknown[] }[] = [];
let rows: [string, unknown[]][] = [];
const db = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?').replace(/\s+/g, ' ');
    calls.push({ sql, values });
    return Promise.resolve(rows.find(([fragment]) => sql.includes(fragment))?.[1] ?? []);
};
vi.mock('@/lib/db', () => ({
    getNeonClient: () => db,
    ensureSchema: vi.fn(),
    withQueryTimeout: (promise: Promise<unknown>) => promise,
}));
vi.mock('@/lib/log', () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const row = {
    id: 't1', type: 'lint', priority: 'normal', status: 'in_progress', payload: {},
    created_at: '2026-12-31T00:00:00Z', updated_at: '2026-12-31T00:00:00Z',
};
const settled = () => calls.find((c) => c.sql.includes('SET status = ?, result'));
const receipt = () => calls.find((c) => c.sql.includes('INSERT INTO agent_task_receipts'));

describe('drainQueue', () => {
    const dispatch = vi.spyOn(motorPoolBridge, 'dispatch');

    beforeEach(() => {
        vi.stubEnv('MOTOR_POOL_URL', 'http://motor-pool.test');
        calls = [];
        dispatch.mockReset();
        rows = [
            ["status = 'queued' ORDER BY", [{ id: 't1' }, { id: 't2' }]],
            ["SET status = 'in_progress'", [row]],
            ['SET status = ?, result', [row]],
        ];
    });
    afterEach(() => vi.unstubAllEnvs());

    it('does nothing without a runtime: tasks stay queued', async () => {
        vi.stubEnv('MOTOR_POOL_URL', '');
        await drainQueue('7');
        expect(calls).toEqual([]);
    });

    it('marks a delivered task dispatched and writes its receipt', async () => {
        dispatch.mockResolvedValue({ motorPoolSessionId: 's1' });
        await drainQueue('7');
        expect(settled()!.values[0]).toBe('dispatched');
        expect(receipt()).toBeTruthy();
    });

    it('puts the task back and stops when the runtime is unreachable', async () => {
        dispatch.mockRejectedValue(new RuntimeUnavailableError('unreachable'));
        await drainQueue('7');
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(settled()!.values.slice(0, 3)).toEqual(['queued', null, 'unreachable']);
        expect(receipt()).toBeUndefined();
    });

    it('fails a task that may already be in the runtime, keeping the session id', async () => {
        dispatch.mockRejectedValue(new DispatchError('unconfirmed', 's9'));
        await drainQueue('7');
        expect(settled()!.values.slice(0, 2)).toEqual(['failed', '{"motorPoolSessionId":"s9"}']);
    });

    it('skips a task another drain claimed first', async () => {
        rows = [["status = 'queued' ORDER BY", [{ id: 't1' }]]];
        await drainQueue('7');
        expect(dispatch).not.toHaveBeenCalled();
    });
});

describe('enqueueTask', () => {
    it('refuses once too many tasks are waiting', async () => {
        calls = [];
        rows = [['SELECT COUNT', [{ count: MAX_QUEUED_PER_USER }]]];
        await expect(enqueueTask({ type: 'a', payload: {}, priority: 'normal', userId: '7' })).rejects.toBeInstanceOf(QueueFullError);
        expect(calls.some((c) => c.sql.includes('INSERT'))).toBe(false);
    });
});
