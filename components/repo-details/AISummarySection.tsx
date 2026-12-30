"use client";

import { Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { finishedSummary } from '@/lib/summary-text';

const STALE_AFTER_MS = 180 * 24 * 60 * 60 * 1000;

// Repos already regenerated on their own since the page loaded: one attempt
// each, so a failing provider isn't called again on every expand.
const autoRefreshed = new Set<string>();

interface AISummarySectionProps {
  aiSummary?: string;
  generatedAt?: string | null;
  repoName?: string;
  isAuthenticated?: boolean;
  generatingSummary?: boolean;
  /** `automatic` is true when nobody pressed Generate, so failures stay quiet. */
  onGenerateSummary?: (automatic?: boolean) => void;
  onDismiss?: () => void;
}

export function AISummarySection({
  aiSummary,
  generatedAt,
  repoName,
  isAuthenticated = true,
  generatingSummary = false,
  onGenerateSummary,
  onDismiss,
}: AISummarySectionProps) {
  const [isExpanded, setIsExpanded] = useState(true); // Expanded by default

  const hasSummary = aiSummary && aiSummary.trim() && !aiSummary.startsWith('Summary unavailable');

  const generatedMs = generatedAt ? Date.parse(generatedAt) : NaN;
  const generated = Number.isNaN(generatedMs) ? null : new Date(generatedMs).toISOString().slice(0, 10);
  const [openedAt] = useState(() => Date.now());
  const outOfDate = !generated || openedAt - generatedMs > STALE_AFTER_MS;

  // Summaries saved before cut-off generations were rejected may end mid-sentence,
  // so only whole sentences are shown. Undated ones also predate that guard and
  // may describe an old version of the project, so visitors don't see them.
  const shown = hasSummary && (isAuthenticated || generated) ? finishedSummary(aiSummary) : null;

  // A saved summary that is stale or cut off is replaced when its owner opens
  // the report. Repos with no summary wait for Generate.
  const needsRefresh = Boolean(hasSummary) && (outOfDate || !finishedSummary(aiSummary!));
  useEffect(() => {
    if (!needsRefresh || !isAuthenticated || !onGenerateSummary || !repoName || autoRefreshed.has(repoName)) return;
    autoRefreshed.add(repoName);
    onGenerateSummary(true);
  }, [needsRefresh, isAuthenticated, onGenerateSummary, repoName]);

  return (
    <div className="bg-gradient-to-br from-purple-900/30 via-slate-800/50 to-purple-800/20 rounded-lg overflow-hidden border border-purple-500/40 shadow-lg shadow-purple-500/10 hover:border-purple-400/50 transition-colors">
      <div className="w-full px-4 py-3 border-b border-slate-700/30 hover:bg-slate-700/40 transition-colors">
        <div className="flex items-center justify-between">
          <div 
            className="flex items-center gap-2 flex-1 cursor-pointer"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <Sparkles className="h-4 w-4 text-purple-400" />
            <h4 className="text-sm font-semibold text-slate-200">AI Summary</h4>
            <span className="text-slate-500 text-xs ml-2">{isExpanded ? '▼' : '▶'}</span>
          </div>
          {isAuthenticated && onGenerateSummary && repoName && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onGenerateSummary();
              }}
              disabled={generatingSummary}
              className="flex items-center gap-1.5 px-2 py-1 bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 rounded transition-colors disabled:opacity-50 text-xs font-medium"
              title="Generate AI summary"
            >
              <Sparkles className={`h-3 w-3 ${generatingSummary ? 'animate-pulse' : ''}`} />
              <span className="truncate">{generatingSummary ? 'Generating...' : 'Generate'}</span>
            </button>
          )}
        </div>
      </div>
      {isExpanded && (
        <div className="px-4 py-3">
          {shown ? (
            <div className="relative">
              {onDismiss && isAuthenticated && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismiss();
                  }}
                  className="absolute top-0 right-0 text-slate-400 hover:text-slate-200 transition-colors"
                  title="Hide AI summary"
                  aria-label="Hide AI summary"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
              <p className="text-sm text-slate-200 leading-relaxed pr-6">{shown}</p>
              <p className="mt-1 text-[11px] text-slate-400">
                {generated ? `Generated ${generated}` : 'Generation date not recorded'}
                {outOfDate && isAuthenticated && <span className="text-amber-400"> · May be out of date</span>}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-400 italic">No AI summary generated yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
