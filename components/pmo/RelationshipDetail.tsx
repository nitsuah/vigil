"use client";

import { X } from 'lucide-react';
import type { PmoRepoSummary } from '@/app/api/pmo/overview/route';
import type { Relationship } from '@/lib/relationships';

const short = (fullName: string) => fullName.split('/')[1] ?? fullName;

function Links({ title, edges, other }: {
    title: string;
    edges: Relationship[];
    other: (e: Relationship) => string;
}): React.JSX.Element {
    return (
        <div>
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{title} ({edges.length})</h4>
            {edges.length === 0 ? <p className="text-slate-500">None</p> : (
                <ul className="space-y-0.5">
                    {edges.map((e) => (
                        <li key={e.id} className="text-slate-300 break-words">
                            <span className="font-semibold">{short(other(e))}</span>
                            <span className="text-slate-500"> · {e.kind.replace('_', ' ')}{e.status === 'proposed' ? ' · proposed' : ''}</span>
                            <span className="block text-slate-400">{e.context}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/** What one repo on the map uses and is used by. `repo` is undefined for repos Vigil does not track. */
export function RelationshipDetail({ name, repo, edges, onClose }: {
    name: string;
    repo: PmoRepoSummary | undefined;
    edges: Relationship[];
    onClose: () => void;
}): React.JSX.Element {
    return (
        <section aria-label={`Details for ${name}`} className="mt-2 rounded-lg border border-indigo-500/30 bg-slate-950/80 p-3 text-xs space-y-2 shadow-lg shadow-black/40">
            <div className="flex items-start gap-2">
                <div className="min-w-0">
                    <h3 className="font-semibold text-slate-100 break-all">
                        {repo ? <a href={repo.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{name}</a> : name}
                    </h3>
                    <p className="text-slate-500">
                        {repo
                            ? `Health ${repo.health_score ?? 'unknown'} · CI ${repo.ci_status ?? 'unknown'} · ${repo.open_prs} open PR(s)`
                            : 'Not tracked by Vigil'}
                    </p>
                </div>
                <button type="button" onClick={onClose} aria-label="Close details" className="ml-auto p-1 text-slate-500 hover:text-slate-200">
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>
            <Links title="Uses" edges={edges.filter((e) => e.source === name)} other={(e) => e.target} />
            <Links title="Used by" edges={edges.filter((e) => e.target === name)} other={(e) => e.source} />
        </section>
    );
}
