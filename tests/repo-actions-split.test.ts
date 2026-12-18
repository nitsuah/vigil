import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getFileNameForPractice, getLanguageForPractice } from '@/hooks/repo-actions/practice-files';
import { createPRCreationHandlers } from '@/hooks/repo-actions/pr-creation';

describe('repo-actions split', () => {
  describe('getFileNameForPractice', () => {
    it('returns Dockerfile for docker', () => {
      expect(getFileNameForPractice('docker')).toBe('Dockerfile');
    });

    it('returns input for unknown type', () => {
      expect(getFileNameForPractice('unknown')).toBe('unknown');
    });

    it('returns correct mappings for known types', () => {
      expect(getFileNameForPractice('deploy_badge')).toBe('README.md');
      expect(getFileNameForPractice('env_template')).toBe('.env.example');
      expect(getFileNameForPractice('dependabot')).toBe('.github/dependabot.yml');
      expect(getFileNameForPractice('ci_cd')).toBe('.github/workflows/ci.yml');
      expect(getFileNameForPractice('gitignore')).toBe('.gitignore');
      expect(getFileNameForPractice('pre_commit_hooks')).toBe('.pre-commit-config.yaml');
      expect(getFileNameForPractice('testing_framework')).toBe('vitest.config.ts');
      expect(getFileNameForPractice('linting')).toBe('eslint.config.mjs');
    });
  });

  describe('getLanguageForPractice', () => {
    it('returns yaml for ci_cd', () => {
      expect(getLanguageForPractice('ci_cd')).toBe('yaml');
    });

    it('returns text for unknown type', () => {
      expect(getLanguageForPractice('unknown')).toBe('text');
    });

    it('returns correct mappings for known types', () => {
      expect(getLanguageForPractice('deploy_badge')).toBe('markdown');
      expect(getLanguageForPractice('env_template')).toBe('shell');
      expect(getLanguageForPractice('docker')).toBe('dockerfile');
      expect(getLanguageForPractice('dependabot')).toBe('yaml');
      expect(getLanguageForPractice('gitignore')).toBe('text');
      expect(getLanguageForPractice('pre_commit_hooks')).toBe('yaml');
      expect(getLanguageForPractice('testing_framework')).toBe('typescript');
      expect(getLanguageForPractice('linting')).toBe('javascript');
    });
  });

  describe('createPRCreationHandlers', () => {
    let deps: ReturnType<typeof createMockDeps>;
    let handlers: ReturnType<typeof createPRCreationHandlers>;

    const createMockDeps = () => {
      const getPreviewRepoName = vi.fn(() => 'owner/repo');
      const setFixingDoc = vi.fn();
      const setPreviewModalOpen = vi.fn();
      const setToastMessage = vi.fn();
      return { getPreviewRepoName, setFixingDoc, setPreviewModalOpen, setToastMessage };
    };

    beforeEach(() => {
      vi.resetAllMocks();
      deps = createMockDeps();
      handlers = createPRCreationHandlers(deps);
    });

    it('confirmPRCreation with empty array calls setToastMessage and never setFixingDoc', async () => {
      await handlers.confirmPRCreation([]);
      expect(deps.setToastMessage).toHaveBeenCalledWith('No files selected');
      expect(deps.setFixingDoc).not.toHaveBeenCalled();
    });

    it('confirmPRCreation with failed fetch calls setFixingDoc(true) then setFixingDoc(false)', async () => {
      // Mock fetch to return an error for one practice file
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: 'boom' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const file: FilePreview = {
        path: 'Dockerfile',
        content: 'FROM node',
        docType: 'docker',
        type: 'practice',
        practiceType: 'docker',
        language: 'dockerfile',
      };

      await handlers.confirmPRCreation([file]);

      expect(deps.setFixingDoc).toHaveBeenCalledWith(true);
      expect(deps.setFixingDoc).toHaveBeenCalledWith(false);
      expect(deps.setToastMessage).toHaveBeenCalled();
    });
  });
});

// Type for the test file
interface FilePreview {
  path: string;
  content: string;
  originalContent?: string;
  docType: string;
  type: 'doc' | 'practice';
  practiceType?: string;
  language?: string;
}