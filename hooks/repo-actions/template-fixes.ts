// "Fix" buttons: load previews for missing docs, standards and practices.

import type { BestPractice } from '@/types/repo';
import type { FilePreview, createPRCreationHandlers } from './pr-creation';
import { getFileNameForPractice, getLanguageForPractice } from './practice-files';
import { missingDocTypes, missingPracticeTypes, missingStandardTypes, repoNameFrom, skippedSummary } from './selectors';

export function createTemplateFixHandlers({
  setFixingDoc,
  setPreviewFiles,
  setPreviewRepoName,
  setPreviewMode,
  setPreviewModalOpen,
  setToastMessage,
  handlePRError,
}: {
  setFixingDoc: (fixing: boolean) => void;
  setPreviewFiles: (files: FilePreview[]) => void;
  setPreviewRepoName: (name: string) => void;
  setPreviewMode: (mode: 'single' | 'batch') => void;
  setPreviewModalOpen: (open: boolean) => void;
  setToastMessage: (msg: string | null) => void;
  handlePRError: ReturnType<typeof createPRCreationHandlers>['handlePRError'];
}) {
  const handleFixAllDocs = async (fullRepoName: string, missingDocs?: string[]) => {
    // Fetch template previews
    try {
      setFixingDoc(true);
      const repoName = repoNameFrom(fullRepoName);

      // If no missing docs provided, fetch from repo details
      let docsToFix: string[] = missingDocs || [];
      if (!missingDocs) {
        const detailsRes = await fetch(`/api/repo-details/${repoName}`);
        if (!detailsRes.ok) {
          setToastMessage('Failed to load repository details');
          return;
        }
        const details = await detailsRes.json();
        docsToFix = missingDocTypes(details.docStatuses || []);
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
        const { previews, skipped } = await previewRes.json();
        const skippedNote = skippedSummary(skipped);
        if (skippedNote) setToastMessage(`Skipped ${skippedNote}`);
        if (skippedNote && previews.length === 0) return;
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
    const repoName = repoNameFrom(fullRepoName);
    // Show preview modal first
    try {
      setFixingDoc(true);
      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docTypes: [docType], includeLicense: docType === 'license' }),
      });

      if (previewRes.ok) {
        const { previews, skipped } = await previewRes.json();
        const skippedNote = skippedSummary(skipped);
        if (skippedNote) {
          setToastMessage(`Skipped ${skippedNote}`);
          return;
        }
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
      const repoName = repoNameFrom(fullRepoName);

      const previewRes = await fetch('/api/preview-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docTypes: [standardType],
          repoName: fullRepoName,
          includeLicense: standardType === 'license',
        }),
      });

      if (previewRes.ok) {
        const { previews, skipped } = await previewRes.json();
        const skippedNote = skippedSummary(skipped);
        if (skippedNote) {
          setToastMessage(`Skipped ${skippedNote}`);
          return;
        }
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
    const repoName = repoNameFrom(fullRepoName);
    // Load previews for ALL missing supported community standards and open modal
    try {
      setFixingDoc(true);

      const detailsRes = await fetch(`/api/repo-details/${repoName}`);
      if (!detailsRes.ok) {
        setToastMessage('Failed to load repository details');
        return;
      }
      const details = await detailsRes.json();

      const missingStandards = missingStandardTypes(details.communityStandards || []);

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
        const { previews, skipped } = await previewRes.json();
        const skippedNote = skippedSummary(skipped);
        if (skippedNote) setToastMessage(`Skipped ${skippedNote}`);
        if (skippedNote && previews.length === 0) return;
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
    const repoName = repoNameFrom(fullRepoName);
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
      const repoName = repoNameFrom(fullRepoName);

      // Get repo details to check which practices are actually missing
      const detailsRes = await fetch(`/api/repo-details/${repoName}`);
      if (!detailsRes.ok) {
        setToastMessage('Failed to load repository details');
        return;
      }
      const details = await detailsRes.json();
      const bestPractices: BestPractice[] = details.bestPractices || [];

      const missingPractices = missingPracticeTypes(bestPractices);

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
      const skippedNote = skippedSummary(skipped);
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

  return {
    handleFixAllDocs,
    handleFixDoc,
    handleFixStandard,
    handleFixAllStandards,
    handleFixPractice,
    handleFixAllPractices,
  };
}
