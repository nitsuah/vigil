export function getFileNameForPractice(practiceType: string): string {
  switch (practiceType) {
    case 'deploy_badge': return 'README.md';
    case 'env_template': return '.env.example';
    case 'docker': return 'Dockerfile';
    case 'dependabot': return '.github/dependabot.yml';
    case 'ci_cd': return '.github/workflows/ci.yml';
    case 'gitignore': return '.gitignore';
    case 'pre_commit_hooks': return '.pre-commit-config.yaml';
    case 'testing_framework': return 'vitest.config.ts';
    case 'linting': return 'eslint.config.mjs';
    default: return practiceType;
  }
}

export function getLanguageForPractice(practiceType: string): string {
  switch (practiceType) {
    case 'deploy_badge': return 'markdown';
    case 'env_template': return 'shell';
    case 'docker': return 'dockerfile';
    case 'dependabot': return 'yaml';
    case 'ci_cd': return 'yaml';
    case 'gitignore': return 'text';
    case 'pre_commit_hooks': return 'yaml';
    case 'testing_framework': return 'typescript';
    case 'linting': return 'javascript';
    default: return 'text';
  }
}