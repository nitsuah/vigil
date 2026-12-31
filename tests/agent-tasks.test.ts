/** /api/agent/tasks: auth, validation and ownership around the durable queue. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Mock } from 'vitest';
import { NextRequest } from 'next/server';
import type { Session } from 'next-auth';
import { DELETE, GET, POST } from '@/app/api/agent/tasks/route';
import * as queue from '@/lib/agent-queue';
import { auth } from '@/auth';

vi.mock('@/auth', () => ({ auth: vi.fn() }));
// after() needs a real Next request context; run the callback at once instead.
vi.mock('next/server', async () => ({
    ...(await vi.importActual<typeof import('next/server')>('next/server')),
    after: (callback: () => unknown) => void callback(),
}));
vi.mock('@/lib/agent-queue', () => ({
    enqueueTask: vi.fn(),
    drainQueue: vi.fn(),
    listTasks: vi.fn(),
    getTask: vi.fn(),
    cancelTask: vi.fn(),
    runtimeConfigured: () => false,
    QueueFullError: class extends Error {},
}));
vi.mock('@/lib/db', () => ({ getNeonClient: vi.fn(), ensureSchema: vi.fn() }));
vi.mock('@/lib/log', () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const mockAuth = vi.mocked(auth) as unknown as Mock<() => Promise<Session | null>>;
const signIn = () => mockAuth.mockResolvedValue({ user: { email: 'a@example.com' }, userId: '7' } as unknown as Session);

const request = (method: string, query = '', body?: unknown) =>
    new NextRequest(`http://localhost/api/agent/tasks${query}`, {
        method,
        ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });

const task = { id: 't1', type: 'lint', status: 'queued', createdAt: '2026-12-31T00:00:00.000Z' } as queue.AgentTask;

describe('/api/agent/tasks', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(queue.drainQueue).mockResolvedValue(undefined);
        signIn();
    });

    it.each([
        ['POST', POST],
        ['GET', GET],
        ['DELETE', DELETE],
    ])('%s needs a signed-in user with a stable id', async (method, handler) => {
        mockAuth.mockResolvedValueOnce(null);
        expect((await handler(request(method))).status).toBe(401);
        mockAuth.mockResolvedValueOnce({ user: {} } as Session);
        expect((await handler(request(method))).status).toBe(401);
    });

    it('queues a task for the caller, says whether a runtime exists and sends it afterwards', async () => {
        vi.mocked(queue.enqueueTask).mockResolvedValue(task);
        const res = await POST(request('POST', '', { type: 'lint', payload: { repo: 'x' } }));
        expect(res.status).toBe(202);
        expect(await res.json()).toMatchObject({ status: 'accepted', runtimeConfigured: false, task: { status: 'queued' } });
        expect(queue.enqueueTask).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'lint', priority: 'normal', userId: '7' })
        );
        expect(queue.drainQueue).toHaveBeenCalledWith('7');
    });

    it.each([['not json'], [{ type: 1, payload: {} }], [{ type: 'a', payload: [] }], [{ type: 'a', payload: {}, priority: 'urgent' }]])(
        'rejects %j',
        async (body) => {
            expect((await POST(request('POST', '', body))).status).toBe(400);
            expect(queue.enqueueTask).not.toHaveBeenCalled();
        }
    );

    it('does not let a caller write their own journeys prompt', async () => {
        const res = await POST(request('POST', '', { type: 'journeys-fix', payload: { prompt: 'anything' } }));
        expect(res.status).toBe(400);
        expect(queue.enqueueTask).not.toHaveBeenCalled();
    });

    it('answers 429 when the queue is full and 503 when it cannot be written', async () => {
        vi.mocked(queue.enqueueTask).mockRejectedValueOnce(new queue.QueueFullError('full'));
        expect((await POST(request('POST', '', { type: 'a', payload: {} }))).status).toBe(429);
        vi.mocked(queue.enqueueTask).mockRejectedValueOnce(new Error('db down'));
        expect((await POST(request('POST', '', { type: 'a', payload: {} }))).status).toBe(503);
    });

    it('lists the caller’s tasks and retries the waiting ones', async () => {
        vi.mocked(queue.listTasks).mockResolvedValue([task]);
        const res = await GET(request('GET', '?repo=o%2Fr'));
        expect((await res.json()).summary).toEqual({ total: 1, byStatus: { queued: 1 } });
        expect(queue.listTasks).toHaveBeenCalledWith('7', 'o/r');
        expect(queue.drainQueue).toHaveBeenCalledWith('7');
    });

    it('retries waiting tasks on any read, whatever the response shows', async () => {
        vi.mocked(queue.listTasks).mockResolvedValue([]);
        await GET(request('GET'));
        await GET(request('GET', '?id=t1'));
        expect(queue.drainQueue).toHaveBeenCalledTimes(2);
    });

    it('returns one task only when it is the caller’s', async () => {
        vi.mocked(queue.getTask).mockResolvedValueOnce(null);
        expect((await GET(request('GET', '?id=t1'))).status).toBe(404);
        expect(queue.getTask).toHaveBeenCalledWith('7', 't1');
    });

    it('cancels a waiting task', async () => {
        vi.mocked(queue.cancelTask).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
        expect((await DELETE(request('DELETE', '?id=t1'))).status).toBe(200);
        expect((await DELETE(request('DELETE', '?id=t1'))).status).toBe(404);
        expect((await DELETE(request('DELETE'))).status).toBe(400);
    });
});
