import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { RelationshipMap } from './RelationshipMap';
import type { PmoRepoSummary } from '@/app/api/pmo/overview/route';

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

const edge = (id: string, source: string, target: string, context: string) =>
    ({ id, source, target, kind: 'calls', context, status: 'confirmed' });

const repos = [{
    id: '1', name: 'app', full_name: 'o/app', url: 'https://github.com/o/app',
    health_score: 80, ci_status: 'passing', open_prs: 2,
}] as PmoRepoSummary[];

describe('RelationshipMap detail view', () => {
    it('shows what the clicked repo uses and is used by, and closes again', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                relationships: [edge('1', 'o/app', 'o/api', 'posts to the api'), edge('2', 'o/web', 'o/app', 'embeds the app')],
                kinds: { calls: 'calls' },
            }),
        }));
        render(<RelationshipMap repos={repos} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Show details for o/app' }));

        const detail = within(screen.getByRole('region', { name: 'Details for o/app' }));
        expect(detail.getByText('Health 80 · CI passing · 2 open PR(s)')).toBeTruthy();
        expect(detail.getByText('Uses (1)').parentElement!.textContent).toContain('posts to the api');
        expect(detail.getByText('Used by (1)').parentElement!.textContent).toContain('embeds the app');

        fireEvent.click(detail.getByRole('button', { name: 'Close details' }));
        expect(screen.queryByRole('region', { name: 'Details for o/app' })).toBeNull();

        fireEvent.keyDown(screen.getByRole('button', { name: 'Show details for o/api' }), { key: 'Enter' });
        expect(screen.getByRole('region', { name: 'Details for o/api' }).textContent).toContain('Not tracked by Vigil');
    });
});
