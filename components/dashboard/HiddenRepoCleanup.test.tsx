import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { HiddenRepoCleanup } from './HiddenRepoCleanup';
import type { Repo } from '@/types/repo';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const repo = (name: string, over: Partial<Repo> = {}) =>
  ({ id: name, name, full_name: `o/${name}`, ...over }) as Repo;

describe('HiddenRepoCleanup', () => {
  it('confirms first, then deletes only hidden, unarchived repos', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    vi.stubGlobal('fetch', fetchMock);
    const onCleaned = vi.fn();
    render(
      <HiddenRepoCleanup
        repos={[repo('a', { is_hidden: true }), repo('b', { is_hidden: true }), repo('c'), repo('d', { is_hidden: true, is_archived: true })]}
        onCleaned={onCleaned}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clean up hidden repos (2)' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove from Vigil' }));

    await waitFor(() => expect(onCleaned).toHaveBeenCalled());
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/repos/a/delete?fullName=o%2Fa',
      '/api/repos/b/delete?fullName=o%2Fb',
    ]);
    expect(onCleaned.mock.calls[0][1]).toBe('Removed 1 hidden repo(s) from Vigil; 1 could not be removed');
  });
});
