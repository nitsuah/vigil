/**
 * Runs tasks one at a time, in the order they were added. The dashboard uses it
 * for single-repo syncs: a click on each of ten rows used to start ten syncs at
 * once, which collided in the database.
 */
export function createKeyedSerialQueue() {
    const keys = new Set<string>();
    let tail: Promise<unknown> = Promise.resolve();

    return {
        /** True while any task is running or waiting. */
        isBusy: (): boolean => keys.size > 0,
        has: (key: string): boolean => keys.has(key),
        /** Adds a task. A key that is already running or waiting is ignored. */
        add(key: string, task: () => Promise<void>): Promise<void> {
            if (keys.has(key)) return Promise.resolve();
            keys.add(key);
            const run = tail.then(task).finally(() => keys.delete(key));
            // A failed task must not stop the ones behind it.
            tail = run.catch(() => undefined);
            return run;
        },
    };
}
