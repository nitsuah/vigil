// Pure selection helpers for useRepoActions.

import type { BestPractice, CommunityStandard, DocStatus } from '@/types/repo';

const FIXABLE_DOC_TYPES = ['roadmap', 'tasks', 'metrics', 'features', 'readme'];

/** Community standards that have template mappings. */
const SUPPORTED_STANDARD_TYPES = [
  'code_of_conduct',
  'contributing',
  'security',
  'changelog',
  'license',
  'codeowners',
  'copilot_instructions',
  'funding',
  'pr_template',
  'issue_template',
  'flow_tasks_prompt',
  'handoff_prompt',
];

const FIXABLE_PRACTICES = [
  'dependabot',
  'env_template',
  'docker',
  'deploy_badge',
  'ci_cd',
  'gitignore',
  'pre_commit_hooks',
  'testing_framework',
  'linting',
  'visual_docs',
];

/** "owner/repo" or "repo" to the bare repo name. */
export function repoNameFrom(fullRepoName: string): string {
  return fullRepoName.includes('/') ? fullRepoName.split('/')[1] : fullRepoName;
}

export function missingDocTypes(statuses: DocStatus[]): string[] {
  return statuses
    .filter((d) => !d.exists && FIXABLE_DOC_TYPES.includes(d.doc_type))
    .map((d) => d.doc_type);
}

export function missingStandardTypes(standards: Pick<CommunityStandard, 'standard_type' | 'status'>[]): string[] {
  return standards
    .filter((s) => s.status === 'missing')
    .map((s) => s.standard_type)
    .filter((t) => SUPPORTED_STANDARD_TYPES.includes(t));
}

export function missingPracticeTypes(practices: Pick<BestPractice, 'practice_type' | 'status'>[]): string[] {
  return practices
    .filter((p) => p.status === 'missing' && FIXABLE_PRACTICES.includes(p.practice_type))
    .map((p) => p.practice_type);
}

/** One line saying why each practice was left out; empty when none were. */
export function skippedSummary(skipped?: Array<{ practiceType: string; reason: string }>): string {
  return (skipped ?? []).map((s) => `${s.practiceType}: ${s.reason}`).join('; ');
}
