import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { BranchBulkDeleteModal } from './BranchBulkDeleteModal';

const fetchMock = vi.fn();
const reply = (body: unknown) => ({ ok: true, json: async () => body });
const branch = (name: string, blocked: string | null = null) => ({ name, lastCommitDate: null, daysInactive: 45, blocked });

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValueOnce(reply({ branches: [branch('old-a'), branch('release', 'protected')] }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async (onDeleted = vi.fn()) => {
  render(<BranchBulkDeleteModal repo={{ name: 'app', full_name: 'o/app' }} onClose={vi.fn()} onDeleted={onDeleted} />);
  await screen.findByText('old-a');
  return onDeleted;
};

describe('BranchBulkDeleteModal', () => {
  it('starts with nothing ticked and blocked branches disabled', async () => {
    await open();
    const [first, second] = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect([first.checked, second.checked, second.disabled]).toEqual([false, false, true]);
    expect((screen.getByRole('button', { name: 'Delete selected (0)' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('deletes only after a second confirmation', async () => {
    const onDeleted = await open();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected (1)' }));
    expect(screen.getByText(/permanently deletes 1 branch\(es\) from o\/app: old-a/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(reply({ results: [{ name: 'old-a', deleted: true, sha: 'abc123' }] }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete branches' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ fullName: 'o/app', branches: ['old-a'] });
    expect(screen.getByText('Deleted old-a (was abc123)')).toBeTruthy();
  });

  it('sends nothing when the confirmation is cancelled', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Delete branches' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
