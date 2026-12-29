// Custom hooks for repository actions

import { useState } from 'react';
import type { Repo } from '@/types/repo';
import { createPRCreationHandlers, type FilePreview } from './repo-actions/pr-creation';
import { createRepoManagementHandlers } from './repo-actions/repo-management';
import { createTemplateFixHandlers } from './repo-actions/template-fixes';
import { useRepoSync } from './repo-actions/use-repo-sync';

export function useRepoActions(
  refetchRepos: () => Promise<void>,
  setRepos: React.Dispatch<React.SetStateAction<Repo[]>>,
  setToastMessage: (msg: string | null) => void
) {
  const [addingRepo, setAddingRepo] = useState(false);
  const [fixingDoc, setFixingDoc] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<FilePreview[]>([]);
  const [previewRepoName, setPreviewRepoName] = useState('');
  const [previewMode, setPreviewMode] = useState<'single' | 'batch'>('single');

  const { confirmPRCreation, handlePRError } = createPRCreationHandlers({
    getPreviewRepoName: () => previewRepoName,
    setFixingDoc,
    setPreviewModalOpen,
    setToastMessage,
  });

  const management = createRepoManagementHandlers({ refetchRepos, setAddingRepo, setToastMessage });
  const fixes = createTemplateFixHandlers({
    setFixingDoc,
    setPreviewFiles,
    setPreviewRepoName,
    setPreviewMode,
    setPreviewModalOpen,
    setToastMessage,
    handlePRError,
  });
  const sync = useRepoSync(refetchRepos, setRepos, setToastMessage);

  return {
    addingRepo,
    fixingDoc,
    previewModalOpen,
    previewFiles,
    previewRepoName,
    previewMode,
    setPreviewModalOpen,
    setPreviewFiles,
    setPreviewRepoName,
    setPreviewMode,
    ...management,
    ...fixes,
    ...sync,
    confirmPRCreation,
  };
}
