"use client";

import { useEffect, useState } from 'react';
import { RefreshCw, Route } from 'lucide-react';
import type { JourneysHealth } from '@/lib/journeys-metrics';
import { JourneysAgentRuns } from './JourneysAgentRuns';
import { JourneysStatusBadge } from './JourneysStatusBadge';

interface JourneysSectionProps {
    repoName?: string;
    repoUrl?: string;
    /** owner/name; needed to start a run. */
    fullName?: string;
    /** Journeys practice state from best practices; the section hides when missing. */
    practiceStatus?: string;
    isAuthenticated?: boolean;
}

type LoadState =
    | { kind: 'loading' }
    | { kind: 'error' }
    | { kind: 'ready'; health: JourneysHealth };

function issuesHref(repoUrl: string | undefined, label: string): string | undefined {
    const base = repoUrl?.trim().replace(/\/$/, '');
    return base ? `${base}/issues?q=is%3Aissue+is%3Aopen+label%3A${encodeURIComponent(label)}` : undefined;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{label}</span>
            <span className="text-slate-200 font-medium">{children}</span>
        </div>
    );
}

function IssueCount({ count, capped, href }: { count: number; capped: boolean; href: string | undefined }) {
    const text = capped ? `${count}+` : String(count);
    return href
        ? <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline">{text}</a>
        : <>{text}</>;
}

export function JourneysSection({ repoName, repoUrl, fullName, practiceStatus, isAuthenticated }: JourneysSectionProps) {
    // Results are tagged with the repo they belong to, so a new repoName shows
    // loading instead of the previous repo's numbers.
    const [loaded, setLoaded] = useState<{ repo?: string; state: LoadState }>({ state: { kind: 'loading' } });
    const state: LoadState = loaded.repo === repoName ? loaded.state : { kind: 'loading' };
    const [attempt, setAttempt] = useState(0);
    const hasNightly = practiceStatus === 'healthy';
    const [run, setRun] = useState<{ repo?: string; busy: boolean; message: string }>({ busy: false, message: '' });
    const runState = run.repo === repoName ? run : { busy: false, message: '' };

    const runNow = async () => {
        if (!repoName || !fullName || !window.confirm(`Run journeys for ${fullName} now? This uses GitHub Actions minutes and may file issues.`)) return;
        setRun({ repo: repoName, busy: true, message: '' });
        let message = 'Could not start the run.';
        try {
            const res = await fetch(`/api/repos/${encodeURIComponent(repoName)}/journeys/trigger`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fullName }),
            });
            message = res.ok
                ? 'Run started. Reload the page after it finishes to see the results.'
                : ((await res.json()) as { error?: string }).error ?? message;
        } catch {
            // keep the default message
        }
        setRun({ repo: repoName, busy: false, message });
    };

    useEffect(() => {
        if (!hasNightly || !repoName || !isAuthenticated) return;
        const controller = new AbortController();
        void (async () => {
            try {
                const res = await fetch(`/api/repos/${encodeURIComponent(repoName)}/journeys`, { signal: controller.signal });
                if (!res.ok) throw new Error(String(res.status));
                const body = await res.json() as { health: JourneysHealth };
                setLoaded({ repo: repoName, state: { kind: 'ready', health: body.health } });
            } catch (err) {
                if ((err as Error).name !== 'AbortError') setLoaded({ repo: repoName, state: { kind: 'error' } });
            }
        })();
        return () => controller.abort();
    }, [hasNightly, repoName, isAuthenticated, attempt]);

    // A repo without journeys only offers agent runs, to someone signed in.
    const missing = practiceStatus === 'missing';
    if (practiceStatus !== 'healthy' && practiceStatus !== 'dormant' && !(missing && isAuthenticated)) return null;
    if (hasNightly && !isAuthenticated) return null;

    return (
        <div className="bg-slate-800/50 rounded-lg overflow-hidden border border-slate-600/40" data-tour="journeys">
            <div className="px-4 py-3 border-b border-slate-600/30 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <Route className="h-4 w-4 text-indigo-300" aria-hidden="true" />
                    Journeys
                </h3>
                {state.kind === 'ready' && hasNightly && <JourneysStatusBadge status={state.health.status} />}
            </div>
            <div className="px-4 py-3 space-y-1.5" aria-live="polite">
                {missing && <p className="text-xs text-slate-400">This repo has no journeys yet.</p>}
                {!hasNightly && !missing && (
                    <p className="text-xs text-slate-400">Journeys exist but no nightly workflow runs them, so there are no results to show.</p>
                )}
                {hasNightly && state.kind === 'loading' && (
                    <p className="flex items-center gap-2 text-xs text-slate-400" role="status">
                        <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" /> Loading journeys…
                    </p>
                )}
                {hasNightly && state.kind === 'error' && (
                    <div role="alert" className="text-xs text-red-300 flex items-center justify-between gap-2">
                        <span>Could not read journeys results from GitHub.</span>
                        <button
                            type="button"
                            onClick={() => { setLoaded({ repo: repoName, state: { kind: 'loading' } }); setAttempt((n) => n + 1); }}
                            className="px-2 py-0.5 rounded border border-red-500/40 hover:bg-red-500/10"
                        >
                            Retry
                        </button>
                    </div>
                )}
                {hasNightly && state.kind === 'ready' && (state.health.status === 'none'
                    ? <p className="text-xs text-slate-400">The nightly has not recorded a run yet.</p>
                    : (
                        <>
                            <Row label="Last run">
                                {state.health.lastRunUrl
                                    ? <a href={state.health.lastRunUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">{state.health.lastRunDate ?? 'unknown date'}</a>
                                    : (state.health.lastRunDate ?? 'unknown date')}
                                {' · '}{state.health.passed}/{state.health.total} passed
                            </Row>
                            <Row label="Flaky">{state.health.flaky}</Row>
                            <Row label="@feature coverage">
                                {state.health.coverage ? `${state.health.coverage.covered}/${state.health.coverage.total}` : '—'}
                            </Row>
                        </>
                    ))}
                {hasNightly && isAuthenticated && fullName && (
                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => void runNow()}
                            disabled={runState.busy}
                            className="px-2 py-1 rounded border border-indigo-500/40 text-xs text-indigo-200 hover:bg-indigo-500/10 disabled:opacity-50"
                        >
                            {runState.busy ? 'Starting…' : 'Run journeys now'}
                        </button>
                        {runState.message && <span className="text-xs text-slate-400" role="status">{runState.message}</span>}
                    </div>
                )}
                {hasNightly && state.kind === 'ready' && (
                    <>
                        <Row label="Open bot:journey issues"><IssueCount count={state.health.openJourneyIssues} capped={state.health.journeyIssuesCapped} href={issuesHref(repoUrl, 'bot:journey')} /></Row>
                        <Row label="Open bot:review issues"><IssueCount count={state.health.openReviewIssues} capped={state.health.reviewIssuesCapped} href={issuesHref(repoUrl, 'bot:review')} /></Row>
                    </>
                )}
                {isAuthenticated && repoName && fullName && (
                    <JourneysAgentRuns key={fullName} repoName={repoName} fullName={fullName} />
                )}
            </div>
        </div>
    );
}
