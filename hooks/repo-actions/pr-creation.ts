export interface FilePreview {
  path: string;
  content: string;
  originalContent?: string; // For diffs when modifying existing files (e.g., deploy_badge)
  docType: string;
  type: 'doc' | 'practice';
  practiceType?: string;
  language?: string; // For syntax highlighting in modal
}

export interface PRCreationDeps {
  getPreviewRepoName: () => string;
  setFixingDoc: (v: boolean) => void;
  setPreviewModalOpen: (v: boolean) => void;
  setToastMessage: (msg: string | null) => void;
}

export function createPRCreationHandlers(deps: PRCreationDeps) {
  const { getPreviewRepoName, setFixingDoc, setPreviewModalOpen, setToastMessage } = deps;

  const confirmPRCreation = async (selectedFiles: FilePreview[]) => {
    if (selectedFiles.length === 0) {
      setToastMessage('No files selected');
      return;
    }

    const messages: string[] = [];
    let hasError = false;

    try {
      setFixingDoc(true);

      // Extract repo name for API endpoints (they use database lookup)
      const previewRepoName = getPreviewRepoName();
      const repoName = previewRepoName.includes('/') ? previewRepoName.split('/')[1] : previewRepoName;

      if (selectedFiles.length === 1) {
        // Single file PR
        const f = selectedFiles[0];
        if (f.type === 'practice') {
          const res = await fetch(`/api/repos/${repoName}/fix-best-practice`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              practiceType: f.practiceType,
              content: f.content,
              path: f.path
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.prUrl) window.open(data.prUrl, '_blank');
            setToastMessage(`PR created for ${String(f.practiceType)}!`);
            setPreviewModalOpen(false);
          } else {
            const err = await res.json();
            handlePRError(err);
          }
        } else {
          const docType = f.docType.toLowerCase();
          const res = await fetch(`/api/repos/${repoName}/fix-doc`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              docType,
              content: f.content,
              path: f.path
            }),
          });

          if (res.ok) {
            const data = await res.json();
            if (data.prUrl) {
              window.open(data.prUrl, '_blank');
            }
            setToastMessage(`PR created for ${docType.toUpperCase()}!`);
            setPreviewModalOpen(false);
          } else {
            const err = await res.json();
            handlePRError(err);
          }
        }
      } else {
        // Batch PRs: group by category
        const allDocs = selectedFiles.filter(f => f.type === 'doc');
        const practices = selectedFiles.filter(f => f.type === 'practice');

        // Split docs into core docs vs community standards
        const CORE_DOCS = new Set(['roadmap', 'tasks', 'metrics', 'features', 'readme']);
        const coreDocs = allDocs.filter(f => CORE_DOCS.has(f.docType.toLowerCase()));
        const standardDocs = allDocs.filter(f => !CORE_DOCS.has(f.docType.toLowerCase()));

        let docsMessage = '';
        let standardsMessage = '';

        // Core docs: single batch PR via fix-all-docs
        if (coreDocs.length > 0) {
          const res = await fetch(`/api/repos/${repoName}/fix-all-docs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: coreDocs }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.prUrl) window.open(data.prUrl, '_blank');
            docsMessage = `Created PR with ${coreDocs.length} documentation file(s).`;
            messages.push(docsMessage);
          } else {
            const err = await res.json();
            handlePRError(err, messages);
            hasError = true;
          }
        }

        // Community standards: single batch PR via fix-all-standards
        if (standardDocs.length > 0) {
          const res = await fetch(`/api/repos/${repoName}/fix-all-standards`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: standardDocs }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.prUrl) window.open(data.prUrl, '_blank');
            standardsMessage = `Created PR with ${standardDocs.length} standard file(s).`;
            messages.push(standardsMessage);
          } else {
            const err = await res.json();
            handlePRError(err, messages);
            hasError = true;
          }
        }

        // Practices: create a single batch PR when multiple selected
        let practicesMessage = '';
        if (practices.length > 0) {
          const res = await fetch(`/api/repos/${repoName}/fix-all-practices`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: practices }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.prUrl) window.open(data.prUrl, '_blank');
            practicesMessage = `Created PR with ${data.count} best-practice file(s).`;
            messages.push(practicesMessage);
          } else {
            const err = await res.json();
            handlePRError(err, messages);
            hasError = true;
          }
        }

        if (messages.length > 0) {
          setToastMessage(messages.join('; '));
        }

        // Only close modal if no errors occurred
        if (!hasError) {
          setPreviewModalOpen(false);
        }
      }
    } catch (error) {
      console.error('Failed to create PR:', error);
      messages.push('Failed to create PR');
      setToastMessage(messages.join('; '));
    } finally {
      setFixingDoc(false);
    }
  };

  const handlePRError = (err: { type?: string; error?: string; helpUrl?: string; instructions?: string }, messages?: string[]) => {
    let errorMsg = err.error || 'Failed to create PR';
    if (err.type === 'oauth_restriction' && err.helpUrl) {
      console.error('🔐 OAuth Restriction - Authorization Required');
      errorMsg = `${err.error || 'Authorization required'} - Opening authorization page...`;
      setTimeout(() => {
        if (err.helpUrl) {
          window.open(err.helpUrl, '_blank');
        }
      }, 500);
    } else if (err.type === 'oauth_restriction' && err.instructions) {
      console.error('OAuth Restriction:', err.instructions);
      errorMsg = err.error || 'Failed to create PR - OAuth restriction';
      if (err.helpUrl) {
        setTimeout(() => {
          if (confirm('Need help authorizing the app for this organization? Click OK to view instructions.')) {
            window.open(err.helpUrl!, '_blank');
          }
        }, 1000);
      }
    }

    if (messages) {
      messages.push(errorMsg);
    } else {
      setToastMessage(errorMsg);
    }
  };

  return { confirmPRCreation, handlePRError };
}
