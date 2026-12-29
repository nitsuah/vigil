import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const octokit = {
    actions: { listRepoWorkflows: vi.fn(), createWorkflowDispatch: vi.fn() },
    repos: { get: vi.fn() },
    issues: { createLabel: vi.fn() },
};
const push = vi.fn();

vi.mock('@/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: {}, accessToken: 't' }) }));
vi.mock('@/lib/githubClient', () => ({ createOctokitClient: () => octokit }));
vi.mock('@/lib/db', () => ({ ensureSchema: vi.fn(), getNeonClient: () => vi.fn().mockResolvedValue([{ id: '1' }]) }));
vi.mock('@/lib/repo-access', () => ({ checkPushAccess: (...a: unknown[]) => push(...a) }));

import { POST } from '@/app/api/repos/[name]/journeys/trigger/route';
import { createJourneyLabels, journeysFiles } from '@/lib/journeys-scaffold';

const trigger = (fullName = 'o/app') => POST(new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ fullName }) }), { params: Promise.resolve({ name: 'app' }) });

beforeEach(() => {
    vi.clearAllMocks();
    push.mockResolvedValue('push');
    octokit.actions.listRepoWorkflows.mockResolvedValue({ data: { workflows: [{ id: 7, path: '.github/workflows/journeys.yml' }] } });
    octokit.repos.get.mockResolvedValue({ data: { default_branch: 'main' } });
});

describe('POST journeys/trigger', () => {
    it('dispatches the journeys workflow on the default branch', async () => {
        expect((await trigger()).status).toBe(200);
        expect(octokit.actions.createWorkflowDispatch).toHaveBeenCalledWith({ owner: 'o', repo: 'app', workflow_id: 7, ref: 'main' });
    });

    it('dispatches the named owner, not another repo with the same short name', async () => {
        await trigger('z/app');
        expect(octokit.actions.createWorkflowDispatch).toHaveBeenCalledWith(expect.objectContaining({ owner: 'z' }));
        expect((await trigger('z/other')).status).toBe(400);
    });

    it('prefers journeys.yml over another journeys workflow', async () => {
        octokit.actions.listRepoWorkflows.mockResolvedValue({
            data: { workflows: [{ id: 1, path: '.github/workflows/journeys-pr.yml' }, { id: 7, path: '.github/workflows/journeys.yml' }] },
        });
        await trigger();
        expect(octokit.actions.createWorkflowDispatch).toHaveBeenCalledWith(expect.objectContaining({ workflow_id: 7 }));
    });

    it('refuses a caller without write access', async () => {
        push.mockResolvedValue('denied');
        expect((await trigger()).status).toBe(403);
        expect(octokit.actions.createWorkflowDispatch).not.toHaveBeenCalled();
    });

    it('answers 404 when there is no journeys workflow', async () => {
        octokit.actions.listRepoWorkflows.mockResolvedValue({ data: { workflows: [] } });
        expect((await trigger()).status).toBe(404);
    });
});

describe('journeys scaffold', () => {
    const read = (files: Record<string, string>) => async (p: string) => files[p] ?? null;

    it('adds the recipe, the script and ignore lines', async () => {
        const repo = { 'package.json': '{"type":"module","scripts":{"dev":"vite"}}', '.gitignore': 'node_modules' };
        const files = (await journeysFiles(new Set(Object.keys(repo)), read(repo)))!;
        const byPath = Object.fromEntries(files.map((f) => [f.path, f.content]));
        expect(byPath['.github/workflows/journeys.yml']).toContain('workflow_dispatch');
        expect(byPath['tests/journeys/journey.js']).toContain('test.step');
        expect(byPath['tests/journeys/package.json']).toContain('commonjs');
        expect(JSON.parse(byPath['package.json']).scripts).toEqual({ dev: 'vite', 'test:journeys': 'playwright test -c playwright.journeys.config.ts' });
        expect(byPath['.gitignore']).toBe('node_modules\n/journeys-report/\n/test-results/\n');
    });

    it('leaves existing files alone', async () => {
        const repo = { 'package.json': '{"scripts":{"test:journeys":"x"}}', '.gitignore': '/journeys-report/\n/test-results/\n' };
        const files = (await journeysFiles(new Set([...Object.keys(repo), '.github/workflows/journeys.yml']), read(repo)))!;
        expect(files.map((f) => f.path)).not.toEqual(expect.arrayContaining(['.github/workflows/journeys.yml']));
        expect(files.map((f) => f.path)).not.toContain('package.json');
        expect(files.map((f) => f.path)).not.toContain('.gitignore');
    });

    it('adds no second workflow beside one with another name', async () => {
        const repo = { 'package.json': '{}' };
        const files = (await journeysFiles(new Set(['package.json', '.github/workflows/nightly-journeys.yml']), read(repo)))!;
        expect(files.map((f) => f.path)).not.toContain('.github/workflows/journeys.yml');
        expect(files.map((f) => f.path)).toContain('tests/journeys/journey.js');
    });

    it('needs a package.json', async () => {
        expect(await journeysFiles(new Set(), read({}))).toBeNull();
    });

    it('keeps going when a label already exists', async () => {
        octokit.issues.createLabel.mockRejectedValueOnce({ status: 422 }).mockResolvedValue({});
        await createJourneyLabels(octokit as never, 'o', 'app');
        expect(octokit.issues.createLabel).toHaveBeenCalledTimes(2);
    });
});
