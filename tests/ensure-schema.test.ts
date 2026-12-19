import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEMA_MIGRATIONS } from '../lib/schema-migrations';

type Db = Parameters<(typeof import('../lib/db'))['ensureSchema']>[0];

const pgError = (code: string, message: string) => Object.assign(new Error(message), { code });

function fakeDb(versionCheck: () => Promise<unknown[]>, transaction = vi.fn(async () => [])) {
    const query = vi.fn((sql: string) => (sql.startsWith('SELECT 1 FROM vigil_schema_versions') ? versionCheck() : sql));
    return { query, transaction, db: { query, transaction } as unknown as Db };
}

describe('ensureSchema', () => {
    // schemaEnsured is per module instance, like a fresh Workers isolate.
    let ensureSchema: (typeof import('../lib/db'))['ensureSchema'];
    beforeEach(async () => {
        vi.resetModules();
        ({ ensureSchema } = await import('../lib/db'));
    });

    it('costs one query and runs no DDL when this version is recorded', async () => {
        const fake = fakeDb(async () => [{ found: 1 }]);

        await ensureSchema(fake.db);
        await ensureSchema(fake.db);

        expect(fake.query).toHaveBeenCalledTimes(1);
        expect(fake.transaction).not.toHaveBeenCalled();
    });

    it('migrates in one locked transaction when the version table is missing', async () => {
        const fake = fakeDb(async () => { throw pgError('42P01', 'relation does not exist'); });

        await ensureSchema(fake.db);

        expect(fake.transaction).toHaveBeenCalledTimes(1);
        const statements = (fake.transaction.mock.calls[0] as unknown as [string[]])[0];
        expect(statements).toHaveLength(SCHEMA_MIGRATIONS.length + 3);
        expect(statements[0]).toContain('pg_advisory_xact_lock');
        expect(statements.at(-1)).toContain('INSERT INTO vigil_schema_versions');
    });

    it('does not migrate when the version check fails for another reason', async () => {
        const fake = fakeDb(async () => { throw pgError('57P01', 'connection terminated'); });

        await expect(ensureSchema(fake.db)).rejects.toThrow('connection terminated');
        expect(fake.transaction).not.toHaveBeenCalled();
    });

    it('retries the whole transaction after a deadlock', async () => {
        const transaction = vi.fn(async () => [])
            .mockRejectedValueOnce(pgError('40P01', 'deadlock detected'));
        const fake = fakeDb(async () => [], transaction);

        await ensureSchema(fake.db);

        expect(transaction).toHaveBeenCalledTimes(2);
    });

    it('gives up after three deadlocks without replaying statements one by one', async () => {
        const transaction = vi.fn(async (): Promise<never[]> => { throw pgError('40P01', 'deadlock detected'); });
        const fake = fakeDb(async () => [], transaction);

        await expect(ensureSchema(fake.db)).rejects.toThrow('deadlock detected');

        expect(transaction).toHaveBeenCalledTimes(3);
        // The version check, plus statements built for the transactions only.
        const executedAlone = fake.query.mock.calls.filter(([sql]) => sql.startsWith('ALTER TABLE'));
        expect(executedAlone).toHaveLength(0);
    });

    it('surfaces any other migration error immediately', async () => {
        const transaction = vi.fn(async (): Promise<never[]> => { throw pgError('42601', 'syntax error'); });
        const fake = fakeDb(async () => [], transaction);

        await expect(ensureSchema(fake.db)).rejects.toThrow('syntax error');
        expect(transaction).toHaveBeenCalledTimes(1);
    });
});
