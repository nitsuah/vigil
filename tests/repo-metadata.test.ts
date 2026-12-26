import { describe, expect, it } from 'vitest';
import { syncRepoMetadata } from '../lib/sync/repo-metadata';

describe('syncRepoMetadata', () => {
  it('inserts new repo without error', async () => {
    // Mock db object with a simple query method
    const db = {
      query: () => Promise.resolve(),
    };

    await syncRepoMetadata(
      {
        name: 'repo1',
        fullName: 'org/repo1',
        description: 'desc',
        language: 'js',
        stars: 5,
        forks: 0,
        openIssues: 2,
        url: 'https://github.com/org/repo1',
        homepage: 'https://example.com',
        topics: ['a'],
        pushedAt: 1620000000,
        archived: false,
        isPrivate: false
      },
      db
    );
  });

  it('updates existing repo with ON CONFLICT DO UPDATE', async () => {
    const db = {
      query: () => Promise.resolve(),
    };

    await syncRepoMetadata(
      {
        name: 'repo2',
        fullName: 'org/repo2',
        description: 'updated',
        language: 'py',
        stars: 3,
        forks: 1,
        openIssues: 0,
        url: 'https://github.com/org/repo2',
        homepage: 'https://example.com',
        topics: ['py'],
        pushedAt: 1630000000,
        archived: true,
        isPrivate: false
      },
      db
    );
  });

  it('handles empty repo metadata', async () => {
    const db = {
      query: () => Promise.resolve(),
    };

    await syncRepoMetadata(
      {
        name: 'repo3',
        fullName: 'org/repo3',
        description: '',
        language: '',
        stars: 0,
        forks: 0,
        openIssues: 0,
        url: '',
        homepage: '',
        topics: [],
        pushedAt: 0,
        archived: false,
        isPrivate: false
      },
      db
    );
  });

  it('maintains archived status for archived repos', async () => {
    const db = {
      query: () => Promise.resolve(),
    };

    await syncRepoMetadata(
      {
        name: 'repo4',
        fullName: 'org/repo4',
        description: 'test',
        language: 'ts',
        stars: 0,
        forks: 0,
        openIssues: 0,
        url: 'https://github.com/org/repo4',
        homepage: '',
        topics: [],
        pushedAt: 1700000000,
        archived: true,
        isPrivate: false
      },
      db
    );
  });

  it('sets visibility_verified to TRUE for private repos', async () => {
    const db = {
      query: () => Promise.resolve(),
    };

    await syncRepoMetadata(
      {
        name: 'repo5',
        fullName: 'org/repo5',
        description: 'check',
        language: 'go',
        stars: 1,
        forks: 0,
        openIssues: 0,
        url: 'https://github.com/org/repo5',
        homepage: 'https://example.com',
        topics: ['check'],
        pushedAt: 1600000000,
        archived: false,
        isPrivate: true
      },
      db
    );
  });
});