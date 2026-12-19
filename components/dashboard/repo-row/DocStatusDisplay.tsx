// DocStatusDisplay component extracted from RepoTableRow.tsx

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  XCircle,
  ChevronsLeft,
  Play,
  RefreshCw,
} from 'lucide-react';
import { formatTimeAgo } from '@/lib/dashboard-utils';
import { detectRepoType, RepoType } from '@/lib/repo-type';
import { DocStatusList } from './DocStatusList';
import type { Repo, RepoDetails } from '@/types/repo';

interface DocStatusDisplayProps {
  repo: Repo;
  details: RepoDetails | undefined;
  isLoadingDetails?: boolean;
  docHealth: { score: number } | null;
  repoName: string;
  lastSynced: string | null;
  fixingDoc: boolean;
  syncingRepo: string | null;
  isAuthenticated?: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onFixAllDocs: () => void;
  onSyncSingleRepo: () => void;
}

export function DocStatusDisplay({
  repo,
  details,
  isLoadingDetails = false,
  docHealth,
  repoName,
  lastSynced,
  fixingDoc,
  syncingRepo,
  isAuthenticated = true,
  expanded,
  onToggleExpanded,
  onFixAllDocs,
  onSyncSingleRepo,
}: DocStatusDisplayProps): React.JSX.Element {
  // Calculate repo type within this component
  const repoType = repo.repo_type
    ? (repo.repo_type as RepoType)
    : detectRepoType(repo.name, repo.description, repo.language, repo.topics).type;

  // Calculate existingDocs set (must be before conditional return to satisfy hooks rules)
  const existingDocs = useMemo(
    () => details ? new Set(details.docStatuses.filter(d => d.exists).map(d => d.doc_type)) : new Set(),
    [details]
  );

  if (!details) {
    if (isLoadingDetails) {
      // Details are being fetched in the background — show placeholder icons
      return (
        <div className="flex items-center gap-2 animate-pulse" aria-label="Loading doc status">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-4 w-4 rounded-full bg-slate-700/60" />
          ))}
        </div>
      );
    }
    if (!isAuthenticated) {
      return (
        <span className="text-xs text-slate-400">{formatTimeAgo(lastSynced)}</span>
      );
    }
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onSyncSingleRepo();
        }}
        disabled={syncingRepo === repoName}
        className="text-xs text-slate-400 hover:text-blue-400 transition-colors flex items-center gap-1 disabled:opacity-50"
        title="Click to sync and load docs"
      >
        <RefreshCw className={`h-3 w-3 ${syncingRepo === repoName ? 'animate-spin' : ''}`} />
        {syncingRepo === repoName ? 'Syncing...' : formatTimeAgo(lastSynced)}
      </button>
    );
  }

  const coreDocs = ['readme', 'roadmap', 'tasks', 'metrics', 'features'];
  const allDocsPresent = coreDocs.every((docType) =>
    details.docStatuses.find((d) => d.doc_type === docType && d.exists)
  );

  // Build doc health tooltip
  const expectedDocsMap: Record<string, string[]> = {
    'web-app': ['readme', 'features', 'roadmap', 'tasks', 'metrics'],
    'game': ['readme', 'features', 'roadmap', 'tasks', 'metrics'],
    'library': ['readme', 'features', 'changelog', 'metrics'],
    'tool': ['readme', 'features', 'roadmap', 'tasks', 'metrics'],
    'bot': ['readme', 'features', 'roadmap', 'tasks', 'metrics'],
    'research': ['readme', 'features', 'metrics'],
    'unknown': ['readme', 'features', 'roadmap', 'metrics']
  };
  const expectedDocs = expectedDocsMap[repoType] || expectedDocsMap['unknown'];
  const presentCount = expectedDocs.filter((docType: string) => existingDocs.has(docType)).length;

  const docHealthTooltip = [
    `Repo Type: ${repoType}`,
    `Score: ${presentCount}/${expectedDocs.length} docs present = ${docHealth?.score}%`,
    '',
    'Expected Documents:',
    ...expectedDocs.map((docType: string) => {
      const doc = details.docStatuses.find((d) => d.doc_type === docType);
      const exists = doc && doc.exists;
      const healthState = doc?.health_state || (exists ? 'healthy' : 'missing');
      const status = exists ? (healthState === 'healthy' ? '✓' : healthState === 'dormant' ? '~' : '!') : '✗';
      return `  ${status} ${docType.toUpperCase()}: ${healthState}`;
    })
  ].join('\n');

  // Collapsed (default) state: one icon giving a relative doc-health scale —
  // not the A-F grade and not the raw percentage, just a coarse signal.
  // Click expands to the full per-doc icon breakdown (the previous default).
  if (!expanded) {
    const score = docHealth?.score ?? 0;
    const tier =
      score >= 80
        ? { Icon: CheckCircle2, color: 'text-green-400', label: 'Docs healthy' }
        : score >= 40
          ? { Icon: AlertCircle, color: 'text-yellow-400', label: 'Docs need attention' }
          : { Icon: XCircle, color: 'text-red-400', label: 'Docs missing or unhealthy' };
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleExpanded();
        }}
        className={`p-1 rounded transition-colors hover:bg-slate-700/50 ${tier.color}`}
        title={`${tier.label} — click to see each document\n\n${docHealthTooltip}`}
        aria-label={`${tier.label}. Click to expand doc status`}
        aria-expanded={false}
      >
        <tier.Icon className="h-5 w-5" />
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2" title={docHealthTooltip}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleExpanded();
        }}
        className="p-0.5 rounded text-slate-500 hover:text-slate-300 hover:bg-slate-700/50 transition-colors"
        title="Collapse doc status"
        aria-label="Collapse doc status"
        aria-expanded={true}
      >
        <ChevronsLeft className="h-3.5 w-3.5" />
      </button>
      <DocStatusList docStatuses={details.docStatuses} />
      {isAuthenticated && !allDocsPresent && docHealth && docHealth.score < 100 && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFixAllDocs();
          }}
          className="ml-2 p-1 bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 rounded transition-colors"
          title="Fix all missing docs"
          disabled={fixingDoc}
        >
          <Play className="h-3.5 w-3.5 fill-current" />
        </button>
      )}
    </div>
  );
}