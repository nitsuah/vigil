// Per-repo sync (queued) and AI summary generation.

import { useRef, useState } from 'react';
import type { Repo } from '@/types/repo';
import { HEALTH_STEPS } from '@/lib/sync-batch';
import { createKeyedSerialQueue } from '@/lib/keyed-serial-queue';

export function useRepoSync(
  refetchRepos: () => Promise<void>,
  setRepos: React.Dispatch<React.SetStateAction<Repo[]>>,
  setToastMessage: (msg: string | null) => void
) {
  const [syncingRepo, setSyncingRepo] = useState<string | null>(null);
  const syncQueue = useRef(createKeyedSerialQueue());
  const [generatingSummary, setGeneratingSummary] = useState<string | null>(null);

  // quiet: an automatic refresh nobody asked for doesn't report failures.
  const handleGenerateSummary = async (repoName: string, quiet = false) => {
    try {
      setGeneratingSummary(repoName);
      const res = await fetch(`/api/repos/${repoName}/generate-summary`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setRepos((prev) =>
          prev.map((r) => (r.name === repoName ? { ...r, ai_summary: data.summary, ai_summary_generated_at: data.generatedAt } : r))
        );
        setToastMessage(`AI summary generated for ${repoName}.`);
      } else {
        const err = await res.json();
        if (!quiet) setToastMessage(`Failed to generate summary: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to generate summary:', error);
      if (!quiet) setToastMessage('Failed to generate summary');
    } finally {
      setGeneratingSummary(null);
    }
  };

  const syncSingleRepo = async (repoName: string, onSuccess?: () => void) => {
    let currentStep = '';
    try {
      setSyncingRepo(repoName);
      // One request per step: a whole repo doesn't fit in one Workers invocation.
      let res!: Response;
      for (const step of HEALTH_STEPS) {
        currentStep = step;
        res = await fetch(`/api/repos/${repoName}/sync?step=${step}`, { method: 'POST' });
        if (!res.ok) break;
      }
      if (res.ok) {
        const data = await res.json();
        // Patch only this repo in the list — avoids a disruptive full refetch
        if (data.updatedRepo && typeof data.updatedRepo === 'object') {
          setRepos(prev => prev.map(r => r.name === repoName ? data.updatedRepo as Repo : r));
        } else {
          await refetchRepos();
        }
        onSuccess?.();
        setToastMessage(`Successfully synced ${repoName}!`);
      } else {
        // A request the Worker cancels answers with an HTML error page, not JSON.
        const err = await res.json().catch(() => null);
        const reason = err?.error ?? `server error ${res.status}`;
        console.error(`Failed to sync ${repoName} (${currentStep} step): ${res.status} ${reason}`);
        setToastMessage(`Failed to sync ${repoName} (${currentStep} step): ${reason}`);
      }
    } catch (error) {
      console.error('Failed to sync %s (%s step):', repoName, currentStep, error);
      setToastMessage(`Failed to sync ${repoName} (${currentStep} step)`);
    } finally {
      setSyncingRepo(null);
    }
  };

  const handleSyncSingleRepo = (repoName: string, onSuccess?: () => void): Promise<void> => {
    const queue = syncQueue.current;
    if (queue.has(repoName)) {
      setToastMessage(`${repoName} is already syncing or queued.`);
    } else if (queue.isBusy()) {
      setToastMessage(`${repoName} will sync after the one in progress.`);
    }
    return queue.add(repoName, () => syncSingleRepo(repoName, onSuccess));
  };

  return { syncingRepo, generatingSummary, handleGenerateSummary, handleSyncSingleRepo };
}
