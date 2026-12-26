import { describe, expect, it } from 'vitest';
import {
  missingDocTypes,
  missingPracticeTypes,
  missingStandardTypes,
  repoNameFrom,
  skippedSummary,
} from '@/hooks/repo-actions/selectors';

describe('repoNameFrom', () => {
  it('drops the owner', () => {
    expect(repoNameFrom('acme/widget')).toBe('widget');
  });

  it('keeps a bare name', () => {
    expect(repoNameFrom('widget')).toBe('widget');
  });
});

describe('missingDocTypes', () => {
  it('keeps only missing docs that have a template', () => {
    expect(
      missingDocTypes([
        { doc_type: 'readme', exists: true },
        { doc_type: 'roadmap', exists: false },
        { doc_type: 'security', exists: false },
        { doc_type: 'features', exists: false },
      ])
    ).toEqual(['roadmap', 'features']);
  });
});

describe('missingStandardTypes', () => {
  it('keeps only missing, supported standards', () => {
    expect(
      missingStandardTypes([
        { standard_type: 'license', status: 'missing' },
        { standard_type: 'security', status: 'healthy' },
        { standard_type: 'unknown', status: 'missing' },
        { standard_type: 'handoff_prompt', status: 'missing' },
      ])
    ).toEqual(['license', 'handoff_prompt']);
  });
});

describe('missingPracticeTypes', () => {
  it('keeps only missing, fixable practices', () => {
    expect(
      missingPracticeTypes([
        { practice_type: 'docker', status: 'missing' },
        { practice_type: 'linting', status: 'healthy' },
        { practice_type: 'branch_protection', status: 'missing' },
        { practice_type: 'visual_docs', status: 'missing' },
      ])
    ).toEqual(['docker', 'visual_docs']);
  });
});

describe('skippedSummary', () => {
  it('joins each practice with its reason', () => {
    expect(
      skippedSummary([
        { practiceType: 'docker', reason: 'no start script' },
        { practiceType: 'ci_cd', reason: 'no package.json' },
      ])
    ).toBe('docker: no start script; ci_cd: no package.json');
  });

  it('is empty when nothing was skipped', () => {
    expect(skippedSummary()).toBe('');
    expect(skippedSummary([])).toBe('');
  });
});
