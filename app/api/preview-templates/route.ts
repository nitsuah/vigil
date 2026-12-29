import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import path from 'path';
import { Octokit } from '@octokit/rest';
import { detectTemplateLanguage } from '@/lib/detectLanguage';
import { readTemplate } from '@/lib/template-store';
import {
  EMPTY_STACK,
  adaptDependabot,
  detectRepoStack,
  readPackageJson,
  skipReasonForPractice,
  type RepoStack,
  type SkippedPractice,
} from '@/lib/repo-stack';
import { addDeployBadge, deployWorkflow, docSkipReason, renderChangelog, repoHasTags } from '@/lib/generator-rules';

// Practice types that represent best practices rather than documentation
const PRACTICE_TYPES = [
  'docker',
  'env_template',
  'dependabot',
  'netlify_badge',
  'deploy_badge',
  'ci_cd',
  'gitignore',
  'pre_commit_hooks',
  'testing_framework',
  'linting',
] as const;

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { docTypes, repoName, includeLicense } = await request.json();
    console.log('[preview-templates] Request received:', docTypes?.length, 'types for', repoName);
    if (!docTypes || !Array.isArray(docTypes)) {
      return NextResponse.json({ error: 'docTypes array required' }, { status: 400 });
    }

    const previews: Array<{ path: string; content: string; originalContent?: string; docType: string; type: 'doc' | 'practice'; practiceType?: string }> = [];

    // Fetch repo context once for all templates
    interface RepoContext {
      language: string;
      owner: string;
      repo: string;
      hasWorkflows: boolean;
      workflowFiles: string[];
      packageManager?: 'npm' | 'yarn' | 'pnpm' | 'pip' | 'poetry' | 'cargo' | 'go';
      hasDocker: boolean;
      hasTests: boolean;
      templateLanguage?: 'python' | 'javascript';
      /** null when there is no repo to inspect: previews stay generic */
      stack: RepoStack | null;
    }
    
    const repoContext: RepoContext = {
      language: 'javascript',
      owner: '',
      repo: '',
      hasWorkflows: false,
      workflowFiles: [],
      hasDocker: false,
      hasTests: false,
      stack: null,
    };
    const skipped: SkippedPractice[] = [];

    if (repoName && session?.accessToken) {
      console.log('[preview-templates] Fetching repo context for:', repoName);
      // Unreadable repo contents mean an empty stack, so nothing stack-specific is generated
      repoContext.stack = EMPTY_STACK;
      try {
        const octokit = new Octokit({ auth: session.accessToken });
        const [owner, repo] = repoName.split('/');
        console.log('[preview-templates] Split into owner/repo:', { owner, repo });
        
        // Validate owner and repo to prevent injection attacks
        const validGitHubName = /^[a-zA-Z0-9._-]+$/;
        if (!owner || !repo || !validGitHubName.test(owner) || !validGitHubName.test(repo)) {
          console.warn('[preview-templates] Invalid owner or repo name:', { owner, repo });
          throw new Error('Invalid repository name');
        }
        
        repoContext.owner = owner;
        repoContext.repo = repo;
        
        // Get repo metadata
        const { data: repoData } = await octokit.repos.get({ owner, repo });
        repoContext.language = repoData.language?.toLowerCase() || 'javascript';
        
        // Check for workflows
        try {
          const { data: workflowsData } = await octokit.repos.getContent({
            owner,
            repo,
            path: '.github/workflows',
          });
          if (Array.isArray(workflowsData)) {
            repoContext.hasWorkflows = true;
            repoContext.workflowFiles = workflowsData.map(f => f.name);
          }
        } catch {
          // No workflows folder
        }
        
        // Detect package manager from root files
        try {
          const { data: rootFiles } = await octokit.repos.getContent({ owner, repo, path: '' });
          if (Array.isArray(rootFiles)) {
            const fileNames = rootFiles.map(f => f.name);
            if (fileNames.includes('package-lock.json')) repoContext.packageManager = 'npm';
            else if (fileNames.includes('yarn.lock')) repoContext.packageManager = 'yarn';
            else if (fileNames.includes('pnpm-lock.yaml')) repoContext.packageManager = 'pnpm';
            else if (fileNames.includes('requirements.txt') || fileNames.includes('setup.py')) repoContext.packageManager = 'pip';
            else if (fileNames.includes('pyproject.toml')) repoContext.packageManager = 'poetry';
            else if (fileNames.includes('Cargo.toml')) repoContext.packageManager = 'cargo';
            else if (fileNames.includes('go.mod')) repoContext.packageManager = 'go';
            
            repoContext.stack = detectRepoStack(
              fileNames,
              fileNames.includes('package.json') ? await readPackageJson(octokit, owner, repo) : null,
            );
            repoContext.hasDocker = fileNames.includes('Dockerfile') || fileNames.includes('docker-compose.yml');
            repoContext.hasTests = fileNames.includes('pytest.ini') || fileNames.includes('vitest.config.ts') || 
                                   fileNames.includes('jest.config.js') || fileNames.includes('test');
          }
        } catch {
          // Could not fetch root files
        }
      } catch (error) {
        console.warn('Could not fetch repo context for', repoName, ':', error);
      }
    }

    const repoLanguage = repoContext.language;

    // Template source paths (where templates are stored in our templates/ directory)
    const TEMPLATE_SOURCE_PATHS: Record<string, string> = {
      readme: path.join('community-standards', 'README.md'),
      roadmap: path.join('community-standards', 'ROADMAP.md'),
      tasks: path.join('community-standards', 'TASKS.md'),
      metrics: path.join('community-standards', 'METRICS.md'),
      features: path.join('community-standards', 'FEATURES.md'),
      code_of_conduct: path.join('community-standards', 'CODE_OF_CONDUCT.md'),
      contributing: path.join('community-standards', 'CONTRIBUTING.md'),
      security: path.join('community-standards', 'SECURITY.md'),
      changelog: path.join('community-standards', 'CHANGELOG.md'),
      license: path.join('community-standards', 'LICENSE'),
      // Community standards under .github
      codeowners: path.join('.github', 'CODEOWNERS'),
      copilot: path.join('.github', 'copilot-instructions.md'),
      copilot_instructions: path.join('.github', 'copilot-instructions.md'),
      funding: path.join('.github', 'FUNDING.yml'),
      // Issue/PR templates
      issue_template: path.join('.github', 'ISSUE_TEMPLATE', 'bug_report.md'),
      // Alias for folder-based issue templates config
      issue_templates: path.join('.github', 'ISSUE_TEMPLATE', 'config.yml'),
      pr_template: path.join('.github', 'pull_request_template.md'),
      pull_request_template: path.join('.github', 'pull_request_template.md'),
      // Agent prompt companion files
      flow_tasks_prompt: path.join('.github', 'prompts', 'FLOW-TASKS.md'),
      handoff_prompt: path.join('.github', 'prompts', 'HANDOFF.md'),
      // Best practices with files we can preview
      docker: 'Dockerfile',
      env_template: '.env.example',
      dependabot: '.github/dependabot.yml',
      ci_cd: '.github/workflows/ci.yml',
      // gitignore, pre_commit_hooks, testing_framework, and linting are handled specially below based on language
    };
    
    // Target paths (where files should go in the user's repo) - support both root and docs/
    const TARGET_PATHS: Record<string, string> = {
      // Core docs go in root (default)
      readme: 'README.md',
      roadmap: 'ROADMAP.md',
      tasks: 'TASKS.md',
      metrics: 'METRICS.md',
      features: 'FEATURES.md',
      // Community standards go in root (default)
      code_of_conduct: 'CODE_OF_CONDUCT.md',
      contributing: 'CONTRIBUTING.md',
      security: 'SECURITY.md',
      changelog: 'CHANGELOG.md',
      license: 'LICENSE',
      // GitHub files stay in .github
      codeowners: path.join('.github', 'CODEOWNERS'),
      copilot: path.join('.github', 'copilot-instructions.md'),
      copilot_instructions: path.join('.github', 'copilot-instructions.md'),
      funding: path.join('.github', 'FUNDING.yml'),
      issue_template: path.join('.github', 'ISSUE_TEMPLATE', 'bug_report.md'),
      issue_templates: path.join('.github', 'ISSUE_TEMPLATE', 'config.yml'),
      pr_template: path.join('.github', 'pull_request_template.md'),
      pull_request_template: path.join('.github', 'pull_request_template.md'),
      // Agent prompt companion files
      flow_tasks_prompt: path.join('.github', 'prompts', 'FLOW-TASKS.md'),
      handoff_prompt: path.join('.github', 'prompts', 'HANDOFF.md'),
      // Best practices
      docker: 'Dockerfile',
      env_template: '.env.example',
      dependabot: '.github/dependabot.yml',
      ci_cd: '.github/workflows/ci.yml',
    };

    // Alternative target paths for docs/ subdirectory
    const DOCS_TARGET_PATHS: Record<string, string> = {
      readme: 'docs/README.md',
      roadmap: 'docs/ROADMAP.md',
      tasks: 'docs/TASKS.md',
      metrics: 'docs/METRICS.md',
      features: 'docs/FEATURES.md',
      code_of_conduct: 'docs/CODE_OF_CONDUCT.md',
      contributing: 'docs/CONTRIBUTING.md',
      security: 'docs/SECURITY.md',
      changelog: 'docs/CHANGELOG.md',
      license: 'docs/LICENSE',
    };

    // Types that support both root and docs/ folder
    const DOCS_ALTERNATIVE_TYPES = new Set<string>([
      'readme',
      'roadmap',
      'tasks',
      'metrics',
      'features',
      'code_of_conduct',
      'contributing',
      'security',
      'changelog',
      'license',
    ]);

    for (const docType of docTypes) {
      const normalized = String(docType).toLowerCase();
      
      // Validate docType to prevent path traversal
      if (normalized.includes('..') || normalized.includes('/') || normalized.includes('\\')) {
        console.warn('[preview-templates] Invalid docType with path traversal attempt:', normalized);
        continue;
      }
      
      let templateSourcePath = TEMPLATE_SOURCE_PATHS[normalized]; // Path to template file in templates/ directory
      let filename = TARGET_PATHS[normalized]; // Path where file goes in user's repo
      
      // Normalize language for template selection
      // Map GitHub language to template category
      const getTemplateLanguage = (lang: string): 'python' | 'javascript' | 'other' => {
        const lower = lang.toLowerCase();
        
        // Python and Python-like
        if (['python', 'jupyter notebook'].includes(lower)) return 'python';
        
        // JavaScript/TypeScript and web
        if (['javascript', 'typescript', 'html', 'css'].includes(lower)) return 'javascript';
        
        // Everything else uses JavaScript templates as default
        return 'javascript';
      };
      
      const templateLang = getTemplateLanguage(repoLanguage);
      // Override with file-based detection when available
      const detectedLang = repoContext.owner && repoContext.repo ? await (async () => {
        const session = await auth();
        // Safely extract token by narrowing via optional chaining and typeof
        const maybeToken = (session && (session as unknown as { accessToken?: unknown }).accessToken);
        const token = typeof maybeToken === 'string' ? maybeToken : undefined;
        if (!token) return 'other';
        try {
          const octokit = new Octokit({ auth: token });
          return await detectTemplateLanguage(octokit, repoContext.owner, repoContext.repo);
        } catch {
          return 'other';
        }
      })() : 'other';
      const isMixed = detectedLang === 'mixed';
      // Prefer detected language when allowed; otherwise fall back to templateLang
      if (detectedLang === 'python' || detectedLang === 'javascript') {
        repoContext.templateLanguage = detectedLang;
      } else {
        // Fallback: only set when templateLang is allowed; otherwise leave undefined
        if (templateLang === 'python' || templateLang === 'javascript') {
          repoContext.templateLanguage = templateLang;
        } else {
          repoContext.templateLanguage = undefined;
        }
      }
      const isPython = repoContext.templateLanguage === 'python';

      const docReason = docSkipReason(normalized, { includeLicense: includeLicense === true });
      if (docReason) {
        skipped.push({ practiceType: normalized, reason: docReason });
        continue;
      }

      // Skip templates that do not fit what the repo really contains
      const gateReason = repoContext.stack
        ? skipReasonForPractice(normalized, repoContext.stack, isPython ? 'python' : 'javascript')
        : null;
      if (gateReason && !(normalized === 'linting' && isMixed)) {
        skipped.push({ practiceType: normalized, reason: gateReason });
        continue;
      }

      // Special case: docker
      if (normalized === 'docker') {
        // Always show Dockerfile
        templateSourcePath = path.join('docker', 'Dockerfile');
        filename = 'Dockerfile';
        
        // Also include docker-compose.yml preview if template exists
        try {
          const composeContent = await readTemplate('docker/docker-compose.yml');
          previews.push({
            path: 'docker-compose.yml',
            content: composeContent,
            docType: normalized,
            type: 'practice',
            practiceType: normalized,
          });
        } catch {
          // If compose template missing, silently skip
        }
      }

      // Special case: gitignore - choose based on repo language
      if (normalized === 'gitignore') {
        if (isPython) {
          templateSourcePath = path.join('gitignore', '.gitignore-python');
        } else {
          templateSourcePath = path.join('gitignore', '.gitignore');
        }
        filename = '.gitignore';
      }
      
      // Special case: pre_commit_hooks - choose based on repo language
      if (normalized === 'pre_commit_hooks') {
        if (isPython) {
          templateSourcePath = path.join('pre-commit', '.pre-commit-config-python.yaml');
        } else {
          templateSourcePath = path.join('pre-commit', '.pre-commit-config.yaml');
        }
        filename = '.pre-commit-config.yaml';
      }
      
      // Special case: testing_framework - choose based on repo language
      if (normalized === 'testing_framework') {
        if (isPython) {
          templateSourcePath = path.join('testing', 'pytest.ini');
          filename = 'pytest.ini';
        } else {
          templateSourcePath = path.join('testing', 'vitest.config.ts');
          filename = 'vitest.config.ts';
        }
      }
      
      // Special case: linting - choose based on repo language
      if (normalized === 'linting') {
        if (isMixed) {
          // Push both options for mixed repos
          if (!repoContext.stack || !skipReasonForPractice('linting', repoContext.stack, 'python')) try {
            const pyContent = await readTemplate('linting/pyproject.toml');
            previews.push({ path: 'pyproject.toml', content: pyContent, docType: normalized, type: 'practice', practiceType: normalized });
          } catch (error) {
            console.warn('Template not found for linting (pyproject.toml):', error);
          }
          if (!repoContext.stack || !skipReasonForPractice('linting', repoContext.stack, 'javascript')) try {
            const jsContent = await readTemplate('linting/eslint.config.mjs');
            previews.push({ path: 'eslint.config.mjs', content: jsContent, docType: normalized, type: 'practice', practiceType: normalized });
          } catch (error) {
            console.warn('Template not found for linting (eslint.config.mjs):', error);
          }
          // Skip single-file return; both options added
          continue;
        }
        if (isPython) {
          templateSourcePath = path.join('linting', 'pyproject.toml');
          filename = 'pyproject.toml';
        } else {
          templateSourcePath = path.join('linting', 'eslint.config.mjs');
          filename = 'eslint.config.mjs';
        }
      }
      
      // Special case: deploy_badge needs to fetch existing README and insert badge
      if (!filename && (normalized === 'netlify_badge' || normalized === 'deploy_badge')) {
        const workflow = deployWorkflow(repoContext.workflowFiles);
        if (!workflow || !session?.accessToken) {
          skipped.push({ practiceType: normalized, reason: 'no deploy workflow in .github/workflows to point a badge at' });
          continue;
        }
        let readme: string | null = null;
        try {
          const octokit = new Octokit({ auth: session.accessToken });
          const { data } = await octokit.repos.getContent({
            owner: repoContext.owner,
            repo: repoContext.repo,
            path: 'README.md',
          });
          if ('content' in data) readme = Buffer.from(data.content, 'base64').toString('utf-8');
        } catch (error) {
          console.error('[deploy_badge] Failed to fetch README:', error);
        }
        const content = readme === null ? null : addDeployBadge(readme, repoContext.owner, repoContext.repo, workflow);
        if (readme === null || content === null) {
          skipped.push({
            practiceType: normalized,
            reason: readme === null ? 'README.md could not be read' : 'README.md already has this badge',
          });
          continue;
        }

        previews.push({
          path: 'README.md',
          content,
          originalContent: readme,
          docType: 'README badge',
          type: 'practice',
          practiceType: normalized,
        });
        continue;
      }
      if (!filename) {
        // Skip unknown types silently
        continue;
      }
      
      // Use templateSourcePath if set (for language-specific templates), otherwise use filename
      const finalPath = templateSourcePath || filename;
      
      // Validate path to prevent directory traversal
      if (!finalPath || finalPath.includes('..')) {
        console.warn('[preview-templates] Invalid template path:', finalPath);
        continue;
      }
      
      try {
        let content = await readTemplate(finalPath);
        if (normalized === 'dependabot' && repoContext.stack) content = adaptDependabot(content, repoContext.stack);
        if (normalized === 'changelog' && repoContext.owner) {
          const { owner, repo } = repoContext;
          const octokit = new Octokit({ auth: session.accessToken });
          content = renderChangelog(content, { owner, repo, hasTags: await repoHasTags(octokit, owner, repo) });
        }
        const isPractice = PRACTICE_TYPES.includes(normalized as typeof PRACTICE_TYPES[number]);
        previews.push({
          path: filename.replace(/\\/g, '/'),
          content,
          docType: normalized,
          type: isPractice ? 'practice' : 'doc',
          practiceType: isPractice ? normalized : undefined,
        });

        // Also generate preview for docs/ alternative path if applicable
        if (DOCS_ALTERNATIVE_TYPES.has(normalized)) {
          const docsPath = DOCS_TARGET_PATHS[normalized];
          if (docsPath) {
            previews.push({
              path: docsPath,
              content,
              docType: normalized,
              type: isPractice ? 'practice' : 'doc',
              practiceType: isPractice ? normalized : undefined,
            });
          }
        }
      } catch (error) {
        console.warn('Template not found for', docType, ':', error);
      }
    }

    const elapsed = Date.now() - startTime;
    console.log('[preview-templates] Completed in', elapsed, 'ms, returning', previews.length, 'files');
    return NextResponse.json({ previews, skipped });
  } catch (error) {
    console.error('Error fetching template previews:', error);
    return NextResponse.json({ error: 'Failed to fetch previews' }, { status: 500 });
  }
}
