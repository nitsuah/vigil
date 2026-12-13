/**
 * Detects what a repository really is from its root file listing, so the
 * Fix All generators only emit files that fit it (no Node tooling without a
 * package.json, no server Dockerfile without a start script).
 */

export interface RepoStack {
  hasPackageJson: boolean;
  /** package.json declares a non-empty scripts.start */
  hasStartScript: boolean;
  hasPython: boolean;
}

export const EMPTY_STACK: RepoStack = { hasPackageJson: false, hasStartScript: false, hasPython: false };

const PYTHON_MANIFESTS = ['pyproject.toml', 'requirements.txt', 'setup.py', 'pipfile', 'pytest.ini'];

export type TemplateVariant = 'python' | 'javascript';

/** Language variant for a template: Python manifests without a package.json mean the Python templates. */
export function variantForStack(stack: RepoStack, primaryLanguage?: string | null): TemplateVariant {
  if (primaryLanguage?.toLowerCase() === 'python') return 'python';
  return stack.hasPython && !stack.hasPackageJson ? 'python' : 'javascript';
}

/** Variant of a file the modal sends back: Python-only config files are Python, others follow the stack. */
export function variantForModalFile(filePath: string, stack: RepoStack, primaryLanguage?: string | null): TemplateVariant {
  const name = filePath.split('/').pop()?.toLowerCase();
  if (name === 'pytest.ini' || name === 'pyproject.toml') return 'python';
  if (name === 'eslint.config.mjs' || name === 'vitest.config.ts') return 'javascript';
  return variantForStack(stack, primaryLanguage);
}

export function detectRepoStack(rootFiles: string[], packageJson?: unknown): RepoStack {
  const names = new Set(rootFiles.map(f => f.toLowerCase()));
  // GitHub serves exactly package.json; a differently cased name is not read by loadRepoStack either
  const hasPackageJson = rootFiles.includes('package.json');
  const scripts = (packageJson as { scripts?: Record<string, unknown> } | null | undefined)?.scripts;
  const start = scripts && typeof scripts === 'object' ? scripts.start : undefined;
  return {
    hasPackageJson,
    hasStartScript: hasPackageJson && typeof start === 'string' && start.trim() !== '',
    hasPython: PYTHON_MANIFESTS.some(f => names.has(f)),
  };
}

interface ContentsApi {
  repos: {
    getContent(args: { owner: string; repo: string; path: string }): Promise<{ data: unknown }>;
  };
}

/** Reads and parses the root package.json; null when it is missing or invalid. */
export async function readPackageJson(octokit: ContentsApi, owner: string, repo: string): Promise<unknown> {
  try {
    const { data } = await octokit.repos.getContent({ owner, repo, path: 'package.json' });
    const content = (data as { content?: unknown }).content;
    if (typeof content !== 'string') return null;
    return JSON.parse(Buffer.from(content, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

/**
 * Lists the repo root and detects the stack. If the listing cannot be read the
 * stack is empty: nothing stack-specific is generated rather than guessing.
 */
export async function loadRepoStack(octokit: ContentsApi, owner: string, repo: string): Promise<RepoStack> {
  let rootFiles: string[];
  try {
    const { data } = await octokit.repos.getContent({ owner, repo, path: '' });
    if (!Array.isArray(data)) return EMPTY_STACK;
    rootFiles = data.map((f: { name: string }) => f.name);
  } catch {
    return EMPTY_STACK;
  }
  const pkg = rootFiles.includes('package.json') ? await readPackageJson(octokit, owner, repo) : null;
  return detectRepoStack(rootFiles, pkg);
}

/**
 * Returns why a best practice must not be generated for this stack, or null
 * when it fits. `variant` is the language template that would be emitted.
 */
export function skipReasonForPractice(
  practiceType: string,
  stack: RepoStack,
  variant: TemplateVariant = 'javascript',
): string | null {
  switch (practiceType) {
    case 'docker':
      return stack.hasPackageJson && stack.hasStartScript
        ? null
        : 'The Docker template builds a Node server and this repo has no package.json start script';
    case 'env_template':
      return stack.hasPackageJson ? null : 'The .env template lists settings for a Node app and this repo has no package.json';
    case 'ci_cd':
    case 'pre_commit_hooks':
    case 'testing_framework':
    case 'linting':
      if (variant === 'python') return stack.hasPython ? null : 'No Python project files found in this repo';
      return stack.hasPackageJson ? null : 'This template needs a package.json and this repo has none';
    default:
      return null;
  }
}

/** Dependabot template minus the npm block when there is no package.json. */
export function adaptDependabot(content: string, stack: RepoStack): string {
  if (stack.hasPackageJson) return content;
  return content
    .split(/\n(?=  # Enable version updates)/)
    .filter(chunk => !/package-ecosystem:\s*"npm"/.test(chunk))
    .join('\n');
}

export interface SkippedPractice {
  practiceType: string;
  reason: string;
}
