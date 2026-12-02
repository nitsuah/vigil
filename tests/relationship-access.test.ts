import { beforeEach, describe, expect, it, vi } from 'vitest';
import { relationshipScope } from '@/lib/relationship-access';
import { getAccessibleRepoIds } from '@/lib/repo-access';

vi.mock('@/lib/repo-access', () => ({ getAccessibleRepoIds: vi.fn() }));

const rows = [
    { id: '1', name: 'App', full_name: 'Me/App' },
    { id: '2', name: 'Secret', full_name: 'Other/Secret' },
];
const db = vi.fn(async () => rows);
type Db = Parameters<typeof relationshipScope>[0];
const scopeFor = (user?: string) => relationshipScope(db as unknown as Db, user);

describe('relationshipScope', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns known repos, names set, and allows checker when user has access to id 1 only', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set(['1']));
        const scope = await scopeFor('user-123');

        expect(scope.known).toEqual([{ name: 'App', full_name: 'Me/App' }]);
        expect(scope.names).toEqual(new Set(['me/app']));

        expect(getAccessibleRepoIds).toHaveBeenCalledTimes(1);
        expect(getAccessibleRepoIds).toHaveBeenCalledWith(db, 'user-123');
    });

    it('allows returns true when source is in accessible names', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set(['1']));
        const scope = await scopeFor('user-123');

        expect(scope.allows({ source: 'me/app', target: 'other/secret' })).toBe(true);
    });

    it('allows returns true when target is in accessible names', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set(['1']));
        const scope = await scopeFor('user-123');

        expect(scope.allows({ source: 'other/secret', target: 'me/app' })).toBe(true);
    });

    it('allows returns false when neither source nor target is in accessible names', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set(['1']));
        const scope = await scopeFor('user-123');

        expect(scope.allows({ source: 'other/secret', target: 'another/private' })).toBe(false);
    });

    it('with empty access set: known is empty, names is empty, and allows returns false', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set());
        const scope = await scopeFor('user-123');

        expect(scope.known).toEqual([]);
        expect(scope.names).toEqual(new Set());

        expect(scope.allows({ source: 'me/app', target: 'other/secret' })).toBe(false);
    });

    it('passes an undefined user through, so the access check decides what a signed-out caller sees', async () => {
        vi.mocked(getAccessibleRepoIds).mockResolvedValue(new Set());
        const scope = await scopeFor(undefined);

        expect(getAccessibleRepoIds).toHaveBeenCalledWith(db, undefined);
        expect(scope.known).toEqual([]);
    });

    it('rejects when the access check fails, instead of returning a scope', async () => {
        vi.mocked(getAccessibleRepoIds).mockRejectedValue(new Error('db down'));

        await expect(scopeFor('user-123')).rejects.toThrow('db down');
    });
});
