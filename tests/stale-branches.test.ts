import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { authMock, accessMock, rows, db, octokit, zombieMock } = vi.hoisted(() => {
    const rows = { current: [{ id: 'repo-1' }] as { id: string }[] };
    const db = vi.fn(async (strings: TemplateStringsArray) =>
        strings.join('').includes('SELECT') ? rows.current : []);
    const octokit = {
        repos: { get: vi.fn(), listBranches: {} },
        pulls: { list: vi.fn() },
        git: { getRef: vi.fn(), deleteRef: vi.fn() },
        paginate: vi.fn(),
    };
    return { authMock: vi.fn(), accessMock: vi.fn(), rows, db, octokit, zombieMock: vi.fn() };
});

vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/lib/db', () => ({ getNeonClient: () => db, ensureSchema: vi.fn() }));
vi.mock('@/lib/repo-access', () => ({ checkPushAccess: accessMock }));
vi.mock('@/lib/githubClient', () => ({ createOctokitClient: () => octokit }));
vi.mock('@/lib/github/repos', () => ({ getZombieBranches: zombieMock }));

import { GET, DELETE } from '@/app/api/repos/[name]/branches/route';

const props = { params: Promise.resolve({ name: 'app' }) };
const url = 'http://localhost/api/repos/app/branches';
const del = (body: unknown) =>
    DELETE(new NextRequest(url, { method: 'DELETE', body: JSON.stringify(body) }), props);
const stale = (name: string) => ({ name, lastCommitDate: '2026-01-01T00:00:00Z', daysInactive: 90 });
const updates = () => db.mock.calls.filter(([s]) => s.join('').includes('UPDATE'));

beforeEach(() => {
    vi.clearAllMocks();
    rows.current = [{ id: 'repo-1' }];
    authMock.mockResolvedValue({ user: {}, accessToken: 'token' });
    accessMock.mockResolvedValue('push');
    zombieMock.mockResolvedValue(['main', 'old-a', 'old-b', 'release', 'pr-head'].map(stale));
    octokit.repos.get.mockResolvedValue({ data: { default_branch: 'main' } });
    octokit.paginate.mockImplementation(async (endpoint: unknown) =>
        endpoint === octokit.repos.listBranches
            ? [{ name: 'release' }]
            : [{ base: { ref: 'main' }, head: { ref: 'pr-head', repo: { full_name: 'o/app' } } }]);
    octokit.git.getRef.mockResolvedValue({ data: { object: { sha: 'abc123' } } });
    octokit.git.deleteRef.mockResolvedValue({});
});

describe('/api/repos/[name]/branches', () => {
    it('lists stale branches without the default branch, marking the ones it will not delete', async () => {
        const res = await GET(new NextRequest(`${url}?fullName=o/app`), props);
        const { branches } = await res.json();
        expect(branches.map((b: { name: string; blocked: string | null }) => [b.name, b.blocked])).toEqual([
            ['old-a', null],
            ['old-b', null],
            ['release', 'protected'],
            ['pr-head', 'has an open pull request'],
        ]);
    });

    it('deletes only the named branches that are stale and unblocked, and lowers the counts', async () => {
        const res = await del({ fullName: 'o/app', branches: ['old-a', 'main', 'release', 'pr-head', 'fresh'] });
        const { results, deleted } = await res.json();
        expect(deleted).toBe(1);
        expect(octokit.git.deleteRef.mock.calls).toEqual([[{ owner: 'o', repo: 'app', ref: 'heads/old-a' }]]);
        expect(results[0]).toEqual({ name: 'old-a', deleted: true, sha: 'abc123' });
        expect(results.slice(1).every((r: { deleted: boolean }) => !r.deleted)).toBe(true);
        expect(updates()).toHaveLength(1);
    });

    it('keeps a fork branch that has an open pull request upstream', async () => {
        octokit.repos.get.mockResolvedValue({
            data: { default_branch: 'main', parent: { name: 'app', owner: { login: 'up' } } },
        });
        octokit.pulls.list.mockResolvedValue({ data: [{}] });
        const { deleted } = await (await del({ fullName: 'o/app', branches: ['old-a'] })).json();
        expect(deleted).toBe(0);
        expect(octokit.pulls.list).toHaveBeenCalledWith(expect.objectContaining({ owner: 'up', head: 'o:old-a' }));
        expect(octokit.git.deleteRef).not.toHaveBeenCalled();
    });

    it('reports a branch GitHub refuses to delete and leaves the counts alone', async () => {
        octokit.git.deleteRef.mockRejectedValue(new Error('Reference cannot be deleted'));
        const { results, deleted } = await (await del({ fullName: 'o/app', branches: ['old-a'] })).json();
        expect(deleted).toBe(0);
        expect(results[0].error).toBe('Reference cannot be deleted');
        expect(updates()).toHaveLength(0);
    });

    it('deletes nothing when the stale list cannot be read', async () => {
        zombieMock.mockRejectedValue(new Error('GraphQL down'));
        expect((await del({ fullName: 'o/app', branches: ['old-a'] })).status).toBe(500);
        expect(octokit.git.deleteRef).not.toHaveBeenCalled();
    });

    it.each([
        ['signed out', () => authMock.mockResolvedValue(null), 'o/app', 401],
        ['without push access', () => accessMock.mockResolvedValue('denied'), 'o/app', 404],
        ['for a repo Vigil does not track', () => { rows.current = []; }, 'o/app', 404],
        ['with a fullName for another repo', () => {}, 'o/other', 400],
    ])('refuses a caller %s', async (_label, arrange, fullName, status) => {
        arrange();
        expect((await del({ fullName, branches: ['old-a'] })).status).toBe(status);
        expect(octokit.git.deleteRef).not.toHaveBeenCalled();
    });

    it.each([[[]], ['old-a'], [[1]], [Array.from({ length: 13 }, (_, i) => `b${i}`)]])(
        'rejects the branch list %j',
        async (branches) => {
            expect((await del({ fullName: 'o/app', branches })).status).toBe(400);
            expect(octokit.git.deleteRef).not.toHaveBeenCalled();
        });
});
