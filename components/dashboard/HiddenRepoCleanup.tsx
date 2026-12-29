'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { Repo } from '@/types/repo';

interface HiddenRepoCleanupProps {
  repos: Repo[];
  /** Called with the repos removed from Vigil, then a summary to show. */
  onCleaned: (removed: Repo[], summary: string) => void;
}

/**
 * Removes every hidden (not archived) repo from Vigil's database in one go.
 * GitHub is not touched. Each removal goes through the single-repo delete route,
 * so the caller needs push access to each one.
 */
export function HiddenRepoCleanup({ repos, onCleaned }: HiddenRepoCleanupProps) {
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const hidden = repos.filter((r) => r.is_hidden && !r.is_archived);
  if (hidden.length === 0) return null;

  const run = async () => {
    setRunning(true);
    const removed: Repo[] = [];
    for (const repo of hidden) {
      try {
        const res = await fetch(
          `/api/repos/${encodeURIComponent(repo.name)}/delete?fullName=${encodeURIComponent(repo.full_name)}`,
          { method: 'POST' }
        );
        if (res.ok) removed.push(repo);
      } catch (error) {
        console.error('Failed to delete repo:', error);
      }
    }
    setRunning(false);
    setConfirming(false);
    const failed = hidden.length - removed.length;
    onCleaned(removed, `Removed ${removed.length} hidden repo(s) from Vigil${failed ? `; ${failed} could not be removed` : ''}`);
  };

  return (
    <div className="flex justify-end">
      <button
        onClick={() => setConfirming(true)}
        className="px-3 py-1.5 bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 rounded-lg text-sm"
      >
        Clean up hidden repos ({hidden.length})
      </button>
      <ConfirmDialog
        isOpen={confirming}
        onClose={running ? () => {} : () => setConfirming(false)}
        onConfirm={run}
        title="Clean up hidden repos?"
        message={`This permanently removes ${hidden.length} hidden repo(s) from Vigil, with their stored health data, tasks and history: ${hidden.slice(0, 10).map((r) => r.full_name).join(', ')}${hidden.length > 10 ? ` and ${hidden.length - 10} more` : ''}. The GitHub repositories are not touched.`}
        confirmText="Remove from Vigil"
        confirmVariant="danger"
        loading={running}
      />
    </div>
  );
}
