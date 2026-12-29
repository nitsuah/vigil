'use client';

import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Modal } from '@/components/Modal';
import { MAX_BRANCH_DELETIONS, type BranchDeletion, type StaleBranch } from '@/types/repo';

interface BranchBulkDeleteModalProps {
  repo: { name: string; full_name: string };
  onClose: () => void;
  /** Called after GitHub deleted at least one branch. */
  onDeleted: () => void;
}

const noop = () => {};

/**
 * Lists a repo's stale branches and deletes the ticked ones. Nothing is ticked
 * to start with, and deleting takes a second confirmation. Mount it per repo so
 * no selection carries over.
 */
export function BranchBulkDeleteModal({ repo, onClose, onDeleted }: BranchBulkDeleteModalProps) {
  const [branches, setBranches] = useState<StaleBranch[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BranchDeletion[]>([]);

  const url = `/api/repos/${encodeURIComponent(repo.name)}/branches`;

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const res = await fetch(`${url}?fullName=${encodeURIComponent(repo.full_name)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (current) setBranches(data.branches);
      } catch (e) {
        if (current) setError((e as Error).message || 'Failed to list stale branches');
      }
    })();
    return () => { current = false; };
  }, [url, repo.full_name]);

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: repo.full_name, branches: [...selected] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const done: BranchDeletion[] = data.results;
      const gone = new Set(done.filter((r) => r.deleted).map((r) => r.name));
      setResults(done);
      setBranches((prev) => prev?.filter((b) => !gone.has(b.name)) ?? null);
      setSelected(new Set());
      if (gone.size > 0) onDeleted();
    } catch (e) {
      setError(`${(e as Error).message || 'Delete failed'}. Reopen this list to see what is left.`);
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  };

  const tooMany = selected.size > MAX_BRANCH_DELETIONS;

  return (
    <>
      {/* The confirm dialog sits on top; Escape must not close this one too. */}
      <Modal isOpen onClose={confirming ? noop : onClose} title={`Stale branches in ${repo.full_name}`}>
        <div className="space-y-3 text-sm text-slate-300">
          {error && <p role="alert" className="text-rose-400">{error}</p>}
          {results.length > 0 && (
            <ul aria-label="Delete results" className="max-h-32 overflow-y-auto space-y-1 text-xs">
              {results.map((r) => (
                <li key={r.name} className={r.deleted ? 'text-emerald-400' : 'text-rose-400'}>
                  {r.deleted ? `Deleted ${r.name} (was ${r.sha})` : `Kept ${r.name}: ${r.error}`}
                </li>
              ))}
            </ul>
          )}
          {!branches && !error && <p>Loading branches from GitHub...</p>}
          {branches?.length === 0 && <p>No stale branches.</p>}
          {branches && branches.length > 0 && (
            <ul className="max-h-[45vh] overflow-y-auto space-y-1">
              {branches.map((b) => (
                <li key={b.name}>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected.has(b.name)}
                      disabled={!!b.blocked || deleting}
                      onChange={() => toggle(b.name)}
                    />
                    <span className={`font-mono break-all ${b.blocked ? 'text-slate-500' : ''}`}>{b.name}</span>
                    <span className="ml-auto whitespace-nowrap text-xs text-slate-500">
                      {b.blocked ?? `${b.daysInactive} days inactive`}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-700">
            {tooMany && <span className="mr-auto text-rose-400">Select at most {MAX_BRANCH_DELETIONS} at a time.</span>}
            <button onClick={onClose} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg">
              Close
            </button>
            <button
              onClick={() => setConfirming(true)}
              disabled={selected.size === 0 || tooMany || deleting}
              className="px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Delete selected ({selected.size})
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={confirming}
        onClose={deleting ? noop : () => setConfirming(false)}
        onConfirm={handleDelete}
        title="Delete branches on GitHub?"
        message={`This permanently deletes ${selected.size} branch(es) from ${repo.full_name}: ${[...selected].join(', ')}. Commits only on these branches may be lost.`}
        confirmText="Delete branches"
        confirmVariant="danger"
        loading={deleting}
      />
    </>
  );
}
