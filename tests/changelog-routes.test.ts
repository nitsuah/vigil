import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  tags: [] as unknown[],
  committed: [] as { path: string; content: string }[],
}));

vi.mock('@/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { name: 'tester' }, accessToken: 'tok' }) }));
vi.mock('@octokit/rest', () => ({
  Octokit: class {
    repos = {
      get: async () => ({ data: { language: 'TypeScript' } }),
      getContent: async () => {
        throw new Error('404');
      },
      listTags: async () => ({ data: state.tags }),
    };
  },
}));
vi.mock('@/lib/repo-access-guard', () => ({ denyIfNoRepoAccess: async () => null }));
vi.mock('@/lib/db', () => ({
  getNeonClient: () => async (strings: TemplateStringsArray) =>
    strings.join('').includes('FROM repos') ? [{ id: 1, full_name: 'acme/widget' }] : [],
}));
vi.mock('@/lib/github', () => ({
  GitHubClient: class {
    async createPrForFiles(_repo: string, _branch: string, files: { path: string; content: string }[]) {
      state.committed = files;
      return 'https://example.test/pr/1';
    }
  },
}));

import { POST as preview } from '@/app/api/preview-templates/route';
import { POST as fixAll } from '@/app/api/repos/[name]/fix-all-standards/route';

const post = (url: string, body: unknown) =>
  new NextRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

async function previewChangelog(): Promise<string> {
  const res = await preview(
    post('http://localhost/api/preview-templates', { docTypes: ['changelog'], repoName: 'acme/widget' })
  );
  const { previews } = (await res.json()) as { previews: { path: string; content: string }[] };
  return previews.find((p) => p.path === 'CHANGELOG.md')?.content ?? '';
}

async function fixAllChangelog(): Promise<string> {
  await fixAll(post('http://localhost/api/repos/widget/fix-all-standards', { standardTypes: ['changelog'] }), {
    params: Promise.resolve({ name: 'widget' }),
  });
  return state.committed.find((f) => f.path === 'CHANGELOG.md')?.content ?? '';
}

describe.each([
  ['preview-templates', previewChangelog],
  ['fix-all-standards', fixAllChangelog],
])('%s changelog', (_route, generate) => {
  beforeEach(() => {
    state.tags = [];
    state.committed = [];
  });

  it('has no version section or tag links without tags', async () => {
    const content = await generate();
    expect(content).toContain('## [Unreleased]');
    expect(content).not.toContain('0.1.0]');
    expect(content).not.toContain('YOUR_USERNAME');
  });

  it('links the real repo when tags exist', async () => {
    state.tags = [{ name: 'v0.1.0' }];
    expect(await generate()).toContain('https://github.com/acme/widget/releases/tag/v0.1.0');
  });
});
