import { describe, it, expect, vi } from 'vitest';
import {
    mergeProtection,
    rulesetRulesToDetails,
    ProtectionRules,
    RulesetRule,
    branchMatchesRuleset,
    matchesPattern,
    evidences,
    hasDeployBadge,
    hasCIorQABadge,
    isLikelyDeployable,
    readWorkflows,
    checkActionsPrPermission,
} from '@/lib/best-practices';

describe('split module exports', () => {
    it('exports branch-protection module functions', () => {
        expect(mergeProtection).toBeDefined();
        expect(rulesetRulesToDetails).toBeDefined();
        // ProtectionRules and RulesetRule are TypeScript types, not runtime values
    });

    it('exports ruleset-matching module functions', () => {
        expect(branchMatchesRuleset).toBeDefined();
    });

    it('exports badge-detection module functions', () => {
        expect(evidences).toBeDefined();
        expect(hasDeployBadge).toBeDefined();
        expect(hasCIorQABadge).toBeDefined();
        expect(isLikelyDeployable).toBeDefined();
    });

    it('exports workflow-reader module functions', () => {
        expect(readWorkflows).toBeDefined();
    });

    it('exports actions-pr-permission module functions', () => {
        expect(checkActionsPrPermission).toBeDefined();
    });
});

describe('branch-protection module', () => {
    const makeRule = (type: string, parameters?: Record<string, unknown>): RulesetRule => ({ type, parameters });

    it('mergeProtection returns null when both inputs null', () => {
        expect(mergeProtection(null, null)).toBeNull();
    });

    it('mergeProtection returns ruleset when classic null', () => {
        const ruleset: ProtectionRules = {
            required_pull_request_reviews: { required_approving_review_count: 2, dismiss_stale_reviews: true, require_code_owner_reviews: false },
        };
        expect(mergeProtection(null, ruleset)).toEqual(ruleset);
    });

    it('mergeProtection returns classic when ruleset null', () => {
        const classic: ProtectionRules = {
            required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: false, require_code_owner_reviews: true },
        };
        expect(mergeProtection(classic, null)).toEqual(classic);
    });

    it('mergeProtection merges reviews with OR for required flags, max for count', () => {
        const classic: ProtectionRules = {
            required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: false, require_code_owner_reviews: true },
        };
        const ruleset: ProtectionRules = {
            required_pull_request_reviews: { required_approving_review_count: 2, dismiss_stale_reviews: true, require_code_owner_reviews: false },
        };
        expect(mergeProtection(classic, ruleset)).toEqual({
            required_pull_request_reviews: { required_approving_review_count: 2, dismiss_stale_reviews: true, require_code_owner_reviews: true },
        });
    });

    it('mergeProtection merges status checks with OR for strict, union for contexts', () => {
        const classic: ProtectionRules = { required_status_checks: { strict: false, contexts: ['ci/test'] } };
        const ruleset: ProtectionRules = { required_status_checks: { strict: true, contexts: ['ci/lint', 'codeql'] } };
        expect(mergeProtection(classic, ruleset)).toEqual({
            required_status_checks: { strict: true, contexts: ['ci/test', 'ci/lint', 'codeql'] },
        });
    });

    it('mergeProtection merges required_signatures with OR', () => {
        expect(mergeProtection({ required_signatures: { enabled: false } }, { required_signatures: { enabled: true } })).toEqual({ required_signatures: { enabled: true } });
    });

    it('mergeProtection merges required_linear_history with OR', () => {
        expect(mergeProtection({ required_linear_history: { enabled: false } }, { required_linear_history: { enabled: true } })).toEqual({ required_linear_history: { enabled: true } });
    });

    it('mergeProtection merges required_conversation_resolution with OR', () => {
        expect(mergeProtection({ required_conversation_resolution: { enabled: false } }, { required_conversation_resolution: { enabled: true } })).toEqual({ required_conversation_resolution: { enabled: true } });
    });

    it('mergeProtection merges allow_force_pushes with AND', () => {
        expect(mergeProtection({ allow_force_pushes: { enabled: true } }, { allow_force_pushes: { enabled: false } })).toEqual({ allow_force_pushes: { enabled: false } });
    });

    it('mergeProtection merges allow_deletions with AND', () => {
        expect(mergeProtection({ allow_deletions: { enabled: true } }, { allow_deletions: { enabled: false } })).toEqual({ allow_deletions: { enabled: false } });
    });

    it('mergeProtection merges allow_fork_syncing with AND', () => {
        expect(mergeProtection({ allow_fork_syncing: { enabled: true } }, { allow_fork_syncing: { enabled: false } })).toEqual({ allow_fork_syncing: { enabled: false } });
    });

    it('mergeProtection keeps lock_branch from classic only', () => {
        expect(mergeProtection({ lock_branch: { enabled: true } }, { lock_branch: { enabled: false } })).toEqual({ lock_branch: { enabled: true } });
    });

    it('mergeProtection does not mutate inputs', () => {
        const classic: ProtectionRules = { required_status_checks: { strict: false, contexts: ['ci/test'] } };
        const ruleset: ProtectionRules = { required_status_checks: { strict: true, contexts: ['codeql'] } };
        const classicCopy = JSON.parse(JSON.stringify(classic));
        const rulesetCopy = JSON.parse(JSON.stringify(ruleset));
        mergeProtection(classic, ruleset);
        expect(classic).toEqual(classicCopy);
        expect(ruleset).toEqual(rulesetCopy);
    });

    it('rulesetRulesToDetails maps pull_request rule', () => {
        const out = rulesetRulesToDetails([makeRule('pull_request', { required_approving_review_count: 2, dismiss_stale_reviews_on_push: true, require_code_owner_review: true })]);
        expect(out.required_pull_request_reviews).toEqual({ required_approving_review_count: 2, dismiss_stale_reviews: true, require_code_owner_reviews: true });
    });

    it('rulesetRulesToDetails maps required_status_checks with strict and filtered contexts', () => {
        const out = rulesetRulesToDetails([makeRule('required_status_checks', { strict_required_status_checks_policy: true, required_status_checks: [{ context: 'ci/test' }, { context: '' }, { context: 'ci/lint' }] })]);
        expect(out.required_status_checks).toEqual({ strict: true, contexts: ['ci/test', 'ci/lint'] });
    });

    it('rulesetRulesToDetails sets required_signatures when rule exists', () => {
        expect(rulesetRulesToDetails([makeRule('required_signatures')]).required_signatures).toEqual({ enabled: true });
    });

    it('rulesetRulesToDetails sets required_linear_history when rule exists', () => {
        expect(rulesetRulesToDetails([makeRule('required_linear_history')]).required_linear_history).toEqual({ enabled: true });
    });

    it('rulesetRulesToDetails sets allow_force_pushes.enabled=false for non_fast_forward', () => {
        expect(rulesetRulesToDetails([makeRule('non_fast_forward')]).allow_force_pushes).toEqual({ enabled: false });
    });

    it('rulesetRulesToDetails sets allow_deletions.enabled=false for deletion', () => {
        expect(rulesetRulesToDetails([makeRule('deletion')]).allow_deletions).toEqual({ enabled: false });
    });

    it('rulesetRulesToDetails maps fork_sync rule', () => {
        expect(rulesetRulesToDetails([makeRule('fork_sync', { enabled: true })]).allow_fork_syncing).toEqual({ enabled: true });
    });
});

describe('ruleset-matching module', () => {
    it('matchesPattern matches DEFAULT_BRANCH selector', () => {
        expect(matchesPattern('~DEFAULT_BRANCH', 'refs/heads/main', 'main')).toBe(true);
        expect(matchesPattern('~DEFAULT_BRANCH', 'refs/heads/develop', 'main')).toBe(false);
    });

    it('matchesPattern matches ALL selector', () => {
        expect(matchesPattern('~ALL', 'refs/heads/main', 'main')).toBe(true);
        expect(matchesPattern('~ALL', 'refs/heads/feature/xyz', 'main')).toBe(true);
    });

    it('matchesPattern handles * single segment', () => {
        expect(matchesPattern('refs/heads/feature/*', 'refs/heads/feature/xyz', 'main')).toBe(true);
        expect(matchesPattern('refs/heads/feature/*', 'refs/heads/feature/xyz/abc', 'main')).toBe(false);
    });

    it('matchesPattern handles ** any depth', () => {
        expect(matchesPattern('refs/heads/**', 'refs/heads/feature/xyz', 'main')).toBe(true);
        expect(matchesPattern('refs/heads/**', 'refs/heads/feature/xyz/abc/def', 'main')).toBe(true);
    });

    it('matchesPattern escapes dots as literal', () => {
        expect(matchesPattern('refs/heads/release.1.0', 'refs/heads/release.1.0', 'main')).toBe(true);
        expect(matchesPattern('refs/heads/release.1.0', 'refs/heads/releaseX1X0', 'main')).toBe(false);
    });

    it('branchMatchesRuleset includes and excludes correctly', () => {
        expect(branchMatchesRuleset(['~DEFAULT_BRANCH'], [], 'main', 'main')).toBe(true);
        expect(branchMatchesRuleset(['~ALL'], ['refs/heads/main'], 'main', 'main')).toBe(false);
        expect(branchMatchesRuleset(['refs/heads/release/*'], [], 'release/1.0', 'main')).toBe(true);
    });
});

describe('badge-detection module', () => {
    it('evidences extracts markdown badges', () => {
        const readme = '![Deploy](https://api.netlify.com/api/v1/badges/abc/deploy-status)\n![CI](https://github.com/owner/repo/actions/workflows/ci.yml/badge.svg)';
        const result = evidences(readme);
        expect(result.length).toBe(2);
        expect(result[0].url).toContain('netlify');
        expect(result[1].url).toContain('github.com');
    });

    it('evidences extracts linked badges', () => {
        const readme = '[![Deploy](https://img.shields.io/badge/deploy-netlify)](https://netlify.com)';
        const result = evidences(readme);
        // Linked badges are also captured as markdown badges, so we get 2 entries
        expect(result.length).toBe(2);
        expect(result[0].url).toContain('shields.io');
        expect(result[1].url).toContain('shields.io');
    });

    it('evidences extracts HTML badges with alt', () => {
        const readme = '<img src="https://github.com/owner/repo/actions/workflows/ci.yml/badge.svg" alt="CI" />';
        const result = evidences(readme);
        expect(result.length).toBe(1);
        expect(result[0].url).toContain('github.com');
        expect(result[0].alt).toBe('CI');
    });

    it('evidences sorts by confidence descending', () => {
        const readme = '![Low](https://img.shields.io/badge/deploy-vercel)\n![High](https://api.netlify.com/api/v1/badges/abc/deploy-status)';
        const result = evidences(readme);
        expect(result[0].confidence).toBeGreaterThanOrEqual(result[1].confidence);
    });

    it('hasDeployBadge true for high-confidence deploy badge', () => {
        const ev = [{ url: 'https://api.netlify.com/api/v1/badges/abc/deploy-status', alt: '', confidence: 0.9, kind: 'deploy' as const }];
        expect(hasDeployBadge(ev)).toBe(true);
    });

    it('hasDeployBadge false for low confidence', () => {
        const ev = [{ url: 'https://img.shields.io/badge/deploy-vercel', alt: '', confidence: 0.4, kind: 'deploy' as const }];
        expect(hasDeployBadge(ev)).toBe(false);
    });

    it('hasCIorQABadge true for CI badge', () => {
        const ev = [{ url: 'https://github.com/owner/repo/actions/workflows/ci.yml/badge.svg', alt: '', confidence: 0.9, kind: 'ci' as const }];
        expect(hasCIorQABadge(ev)).toBe(true);
    });

    it('isLikelyDeployable true for netlify.toml', () => {
        expect(isLikelyDeployable(['netlify.toml'])).toBe(true);
    });

    it('isLikelyDeployable true for vercel.json', () => {
        expect(isLikelyDeployable(['vercel.json'])).toBe(true);
    });

    it('isLikelyDeployable false for readme only', () => {
        expect(isLikelyDeployable(['README.md'])).toBe(false);
    });
});

describe('workflow-reader module', () => {
    it('readWorkflows fetches and decodes content', async () => {
        const octokit = {
            repos: {
                getContent: vi.fn().mockResolvedValue({
                    data: { content: Buffer.from('name: test').toString('base64') }
                })
            }
        } as unknown as import('@octokit/rest').Octokit;

        const result = await readWorkflows('owner', 'repo', octokit, ['.github/workflows/test.yml']);
        expect(result['.github/workflows/test.yml']).toBe('name: test');
    });

    it('readWorkflows skips unreadable files', async () => {
        const octokit = {
            repos: {
                getContent: vi.fn().mockRejectedValue(new Error('Not found'))
            }
        } as unknown as import('@octokit/rest').Octokit;

        const result = await readWorkflows('owner', 'repo', octokit, ['.github/workflows/test.yml']);
        expect(result['.github/workflows/test.yml']).toBeUndefined();
    });
});

describe('actions-pr-permission module', () => {
    it('checkActionsPrPermission returns healthy when enabled', async () => {
        const octokit = {
            request: vi.fn().mockResolvedValue({ data: { can_approve_pull_request_reviews: true } })
        } as unknown as import('@octokit/rest').Octokit;

        const result = await checkActionsPrPermission('owner', 'repo', octokit);
        expect(result).not.toBeNull();
        expect(result?.status).toBe('healthy');
        expect(result?.details.canApprovePullRequestReviews).toBe(true);
    });

    it('checkActionsPrPermission returns missing when disabled', async () => {
        const octokit = {
            request: vi.fn().mockResolvedValue({ data: { can_approve_pull_request_reviews: false } })
        } as unknown as import('@octokit/rest').Octokit;

        const result = await checkActionsPrPermission('owner', 'repo', octokit);
        expect(result).not.toBeNull();
        expect(result?.status).toBe('missing');
        expect(result?.details.canApprovePullRequestReviews).toBe(false);
    });

    it('checkActionsPrPermission returns null on error', async () => {
        const octokit = {
            request: vi.fn().mockRejectedValue(new Error('Not found'))
        } as unknown as import('@octokit/rest').Octokit;

        const result = await checkActionsPrPermission('owner', 'repo', octokit);
        expect(result).toBeNull();
    });
});

describe('branch protection integration (end-to-end)', () => {
    it('branch protection check still works with split modules', async () => {
        // This mirrors the existing test pattern from best-practices-extended.test.ts
        const octokit = {
            rest: {
                repos: {
                    getBranchProtection: vi.fn().mockResolvedValue({
                        data: {
                            protected: true,
                            required_pull_request_reviews: { required_approving_review_count: 1 },
                            required_status_checks: { strict: true, contexts: [] },
                            allow_force_pushes: { enabled: false },
                            allow_deletions: { enabled: false },
                            required_conversation_resolution: { enabled: false },
                            lock_branch: { enabled: false },
                            allow_fork_syncing: { enabled: false },
                        }
                    }),
                    get: vi.fn().mockResolvedValue({ data: { default_branch: 'main' } }),
                },
            },
            paginate: {
                iterator: vi.fn().mockReturnValue((async function* () { yield { data: [] }; })())
            }
        } as unknown as import('@octokit/rest').Octokit;

        const { checkBestPractices } = await import('@/lib/best-practices');
        const result = await checkBestPractices('owner', 'repo', octokit, []);

        const branchProt = result.practices.find((p: { type: string }) => p.type === 'branch_protection');
        expect(branchProt).toBeDefined();
        // With basic protection + reviews + status checks, score = 5 (dormant)
        // Need more features for healthy (>=7)
        expect(branchProt?.status).toBe('dormant');
        expect(branchProt?.details.protected).toBe(true);
    });
});