import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { db, checkPushAccess, isOwnNamespace } = vi.hoisted(() => ({
  db: vi.fn(),
  checkPushAccess: vi.fn(),
  isOwnNamespace: vi.fn(),
}));
vi.mock('../auth', () => ({ auth: vi.fn(async () => ({ user: {}, userId: '1', accessToken: 't' })) }));
vi.mock('../lib/db', () => ({ ensureSchema: vi.fn(async () => undefined), getNeonClient: () => db }));
vi.mock('../lib/log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../lib/repo-access', () => ({ checkPushAccess, isOwnNamespace }));

import { POST } from '../app/api/repos/[name]/delete/route';

const call = (query = '?fullName=octo/demo') =>
  POST(new NextRequest(`http://localhost/api/repos/demo/delete${query}`, { method: 'POST' }), {
    params: Promise.resolve({ name: 'demo' }),
  });
const deletes = () => db.mock.calls.filter(([strings]) => strings.join('').includes('DELETE'));

beforeEach(() => {
  vi.clearAllMocks();
  db.mockImplementation(async () => [{ id: 'row-1' }]);
});

describe('POST /api/repos/[name]/delete', () => {
  it('deletes the named row when GitHub confirms push access', async () => {
    checkPushAccess.mockResolvedValue('push');
    expect((await call()).status).toBe(200);
    expect(db.mock.calls[0].slice(1)).toEqual(['octo/demo']);
    expect(deletes()[0].slice(1)).toEqual(['row-1']);
  });

  it('refuses a caller who can only read the repo', async () => {
    checkPushAccess.mockResolvedValue('denied');
    expect((await call()).status).toBe(404);
    expect(deletes()).toHaveLength(0);
  });

  it.each([[true, 200], [false, 404]])('for a repo GitHub no longer has, owner=%s gets %s', async (owner, status) => {
    checkPushAccess.mockResolvedValue('missing');
    isOwnNamespace.mockResolvedValue(owner);
    expect((await call()).status).toBe(status);
    expect(deletes()).toHaveLength(owner ? 1 : 0);
  });

  it('leaves a visible repo alone and asks for it to be hidden first', async () => {
    checkPushAccess.mockResolvedValue('push');
    // The row is visible: only a DELETE without the hidden filter would match it.
    db.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (!sql.includes('DELETE')) return [{ id: 'row-1' }];
      return sql.includes('is_hidden = TRUE') ? [] : [{ id: 'row-1' }];
    });
    expect((await call()).status).toBe(409);
  });

  it.each(['', '?fullName=octo/other', '?fullName=demo'])('rejects the query "%s"', async (query) => {
    expect((await call(query)).status).toBe(400);
    expect(db).not.toHaveBeenCalled();
  });
});
