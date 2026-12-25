// Custom hooks for repository actions

import { useRef, useState } from 'react';
import { Repo, BestPractice } from '@/types/repo';
import { HEALTH_STEPS } from '@/lib/sync-batch';
import { createKeyedSerialQueue } from '@/lib/keyed-serial-queue';
import type { FilePreview } from './repo-actions/pr-creation';
import { getFileNameForPractice, getLanguageForPractice } from './repo-actions/practice-files';
import { createPRCreationHandlers } from './repo-actions/pr-creation';

export function useRepoActions(
  refetchRepos: () => Promise<void>,
  setRepos: React.Dispatch<React.SetStateAction<Repo[]>>,
  setToastMessage: (msg: string | null) => void
) {
  const [addingRepo, setAddingRepo] = useState(false);
  const [fixingDoc, setFixingDoc] = useState(false);
  const [syncingRepo, setSyncingRepo] = useState<string | null>(null);
  const syncQueue = useRef(createKeyedSerialQueue());
  const [generatingSummary, setGeneratingSummary] = useState<string | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<FilePreview[]>([]);
  const [previewRepoName, setPreviewRepoName] = useState('');
  const [previewMode, setPreviewMode] = useState<'single' | 'batch'>('single');

  const handleAddRepo = async (url: string, type: string) => {
    try {
      setAddingRepo(true);
      const res = await fetch('/api/repos/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, type }),
      });
      if (res.ok) {
        const data = await res.json();
        setToastMessage(`Successfully added ${data.repo.fullName}`);
        await refetchRepos();
        return true;
      } else {
        const err = await res.json();
        setToastMessage(`Failed to add repo: ${err.error}`);
        return false;
      }
    } catch (error) {
      console.error('Failed to add repo:', error);
      setToastMessage('Failed to add repo');
      return false;
    } finally {
      setAddingRepo(false);
    }
  };

  const handleRemoveRepo = async (repoName: string) => {
    try {
      const res = await fetch(`/api/repos/${repoName}/hide`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Successfully hid ${repoName}`);
      } else {
        const err = await res.json();
        setToastMessage(`Failed to hide repo: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to hide repo:', error);
      setToastMessage('Failed to hide repo');
    }
  };

  const handleRestoreRepo = async (repoName: string) => {
    try {
      const res = await fetch(`/api/repos/${repoName}/unhide`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Successfully restored ${repoName}`);
      } else {
        const err = await res.json();
        setToastMessage(`Failed to restore repo: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to restore repo:', error);
      setToastMessage('Failed to restore repo');
    }
  };

  /**
   * Resolves to true if the repo's cached details should be dropped: it was
   * deleted, or the outcome can't be confirmed. A 404 or a lost response may
   * follow a delete that did happen, and the repo list can't settle it because
   * it also leaves out repos the caller has lost access to.
   */
  const handleDeleteRepo = async (repoName: string, fullName: string): Promise<boolean> => {
    const confirmed = window.confirm(
      `Permanently delete ${fullName} from Vigil?

Its stored health data, tasks and history are removed and cannot be recovered. The GitHub repository is not touched. A later sync can add it back as new.`
    );
    if (!confirmed) return false;
    let reason = 'no response';
    let unconfirmed = true;
    try {
      const res = await fetch(`/api/repos/${repoName}/delete?fullName=${encodeURIComponent(fullName)}`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Deleted ${fullName} from Vigil`);
        return true;
      }
      unconfirmed = res.status === 404;
      reason = (await res.json()).error;
    } catch (error) {
      console.error('Failed to delete repo:', error);
    }
    if (!unconfirmed) {
      setToastMessage(`Failed to delete repo: ${reason}`);
      return false;
    }
    await refetchRepos();
    setToastMessage(`Could not confirm that ${fullName} was deleted (${reason}). The list has been refreshed.`);
    return true;
  };

  const handleFixAllDocs = async (fullRepoName: string, missingDocs?: string[]) => {
    // Fetch template previews
    try {
      setFixingDoc(true);
      const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;

      // If no missing docs provided, fetch from repo details
      let docsToFix: string[] = missingDocs || [];
      if (!missingDocs) {
        const detailsRes = await fetch(`/api/repo-details/${repoName}`);
        if (!detailsRes.ok) {
          setToastMessage('Failed to load repository details');
          return;
        }
        const details = await detailsRes.json();
        const statuses = details.docStatuses || [];
        docsToFix = statuses
          .filter((d: { exists: boolean; doc_type: string }) => !d.exists && ['roadmap', 'tasks', 'metrics', 'features', 'readme'].includes(d.doc_type))
          .map((d: { doc_type: string }) => d.doc_type);
      }

      if (docsToFix.length === 0) {
        setToastMessage('No missing docs to fix');
        return;
      }

      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: docsToFix, repoName: fullRepoName }),
      });

      if (previewRes.ok) {
        const { previews } = await previewRes.json();
        setPreviewFiles(previews);
        setPreviewRepoName(fullRepoName);
        setPreviewMode('batch');
        setPreviewModalOpen(true);
      } else {
        setToastMessage('Failed to load previews');
      }
    } catch (error) {
      console.error('Failed to fetch previews:', error);
      setToastMessage('Failed to load previews');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleFixDoc = async (fullRepoName: string, docType: string) => {
    const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;
    // Show preview modal first
    try {
      setFixingDoc(true);
      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: [docType] }),
      });

      if (previewRes.ok) {
        const { previews } = await previewRes.json();
        setPreviewFiles(previews);
        setPreviewRepoName(repoName);
        setPreviewMode('single');
        setPreviewModalOpen(true);
      } else {
        setToastMessage('Failed to load preview');
      }
    } catch (error) {
      console.error('Failed to fetch preview:', error);
      setToastMessage('Failed to load preview');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleFixStandard = async (fullRepoName: string, standardType: string) => {
    // Use the preview modal flow for community standards where templates exist
    try {
      setFixingDoc(true);
      const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;

      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: [standardType], repoName: fullRepoName }),
      });

      if (previewRes.ok) {
        const { previews } = await previewRes.json();
        if (previews && previews.length > 0) {
          setPreviewFiles(previews);
          setPreviewRepoName(fullRepoName);
          setPreviewMode('single');
          setPreviewModalOpen(true);
          return; // Continue via confirmPRCreation
        }
      }

      // Fallback direct PR if no preview available
      const res = await fetch(`/api/repos/${repoName}/fix-doc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docType: standardType }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.prUrl) window.open(data.prUrl, '_blank');
        setToastMessage(`PR created for ${standardType.toUpperCase()}!`);
      } else {
        const err = await res.json();
        handlePRError(err);
      }
    } catch (error) {
      console.error('Failed to fix standard:', error);
      setToastMessage('Failed to create PR');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleFixAllStandards = async (fullRepoName: string) => {
    const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;
    // Load previews for ALL missing supported community standards and open modal
    try {
      setFixingDoc(true);

      const detailsRes = await fetch(`/api/repo-details/${repoName}`);
      if (!detailsRes.ok) {
        setToastMessage('Failed to load repository details');
        return;
      }
      const details = await detailsRes.json();

      // Supported standards that have template mappings
      const SUPPORTED_STANDARD_TYPES = [
        'code_of_conduct',
        'contributing',
        'security',
        'changelog',
        'license',
        'codeowners',
        'copilot_instructions',
        'funding',
        'pr_template',
        'issue_template',
        'flow_tasks_prompt',
        'handoff_prompt'
      ];

      const missingStandards: string[] = (details.communityStandards || [])
        .filter((s: { status: string }) => s.status === 'missing')
        .map((s: { standard_type: string }) => s.standard_type)
        .filter((t: string) => SUPPORTED_STANDARD_TYPES.includes(t));

      if (missingStandards.length === 0) {
        setToastMessage('No fixable missing standards');
        return;
      }

      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: missingStandards, repoName: fullRepoName }),
      });

      if (previewRes.ok) {
        const { previews } = await previewRes.json();
        setPreviewFiles(previews);
        setPreviewRepoName(fullRepoName);
        setPreviewMode('batch');
        setPreviewModalOpen(true);
      } else {
        setToastMessage('Failed to load previews');
      }
    } catch (error) {
      console.error('Failed to fetch previews:', error);
      setToastMessage('Failed to load previews');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleFixPractice = async (fullRepoName: string, practiceType: string) => {
    const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;
    // Generate AI-powered, context-aware best practice fix
    try {
      setFixingDoc(true);

      // Template-driven practices (e.g., visual_docs) skip AI generation and go straight to fix-best-practice
      const { usesTemplatePr } = await import('@/lib/visual-docs');
      if (usesTemplatePr(practiceType)) {
        const res = await fetch(`/api/repos/${repoName}/fix-best-practice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ practiceType }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.prUrl) window.open(data.prUrl, '_blank');
          setToastMessage(`PR created for ${practiceType}!`);
        } else {
          const err = await res.json();
          handlePRError(err);
        }
        return;
      }

      // First, generate the AI content using prompt chain
      const generateRes = await fetch('/api/repos/generate-best-practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoName: fullRepoName, practiceType }),
      });

      if (!generateRes.ok) {
        const err = await generateRes.json();
        setToastMessage(err.error || 'Failed to generate fix');
        setFixingDoc(false);
        return;
      }

      const { content } = await generateRes.json();

      // Show generated content in modal for review
      const fileName = getFileNameForPractice(practiceType);
      setPreviewFiles([{
        path: fileName,
        content: content,
        language: getLanguageForPractice(practiceType),
        docType: practiceType,
        type: 'practice',
        practiceType: practiceType,
      }]);
      setPreviewRepoName(repoName);
      setPreviewMode('single');
      setPreviewModalOpen(true);

    } catch (error) {
      console.error('Failed to fix practice:', error);
      setToastMessage('Failed to generate fix');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleFixAllPractices = async (fullRepoName: string) => {
    // Load templates for all missing best practices - AI enrichment happens in modal
    try {
      setFixingDoc(true);

      // Extract just the repo name for database lookup
      const repoName = fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;

      // Get repo details to check which practices are actually missing
      const detailsRes = await fetch(`/api/repo-details/${repoName}`);
      if (!detailsRes.ok) {
        setToastMessage('Failed to load repository details');
        return;
      }
      const details = await detailsRes.json();
      const bestPractices: BestPractice[] = details.bestPractices || [];

      // Get fixable missing practices
      const fixablePractices = ['dependabot', 'env_template', 'docker', 'deploy_badge', 'ci_cd', 'gitignore', 'pre_commit_hooks', 'testing_framework', 'linting', 'visual_docs'];
      const missingPractices = bestPractices
        .filter((p: BestPractice) => p.status === 'missing' && fixablePractices.includes(p.practice_type))
        .map((p: BestPractice) => p.practice_type);

      if (missingPractices.length === 0) {
        setToastMessage('No fixable missing practices');
        return;
      }

      // Load templates - preview-templates needs full name for GitHub API calls
      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: missingPractices, repoName: fullRepoName }),
      });

      if (!previewRes.ok) {
        setToastMessage('Failed to load templates');
        return;
      }

      const { previews, skipped } = (await previewRes.json()) as {
        previews: FilePreview[];
        skipped?: Array<{ practiceType: string; reason: string }>;
      };
      // Practices that do not fit this repo are left out; say why instead of failing silently
      const skippedNote = (skipped ?? []).map((s) => `${s.practiceType}: ${s.reason}`).join('; ');
      if (!previews || previews.length === 0) {
        setToastMessage(skippedNote ? `Nothing to add. Skipped ${skippedNote}` : 'No templates to add');
        return;
      }
      if (skippedNote) setToastMessage(`Skipped ${skippedNote}`);
      setPreviewFiles(previews);
      setPreviewRepoName(fullRepoName);
      setPreviewMode('batch');
      setPreviewModalOpen(true);
    } catch (error) {
      console.error('Failed to load templates:', error);
      setToastMessage('Failed to load templates');
    } finally {
      setFixingDoc(false);
    }
  };

  const handleGenerateSummary = async (repoName: string) => {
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
        setToastMessage(`Failed to generate summary: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to generate summary:', error);
      setToastMessage('Failed to generate summary');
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

  const { confirmPRCreation, handlePRError } = createPRCreationHandlers({
    getPreviewRepoName: () => previewRepoName,
    setFixingDoc,
    setPreviewModalOpen,
    setToastMessage,
  });

  return {
    addingRepo,
    fixingDoc,
    syncingRepo,
    generatingSummary,
    previewModalOpen,
    previewFiles,
    previewRepoName,
    previewMode,
    setPreviewModalOpen,
    setPreviewFiles,
    setPreviewRepoName,
    setPreviewMode,
    handleAddRepo,
    handleRemoveRepo,
    handleRestoreRepo,
    handleDeleteRepo,
    handleFixAllDocs,
    handleFixDoc,
    handleFixStandard,
    handleFixAllStandards,
    handleFixPractice,
    handleFixAllPractices,
    handleGenerateSummary,
    handleSyncSingleRepo,
    confirmPRCreation,
  };
}
