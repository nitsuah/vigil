// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JourneysAgentRuns } from './JourneysAgentRuns';

const queued = {
    id: 't1', type: 'journeys-review', status: 'queued', payload: { mode: 'review' }, error: null,
};

function stubFetch(tasks: unknown[], runtimeConfigured: boolean) {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ tasks, runtimeConfigured }) })
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

describe('JourneysAgentRuns', () => {
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('says a queued run is waiting and nothing is run without a runtime, and can cancel it', async () => {
        const fetchMock = stubFetch([queued], false);
        render(<JourneysAgentRuns repoName="r" fullName="o/r" />);
        expect(await screen.findByText(/Waiting for an agent runtime/)).toBeTruthy();
        expect(screen.getByText(/nothing is run/)).toBeTruthy();
        fireEvent.click(screen.getByText('Cancel'));
        await waitFor(() =>
            expect(fetchMock).toHaveBeenCalledWith('/api/agent/tasks?id=t1', { method: 'DELETE' })
        );
    });

    it('lists every waiting run past the history limit, and can refresh a sending one', async () => {
        const runs = Array.from({ length: 7 }, (_, i) => ({ ...queued, id: `t${i}` }));
        const done = Array.from({ length: 6 }, (_, i) => ({ ...queued, id: `d${i}`, status: 'cancelled' }));
        stubFetch([...runs, ...done], false);
        render(<JourneysAgentRuns repoName="r" fullName="o/r" />);
        await waitFor(() => expect(screen.getAllByText('Cancel')).toHaveLength(7));
        expect(screen.getAllByText('Cancelled')).toHaveLength(5);
        cleanup();
        stubFetch([{ ...queued, status: 'in_progress' }], true);
        render(<JourneysAgentRuns repoName="r" fullName="o/r" />);
        expect(await screen.findByText('Check again')).toBeTruthy();
    });

    it('queues a mode only after confirmation, and needs an issue number to fix', async () => {
        const fetchMock = stubFetch([], true);
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
        render(<JourneysAgentRuns repoName="r" fullName="o/r" />);
        fireEvent.click(screen.getByText('Fix'));
        expect(screen.getByRole('alert').textContent).toContain('issue number');
        fireEvent.click(screen.getByText('Review'));
        const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
        expect(posts()).toHaveLength(0);
        fireEvent.change(screen.getByLabelText('Issue number to fix'), { target: { value: '12' } });
        fireEvent.click(screen.getByText('Fix'));
        await waitFor(() => expect(posts()).toHaveLength(1));
        expect(JSON.parse(posts()[0][1]!.body as string)).toEqual({ fullName: 'o/r', mode: 'fix', issue: 12 });
        expect(confirm).toHaveBeenCalledTimes(2);
    });
});
