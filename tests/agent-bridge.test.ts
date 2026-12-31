/**
 * lib/agent-bridge.ts: delivery to the agent runtime. The queue retries only
 * what throws RuntimeUnavailableError, so anything that may have reached the
 * runtime must throw DispatchError instead.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    DispatchError,
    getMotorPoolBaseUrl,
    motorPoolBridge,
    RuntimeUnavailableError,
    type DispatchableTask,
} from '@/lib/agent-bridge';

vi.mock('@/lib/log', () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const task: DispatchableTask = { id: 'task-1', type: 'lint', payload: { repo: 'vigil' }, priority: 'normal' };

const reply = (body: unknown, status = 200) =>
    ({ ok: status < 300, status, json: () => Promise.resolve(body) }) as unknown as Response;

describe('motorPoolBridge.dispatch', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn());
        vi.stubEnv('MOTOR_POOL_URL', 'http://motor-pool.test/');
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it('has no runtime unless MOTOR_POOL_URL is set, and makes no request without one', async () => {
        vi.stubEnv('MOTOR_POOL_URL', '');
        expect(getMotorPoolBaseUrl()).toBeNull();
        await expect(motorPoolBridge.dispatch(task)).rejects.toBeInstanceOf(RuntimeUnavailableError);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('creates a session, delivers the task and reports the session id', async () => {
        vi.mocked(fetch)
            .mockResolvedValueOnce(reply({ session: { id: 'sess-abc' } }))
            .mockResolvedValueOnce(reply({}));
        const result = await motorPoolBridge.dispatch(task);
        expect(result.motorPoolSessionId).toBe('sess-abc');
        expect(vi.mocked(fetch).mock.calls[1][0]).toBe('http://motor-pool.test/api/sessions/sess-abc/message');
    });

    it.each([
        ['cannot be reached', () => Promise.reject(new Error('ECONNREFUSED'))],
        ['answers 503', () => Promise.resolve(reply({}, 503))],
        ['is not an agent runtime (404)', () => Promise.resolve(reply({}, 404))],
    ])('leaves the task retryable when the runtime %s', async (_name, respond) => {
        vi.mocked(fetch).mockImplementationOnce(respond);
        await expect(motorPoolBridge.dispatch(task)).rejects.toBeInstanceOf(RuntimeUnavailableError);
    });

    it.each([400, 413, 422])('fails a task the runtime rejects with %i', async (status) => {
        vi.mocked(fetch).mockResolvedValueOnce(reply({}, status));
        await expect(motorPoolBridge.dispatch(task)).rejects.toBeInstanceOf(DispatchError);
    });

    it.each([
        ['has no session id', () => Promise.resolve(reply({}, 201))],
        ['is unreadable', () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new Error('html')) } as unknown as Response)],
    ])('never retries when a successful creation reply %s', async (_name, respond) => {
        vi.mocked(fetch).mockImplementationOnce(respond);
        await expect(motorPoolBridge.dispatch(task)).rejects.toBeInstanceOf(DispatchError);
    });

    it.each([
        ['is refused', () => Promise.resolve(reply({}, 500))],
        ['is not confirmed', () => Promise.reject(new Error('timed out'))],
    ])('never retries once a session exists and delivery %s', async (_name, respond) => {
        vi.mocked(fetch).mockResolvedValueOnce(reply({ id: 'sess-1' })).mockImplementationOnce(respond);
        const error = await motorPoolBridge.dispatch(task).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(DispatchError);
        expect((error as DispatchError).sessionId).toBe('sess-1');
    });
});
