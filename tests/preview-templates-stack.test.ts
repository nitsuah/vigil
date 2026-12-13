import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let rootFiles: string[] = [];

vi.mock('@/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { name: 'tester' }, accessToken: 'tok' }) }));
vi.mock('@octokit/rest', () => ({
    Octokit: class {
        repos = {
            get: async () => ({ data: { language: 'TypeScript' } }),
            getContent: async ({ path }: { path: string }) => {
                if (path === 'package.json') {
                    return { data: { content: Buffer.from('{"scripts":{"test":"x"}}').toString('base64') } };
                }
                if (path === '') return { data: rootFiles.map((name) => ({ name })) };
                throw new Error('404');
            },
        };
    },
}));

import { POST } from '@/app/api/preview-templates/route';

const TYPES = ['docker', 'env_template', 'ci_cd', 'pre_commit_hooks', 'testing_framework', 'linting', 'gitignore', 'dependabot'];

async function preview() {
    const res = await POST(
        new NextRequest('http://localhost/api/preview-templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ docTypes: TYPES, repoName: 'owner/repo' }),
        })
    );
    return (await res.json()) as {
        previews: { path: string; practiceType?: string; content: string }[];
        skipped: { practiceType: string }[];
    };
}

describe('POST /api/preview-templates stack detection', () => {
    beforeEach(() => {
        rootFiles = [];
    });

    it('previews no Node, Docker or .env files for a repo without package.json', async () => {
        rootFiles = ['README.md', 'vuln'];
        const { previews, skipped } = await preview();
        const paths = previews.map((p) => p.path).sort();
        expect(paths).toEqual(['.github/dependabot.yml', '.gitignore']);
        expect(skipped.map((s) => s.practiceType).sort()).toEqual(
            ['ci_cd', 'docker', 'env_template', 'linting', 'pre_commit_hooks', 'testing_framework']
        );
        const dependabot = previews.find((p) => p.practiceType === 'dependabot');
        expect(dependabot?.content).not.toContain('"npm"');
    });

    it('previews Node tooling for a package.json repo but never a Dockerfile without a start script', async () => {
        rootFiles = ['package.json'];
        const { previews, skipped } = await preview();
        const paths = previews.map((p) => p.path);
        expect(paths).toEqual(expect.arrayContaining(['.env.example', 'eslint.config.mjs', 'vitest.config.ts']));
        expect(paths).not.toContain('Dockerfile');
        expect(paths).not.toContain('docker-compose.yml');
        expect(skipped.map((s) => s.practiceType)).toEqual(['docker']);
    });
});
