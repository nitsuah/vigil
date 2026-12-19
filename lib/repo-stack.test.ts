import { describe, it, expect } from 'vitest';
import { adaptDependabot, detectRepoStack, loadRepoStack, skipReasonForPractice, EMPTY_STACK } from './repo-stack';
import fs from 'fs';
import path from 'path';

describe('detectRepoStack', () => {
  it('finds nothing in a repo with no manifests', () => {
    expect(detectRepoStack(['README.md', 'vuln', 'docs'])).toEqual(EMPTY_STACK);
  });

  it('detects package.json and a start script', () => {
    const stack = detectRepoStack(['package.json'], { scripts: { start: 'node server.js' } });
    expect(stack).toEqual({ hasPackageJson: true, hasStartScript: true, hasPython: false });
  });

  it('does not count an empty or missing start script', () => {
    expect(detectRepoStack(['package.json'], { scripts: { start: '  ' } }).hasStartScript).toBe(false);
    expect(detectRepoStack(['package.json'], { scripts: { test: 'x' } }).hasStartScript).toBe(false);
    expect(detectRepoStack(['package.json'], null).hasStartScript).toBe(false);
  });

  it('ignores a start script when package.json is absent from the listing', () => {
    expect(detectRepoStack(['README.md'], { scripts: { start: 'x' } }).hasStartScript).toBe(false);
  });

  it('requires the exact package.json filename', () => {
    expect(detectRepoStack(['Package.json']).hasPackageJson).toBe(false);
  });

  it('detects python manifests case-insensitively', () => {
    expect(detectRepoStack(['Pyproject.toml']).hasPython).toBe(true);
    expect(detectRepoStack(['requirements.txt']).hasPython).toBe(true);
  });
});

describe('skipReasonForPractice', () => {
  const none = EMPTY_STACK;
  const node = detectRepoStack(['package.json'], { scripts: { test: 'vitest' } });
  const server = detectRepoStack(['package.json'], { scripts: { start: 'node .' } });
  const py = detectRepoStack(['pyproject.toml']);

  it.each(['docker', 'env_template', 'ci_cd', 'pre_commit_hooks', 'testing_framework', 'linting'])(
    'skips %s without package.json',
    (type) => {
      expect(skipReasonForPractice(type, none)).toBeTruthy();
    },
  );

  it('allows Node tooling once package.json exists, but Docker only with a start script', () => {
    expect(skipReasonForPractice('linting', node)).toBeNull();
    expect(skipReasonForPractice('testing_framework', node)).toBeNull();
    expect(skipReasonForPractice('env_template', node)).toBeNull();
    expect(skipReasonForPractice('docker', node)).toMatch(/start script/);
    expect(skipReasonForPractice('docker', server)).toBeNull();
  });

  it('gates the python variants on python manifests, not package.json', () => {
    expect(skipReasonForPractice('linting', py, 'python')).toBeNull();
    expect(skipReasonForPractice('linting', node, 'python')).toBeTruthy();
    expect(skipReasonForPractice('linting', py, 'javascript')).toBeTruthy();
    // the Docker and .env templates are Node server templates, never emitted for python-only repos
    expect(skipReasonForPractice('docker', py, 'python')).toBeTruthy();
    expect(skipReasonForPractice('env_template', py, 'python')).toBeTruthy();
  });

  it('never skips practices that are stack independent', () => {
    expect(skipReasonForPractice('gitignore', none)).toBeNull();
    expect(skipReasonForPractice('dependabot', none)).toBeNull();
  });
});

describe('adaptDependabot', () => {
  const template = fs.readFileSync(path.join(process.cwd(), 'templates', '.github', 'dependabot.yml'), 'utf-8');

  it('drops the npm block when there is no package.json and keeps github-actions', () => {
    const out = adaptDependabot(template, EMPTY_STACK);
    expect(out).not.toContain('package-ecosystem: "npm"');
    expect(out).toContain('package-ecosystem: "github-actions"');
  });

  it('keeps the template as is for a Node repo', () => {
    expect(adaptDependabot(template, detectRepoStack(['package.json']))).toBe(template);
  });
});

describe('loadRepoStack', () => {
  const api = (listing: unknown, pkg?: unknown) => ({
    repos: {
      getContent: async ({ path: p }: { path: string }) => {
        if (p === 'package.json') {
          if (pkg === undefined) throw new Error('404');
          return { data: { content: Buffer.from(JSON.stringify(pkg)).toString('base64') } };
        }
        if (listing instanceof Error) throw listing;
        return { data: listing };
      },
    },
  });

  it('reads the start script from package.json', async () => {
    const stack = await loadRepoStack(api([{ name: 'package.json' }], { scripts: { start: 'next start' } }), 'o', 'r');
    expect(stack.hasStartScript).toBe(true);
  });

  it('returns an empty stack when the listing cannot be read', async () => {
    expect(await loadRepoStack(api(new Error('boom')), 'o', 'r')).toEqual(EMPTY_STACK);
  });

  it('survives an unparseable package.json', async () => {
    const bad = {
      repos: {
        getContent: async ({ path: p }: { path: string }) =>
          p === ''
            ? { data: [{ name: 'package.json' }] }
            : { data: { content: Buffer.from('{nope').toString('base64') } },
      },
    };
    expect(await loadRepoStack(bad, 'o', 'r')).toEqual({ hasPackageJson: true, hasStartScript: false, hasPython: false });
  });
});
