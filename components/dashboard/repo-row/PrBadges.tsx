// Open-PR and stale-review badges shown beside the repository name.

import React from 'react';
import { GitPullRequest } from 'lucide-react';
import { Repo } from '@/types/repo';

export function PrBadges({ repo }: { repo: Repo }) {
  return (
    <>
      {!repo.is_hidden && repo.open_prs !== undefined && repo.open_prs > 0 && (() => {
        const blocked = repo.prs_blocked_count ?? 0;
        const ready = repo.prs_ready_count ?? 0;
        const readinessKnown = blocked + ready > 0;
        const readinessSuffix = readinessKnown
          ? ` (${ready} ready to merge, ${blocked} blocked)`
          : '';
        return (
          <a
            href={`${repo.url}/pulls`}
            target="_blank"
            rel="noopener noreferrer"
            className={`relative p-1 rounded transition-colors ${
              readinessKnown && blocked === 0
                ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30'
            }`}
            title={`${repo.open_prs} open PRs${readinessSuffix}`}
            onClick={(e) => e.stopPropagation()}
          >
            <GitPullRequest className="h-4 w-4" />
            {blocked > 0 && (
              <span className="absolute -top-1 -right-1 bg-amber-500 text-white text-xs font-bold rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
                {blocked}
              </span>
            )}
          </a>
        );
      })()}
      {!repo.is_hidden && repo.stale_review_count !== undefined && repo.stale_review_count > 0 && ((): React.JSX.Element => {
        const staleNumbers = repo.stale_review_pr_numbers ?? [];
        // Link straight to the (lowest-numbered) stale PR so it's a
        // one-click jump to dismiss/re-request review and merge; fall
        // back to the generic PR list only for rows synced before
        // stale_review_pr_numbers existed.
        const staleHref = staleNumbers.length > 0 ? `${repo.url}/pull/${staleNumbers[0]}` : `${repo.url}/pulls`;
        const staleTitle =
          staleNumbers.length > 0
            ? `${repo.stale_review_count} PR(s) blocked by a stale review — all threads resolved and CI green, but review still says changes requested: #${staleNumbers.join(', #')}`
            : `${repo.stale_review_count} PR(s) blocked by a stale review — all threads resolved and CI green, but review still says changes requested`;
        return (
          <a
            href={staleHref}
            target="_blank"
            rel="noopener noreferrer"
            className="relative p-1 bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 rounded transition-colors"
            title={staleTitle}
            onClick={(e: React.MouseEvent<HTMLAnchorElement>) => e.stopPropagation()}
          >
            <GitPullRequest className="h-4 w-4" />
            <span className="absolute -top-1 -right-1 bg-purple-500 text-white text-xs font-bold rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
              {repo.stale_review_count}
            </span>
          </a>
        );
      })()}
    </>
  );
}
