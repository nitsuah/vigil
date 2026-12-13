import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const createPrForFiles = vi.fn(async () => 'https://github.com/o/r/pull/1');
const getContent = vi.fn();

vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'u' }, accessToken: 't' })) }));
vi.mock('@/lib/repo-access-guard', () => ({ denyIfNoRepoAccess: vi.fn(async () => null) }));
vi.mock('@/lib/db', () => ({ getNeonClient: () => async () => [{ full_name: 'o/r' }] }));
vi.mock('@/lib/log', () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/template-store', () => ({
  readTemplate: vi.fn(async (p: string) => `template:${p}`),
}));
vi.mock('@/lib/github', () => ({
  GitHubClient: class {
    getOctokit() {
      return { repos: { get: async () => ({ data: { language: 'TypeScript' } }), getContent } };
    }
    createPrForFiles = createPrForFiles;
  },
}));

import { POST } from '@/app/api/repos/[name]/fix-all-practices/route';

const call = (body: unknown) =>
  POST(
    new NextRequest('http://localhost/api/repos/r/fix-all-practices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ name: 'r' }) },
  );

const listing = (...names: string[]) => getContent.mockImplementation(async ({ path }: { path: string }) => {
  if (path === 'package.json') return { data: { content: Buffer.from('{"scripts":{"test":"x"}}').toString('base64') } };
  return { data: names.map(name => ({ name })) };
});

const NODE_TYPES = ['docker', 'env_template', 'ci_cd', 'pre_commit_hooks', 'testing_framework', 'linting'];

describe('fix-all-practices stack detection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('emits no Node, Docker or .env files for a repo without package.json', async () => {
    listing('README.md', 'vuln');
    const res = await call({ practiceTypes: [...NODE_TYPES, 'gitignore'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.addedTypes).toEqual(['gitignore']);
    expect(body.skipped.map((s: { practiceType: string }) => s.practiceType)).toEqual(NODE_TYPES);
    const paths = (createPrForFiles.mock.calls[0] as unknown[])[2] as { path: string }[];
    expect(paths.map(f => f.path)).toEqual(['.gitignore']);
  });

  it('also filters files that the modal sends back', async () => {
    listing('README.md');
    const res = await call({
      files: [
        { path: 'Dockerfile', content: 'x', practiceType: 'docker' },
        { path: 'docker-compose.yml', content: 'x', practiceType: 'docker' },
        { path: 'vitest.config.ts', content: 'x', practiceType: 'testing_framework' },
        { path: '.github/dependabot.yml', content: 'x', practiceType: 'dependabot' },
      ],
    });
    expect((await res.json()).addedTypes).toEqual(['dependabot']);
  });

  it('answers 400 with the skip reasons when nothing fits', async () => {
    listing('README.md');
    const res = await call({ practiceTypes: ['docker', 'env_template'] });
    expect(res.status).toBe(400);
    expect((await res.json()).skipped).toHaveLength(2);
    expect(createPrForFiles).not.toHaveBeenCalled();
  });

  it('keeps Node tooling for a package.json repo, but still no Dockerfile without a start script', async () => {
    listing('package.json');
    const res = await call({ practiceTypes: ['docker', 'linting', 'testing_framework', 'env_template'] });
    const body = await res.json();
    expect(body.addedTypes).toEqual(['linting', 'testing_framework', 'env_template']);
    expect(body.skipped.map((s: { practiceType: string }) => s.practiceType)).toEqual(['docker']);
  });

  it('keeps the python templates for a python repo whose primary language is not python', async () => {
    listing('requirements.txt');
    const res = await call({
      files: [
        { path: 'pytest.ini', content: 'x', practiceType: 'testing_framework' },
        { path: 'pyproject.toml', content: 'x', practiceType: 'linting' },
        { path: 'eslint.config.mjs', content: 'x', practiceType: 'linting' },
      ],
    });
    const body = await res.json();
    expect(body.addedTypes).toEqual(['testing_framework', 'linting']);
    expect(body.skipped).toHaveLength(1);
  });
});
