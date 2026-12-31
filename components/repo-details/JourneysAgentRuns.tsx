"use client";

import { useCallback, useEffect, useState } from 'react';
import type { AgentTask, TaskStatus } from '@/lib/agent-queue';
import type { JourneysMode } from '@/lib/journeys-agent';

const STATUS_TEXT: Record<TaskStatus, string> = {
    queued: 'Waiting for an agent runtime',
    in_progress: 'Sending to the runtime',
    dispatched: 'Sent to the runtime',
    failed: 'Failed',
    cancelled: 'Cancelled',
};

const SHOWN = 5;
const BUTTON = 'px-2 py-1 rounded border border-indigo-500/40 text-xs text-indigo-200 hover:bg-indigo-500/10 disabled:opacity-50';

function describe(task: AgentTask): string {
    const { mode, issue, feature } = task.payload as { mode?: string; issue?: number; feature?: string };
    if (mode === 'fix') return `fix #${issue}`;
    if (mode === 'adopt' && feature) return `add ${feature}`;
    return mode ?? task.type;
}

/** Queue the /journeys review, adopt and fix modes, and show what became of them. */
export function JourneysAgentRuns({ repoName, fullName }: { repoName: string; fullName: string }) {
    const [tasks, setTasks] = useState<AgentTask[]>([]);
    const [configured, setConfigured] = useState(true);
    const [issue, setIssue] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    const load = useCallback(async (signal?: AbortSignal) => {
        try {
            const res = await fetch(`/api/agent/tasks?repo=${encodeURIComponent(fullName)}`, { signal });
            if (!res.ok) throw new Error(String(res.status));
            const body = await res.json() as { tasks: AgentTask[]; runtimeConfigured: boolean };
            setTasks(body.tasks.filter((t) => t.type.startsWith('journeys-')));
            setConfigured(body.runtimeConfigured);
        } catch (err) {
            if ((err as Error).name !== 'AbortError') setMessage('Could not read the agent queue.');
        }
    }, [fullName]);

    useEffect(() => {
        const controller = new AbortController();
        void (async () => { await load(controller.signal); })();
        return () => controller.abort();
    }, [load]);

    const send = async (request: () => Promise<Response>, fallback: string) => {
        setBusy(true);
        setMessage('');
        try {
            const res = await request();
            if (!res.ok) setMessage(((await res.json()) as { error?: string }).error ?? fallback);
        } catch {
            setMessage(fallback);
        }
        await load();
        setBusy(false);
    };

    const queue = (mode: JourneysMode) => {
        const number = Number(issue);
        if (mode === 'fix' && !(Number.isSafeInteger(number) && number > 0)) {
            setMessage('Enter the bot:journey issue number to fix.');
            return;
        }
        if (!window.confirm(`Queue a journeys ${mode} run for ${fullName}? An agent will work on the repository.`)) return;
        void send(
            () => fetch(`/api/repos/${encodeURIComponent(repoName)}/journeys/agent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fullName, mode, ...(mode === 'fix' ? { issue: number } : {}) }),
            }),
            'Could not queue the run.'
        );
    };

    // Every waiting run stays listed, so it can be cancelled; only history is cut.
    const history = tasks.filter((task) => task.status !== 'queued').slice(0, SHOWN);
    const shown = tasks.filter((task) => task.status === 'queued' || history.includes(task));

    return (
        <div className="pt-2 mt-1 border-t border-slate-600/30 space-y-1.5">
            <p className="text-xs text-slate-400">Agent runs</p>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={busy} onClick={() => queue('review')} className={BUTTON}>Review</button>
                <button type="button" disabled={busy} onClick={() => queue('adopt')} className={BUTTON}>Adopt</button>
                <input
                    type="number"
                    min={1}
                    value={issue}
                    onChange={(e) => setIssue(e.target.value)}
                    aria-label="Issue number to fix"
                    placeholder="Issue #"
                    className="w-20 px-2 py-1 rounded border border-slate-600/50 bg-slate-900 text-xs text-slate-200"
                />
                <button type="button" disabled={busy} onClick={() => queue('fix')} className={BUTTON}>Fix</button>
            </div>
            {!configured && (
                <p className="text-xs text-amber-400">
                    No agent runtime is configured, so queued runs wait and nothing is run.
                </p>
            )}
            {message && <p className="text-xs text-red-300" role="alert">{message}</p>}
            {tasks.length > 0 && (
                <ul className="space-y-1">
                    {shown.map((task) => (
                        <li key={task.id} className="text-xs">
                            <span className="flex items-center justify-between gap-2">
                                <span className="text-slate-200">{describe(task)}</span>
                                <span className={task.status === 'failed' ? 'text-red-300' : 'text-slate-400'}>
                                    {STATUS_TEXT[task.status]}
                                    {task.status === 'queued' && (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void send(
                                                () => fetch(`/api/agent/tasks?id=${encodeURIComponent(task.id)}`, { method: 'DELETE' }),
                                                'Could not cancel the run.'
                                            )}
                                            className="ml-2 underline hover:text-slate-200 disabled:opacity-50"
                                        >
                                            Cancel
                                        </button>
                                    )}
                                </span>
                            </span>
                            {task.error && <span className="block text-slate-500">{task.error}</span>}
                        </li>
                    ))}
                </ul>
            )}
            {tasks.some((t) => t.status === 'queued' || t.status === 'in_progress') && (
                <button type="button" disabled={busy} onClick={() => void send(
                    () => fetch(`/api/agent/tasks?repo=${encodeURIComponent(fullName)}`),
                    'Could not retry.'
                )} className="text-xs underline text-slate-400 hover:text-slate-200 disabled:opacity-50">
                    Check again
                </button>
            )}
        </div>
    );
}
