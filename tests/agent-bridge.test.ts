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

    const failed = (code: string) => () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code } }));

    it.each([
        ['refuses the connection', failed('ECONNREFUSED')],
        ['does not resolve', failed('ENOTFOUND')],
        ['answers 404', () => Promise.resolve(reply({}, 404))],
        ['answers 429', () => Promise.resolve(reply({}, 429))],
        [
            'does not resolve on Workers',
            () => Promise.reject(new Error('Network connection failed: failed to lookup address information')),
        ],
        ['answers 503', () => Promise.resolve(reply({}, 503))],
    ])('leaves the task retryable when the runtime %s', async (_name, respond) => {
        vi.mocked(fetch).mockImplementationOnce(respond);
        await expect(motorPoolBridge.dispatch(task)).rejects.toBeInstanceOf(RuntimeUnavailableError);
    });

    it.each([
        ['the connection drops', failed('ECONNRESET')],
        ['the error has no cause', () => Promise.reject(new Error('socket hang up'))],
        ['Workers loses the connection', () => Promise.reject(new Error('Network connection lost.'))],
        ['the runtime answers 500', () => Promise.resolve(reply({}, 500))],
        ['the runtime answers 504', () => Promise.resolve(reply({}, 504))],
    ])('never retries the first request when %s', async (_name, respond) => {
        vi.mocked(fetch).mockImplementationOnce(respond);
        await expect(motorPoolBridge.dispatch(task)).rejects.toThrow(/may or may not have reached the runtime/);
    });

    it('never retries a first request that timed out', async () => {
        vi.mocked(fetch).mockImplementationOnce(
            (_url, init) =>
                new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)))
        );
        const error = await motorPoolBridge.dispatch(task, 5).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(DispatchError);
        expect((error as Error).message).toMatch(/may or may not have reached the runtime/);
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
