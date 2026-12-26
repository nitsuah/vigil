import { describe, expect, it, vi } from 'vitest';
import { ensureSchema } from '../lib/db';
import { syncRepoMetadata } from '../lib/sync/repo-metadata';

vi.mock('../lib/db', () => ({ ensureSchema: vi.fn() }));

describe('syncRepoMetadata', () => {
  it('generates correct SQL with ON CONFLICT and required parameters', async () => {
    const db = vi.fn().mockResolvedValue(undefined);
    await syncRepoMetadata(
      {
        name: 'test-repo',
        fullName: 'org/test-repo',
        description: 'test',
        language: 'ts',
        stars: 10,
        forks: 0,
        openIssues: 0,
        url: 'https://github.com/org/test-repo',
        homepage: 'https://example.com',
        topics: ['ts'],
        pushedAt: '2021-05-03T00:00:00Z',
        archived: true,
        isPrivate: false,
        defaultBranch: 'main',
        createdAt: '2021-05-01T00:00:00Z',
        updatedAt: '2021-05-02T00:00:00Z',
        isFork: false,
      },
      db
    );
    expect(db.mock.calls[0][0].join('?')).toContain('ON CONFLICT (full_name) DO UPDATE');
    expect(db.mock.calls[0][0].join('?')).toContain('visibility_verified = TRUE');
    expect(db.mock.calls[0][0].join('?')).toContain('last_synced = NOW()');
    expect(db).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ensureSchema).mock.invocationCallOrder[0]).toBeLessThan(
      db.mock.invocationCallOrder[0]
    );
    expect(db.mock.calls[0].slice(1)).toEqual([
      'test-repo',
      'org/test-repo',
      'test',
      'ts',
      10,
      0,
      0,
      'https://github.com/org/test-repo',
      'https://example.com',
      ['ts'],
      '2021-05-03T00:00:00Z',
      true,
      false,
    ]);
  });
});
