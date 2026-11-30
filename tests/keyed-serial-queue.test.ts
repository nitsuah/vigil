import { describe, expect, it } from 'vitest';
import { createKeyedSerialQueue } from '@/lib/keyed-serial-queue';

describe('createKeyedSerialQueue', () => {
    it('runs one task at a time, in order, and ignores a key already queued', async () => {
        const queue = createKeyedSerialQueue();
        const events: string[] = [];
        let releaseFirst!: () => void;

        const first = queue.add('a', async () => {
            events.push('a:start');
            await new Promise<void>((resolve) => { releaseFirst = resolve; });
            events.push('a:end');
        });
        const second = queue.add('b', async () => { events.push('b:start'); });
        await queue.add('b', async () => { events.push('duplicate'); });

        expect(queue.has('b')).toBe(true);
        expect(events).toEqual(['a:start']);

        releaseFirst();
        await Promise.all([first, second]);

        expect(events).toEqual(['a:start', 'a:end', 'b:start']);
        expect(queue.isBusy()).toBe(false);
    });

    it('keeps going after a task fails, and frees its key', async () => {
        const queue = createKeyedSerialQueue();
        const failed = queue.add('a', async () => { throw new Error('boom'); });
        let ran = false;
        const next = queue.add('b', async () => { ran = true; });

        await expect(failed).rejects.toThrow('boom');
        await next;

        expect(ran).toBe(true);
        expect(queue.has('a')).toBe(false);
    });
});
