import { Octokit } from '@octokit/rest';
import { ACTIONS_PR_PRACTICE, actionsPrHandoff, detectJourneys, detectVisualDocs, JOURNEYS_PRACTICE, needsActionsPrPermission, VISUAL_DOCS_PRACTICE, VISUAL_WORKFLOW } from '@/lib/visual-docs';
import { mergeProtection, rulesetRulesToDetails, ProtectionRules, RulesetRule } from './best-practices/branch-protection';
import { branchMatchesRuleset, matchesPattern } from './best-practices/ruleset-matching';
import { evidences, hasDeployBadge, hasCIorQABadge, isLikelyDeployable } from './best-practices/badge-detection';
import { readWorkflows } from './best-practices/workflow-reader';
import { checkActionsPrPermission } from './best-practices/actions-pr-permission';

/**
 * Represents the health state of a best practice check.
 *
 * - 'missing': The best practice is not present or not implemented.
 * - 'dormant': The best practice exists but is not actively enforced or used.
 * - 'malformed': The best practice exists but is incorrectly configured or broken.
 * - 'healthy': The best practice is present and correctly configured.
 */
export type HealthState = 'missing' | 'dormant' | 'malformed' | 'healthy';

export interface BestPractice {
    type: string;
    status: HealthState;
    details: {
        exists: boolean;
        [key: string]: unknown;
    };
}

export interface BestPracticesResult {
    practices: BestPractice[];
}

export type { ProtectionRules, RulesetRule };
export { mergeProtection, rulesetRulesToDetails };
export { branchMatchesRuleset };
export { matchesPattern };
export { evidences, hasDeployBadge, hasCIorQABadge, isLikelyDeployable };
export { readWorkflows };
export { checkActionsPrPermission };

export async function checkBestPractices(
    owner: string,
    repo: string,
    octokit: Octokit,
    fileList: string[],
    readmeContent?: string
): Promise<BestPracticesResult> {
    const practices: BestPractice[] = [];

    // 1. Branch Protection - comprehensive check
    let branchProtection: BestPractice = {
        type: 'branch_protection',
        status: 'missing',
        details: {
            exists: false,
            unreadable: false,
            protected: false,
            requiresReviews: false,
            requiredApprovingReviews: 0,
            dismissStaleReviews: false,
            requireCodeOwnerReviews: false,
            requiredStatusChecks: false,
            strictStatusChecks: false,
            requiredStatusCheckContexts: [] as string[],
            requireSignedCommits: false,
            requireLinearHistory: false,
            allowForcePushes: false,
            allowDeletions: false,
            requiredConversationResolution: false,
            lockBranch: false,
            allowForkSyncing: false,
            score: 0,
            maxScore: 10
        }
    };

    let unreadable = false;
    const httpStatus = (e: unknown): number | undefined =>
        e instanceof Error && 'status' in e ? (e as { status?: number }).status : undefined;

    try {
        // Try 'main' first, then 'master' as fallback
        let protection;
        let branchName = 'main';
        try {
            const { data } = await octokit.rest.repos.getBranchProtection({
                owner,
                repo,
                branch: 'main',
            });
            protection = data;
        } catch (mainError: unknown) {
            if (httpStatus(mainError) === 404) {
                try {
                    const { data } = await octokit.rest.repos.getBranchProtection({
                        owner,
                        repo,
                        branch: 'master',
                    });
                    protection = data;
                    branchName = 'master';
                } catch (masterError: unknown) {
                    // 404 on master: neither branch is protected, so it stays missing.
                    if (httpStatus(masterError) !== 404) unreadable = true;
                }
            } else {
                // Non-404 on main (403, 500, network): unreadable, and do not try master.
                unreadable = true;
            }
        }

        // Also check for branch protection rulesets (GitHub's newer mechanism)
        // Rulesets can protect branches even without legacy branch protection

        try {
            // Fetch the repository to get default branch for selector resolution
            const { data: repoData } = await octokit.rest.repos.get({ owner, repo });
            const defaultBranch = repoData.default_branch;

            // Fetch all pages of rulesets (pagination)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- GitHub API returns complex union types for rulesets
            const allRulesets: any[] = [];
            for await (const { data: page } of octokit.paginate.iterator(
                octokit.rest.repos.getRepoRulesets,
                { owner, repo, per_page: 100 }
            )) {
                allRulesets.push(...page);
            }

            // Find rulesets targeting branches with active enforcement
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- GitHub API returns complex union types for rulesets
            const candidateRulesets = allRulesets.filter((rs: any) =>
                rs.target === 'branch' && rs.enforcement === 'active'
            );

            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- GitHub API returns complex union types for rulesets
            type RulesetDetail = any;

            for (const rs of candidateRulesets) {
                // Fetch full ruleset details to get conditions (summary may lack them)

                let ruleset: RulesetDetail = rs;
                try {
                    const { data: fullRuleset } = await octokit.rest.repos.getRepoRuleset({
                        owner,
                        repo,
                        ruleset_id: rs.id,
                    });
                    ruleset = fullRuleset;
                } catch {
                    ruleset = rs; // fallback to summary
                }

                // Check if this ruleset applies to our branch using the extracted module
                const includePatterns = ruleset.conditions?.ref_name?.include ?? [];
                const excludePatterns = ruleset.conditions?.ref_name?.exclude ?? [];

                if (branchMatchesRuleset(includePatterns, excludePatterns, branchName, defaultBranch)) {
                    const rulesetProtection = rulesetRulesToDetails(ruleset.rules ?? []);
                    protection = mergeProtection(
                        (protection as ProtectionRules | undefined) ?? null,
                        rulesetProtection
                    );
                }
            }
        } catch {
            // Rulesets API not available or no rulesets
        }

        if (protection) {
            // Type narrowing for protection rules
            type ProtectionRules = {
                required_pull_request_reviews?: { required_approving_review_count?: number; dismiss_stale_reviews?: boolean; require_code_owner_reviews?: boolean };
                required_status_checks?: { strict?: boolean; contexts?: string[] };
                required_signatures?: Record<string, unknown>;
                required_linear_history?: Record<string, unknown>;
                required_conversation_resolution?: Record<string, unknown>;
                allow_force_pushes?: { enabled: boolean };
                allow_deletions?: { enabled: boolean };
                lock_branch?: { enabled: boolean };
                allow_fork_syncing?: { enabled: boolean };
            };

            const rules = protection as ProtectionRules;
            const reviews = rules.required_pull_request_reviews;
            const statusChecks = rules.required_status_checks;

            // Calculate score based on protection features (10 conditions, maxScore=10)
            let score = 0;
            const maxScore = 10;

            // 1. Basic protection exists
            score += 1;

            // 2. Requires PR reviews
            const hasReviews = reviews !== undefined;
            if (hasReviews) score += 1;

            // 3. Requires minimum approving reviews (>= 1)
            const requiredApprovingReviews = reviews?.required_approving_review_count ?? 0;
            if (requiredApprovingReviews >= 1) score += 1;

            // 4. Dismisses stale reviews on new commits
            const dismissStaleReviews = reviews?.dismiss_stale_reviews ?? false;
            if (dismissStaleReviews) score += 1;

            // 5. Requires code owner reviews
            const requireCodeOwnerReviews = reviews?.require_code_owner_reviews ?? false;
            if (requireCodeOwnerReviews) score += 1;

            // 6. Requires status checks
            const hasStatusChecks = statusChecks !== undefined;
            if (hasStatusChecks) score += 1;

            // 7. Strict status checks (branches must be up to date)
            const strictStatusChecks = statusChecks?.strict ?? false;
            if (strictStatusChecks) score += 1;

            // 8. Requires signed commits
            const requireSignedCommits = protection?.required_signatures?.enabled ?? false;
            if (requireSignedCommits) score += 1;

            // 9. Requires linear history
            const requireLinearHistory = protection?.required_linear_history?.enabled ?? false;
            if (requireLinearHistory) score += 1;

            // 10. Required conversation resolution
            const requiredConversationResolution = protection?.required_conversation_resolution?.enabled ?? false;
            if (requiredConversationResolution) score += 1;

            // Determine status based on score (out of 10)
            // >= 7 healthy, >= 4 dormant, >= 1 malformed
            let status: HealthState = 'missing';
            if (score >= 7) status = 'healthy';
            else if (score >= 4) status = 'dormant';
            else if (score >= 1) status = 'malformed';

            branchProtection = {
                type: 'branch_protection',
                status,
                details: {
                    exists: true,
                    protected: true,
                    requiresReviews: hasReviews,
                    requiredApprovingReviews,
                    dismissStaleReviews,
                    requireCodeOwnerReviews,
                    requiredStatusChecks: hasStatusChecks,
                    strictStatusChecks,
                    requiredStatusCheckContexts: statusChecks?.contexts ?? [],
                    requireSignedCommits,
                    requireLinearHistory,
                    allowForcePushes: protection?.allow_force_pushes?.enabled ?? false,
                    allowDeletions: protection?.allow_deletions?.enabled ?? false,
                    requiredConversationResolution,
                    lockBranch: protection?.lock_branch?.enabled ?? false,
                    allowForkSyncing: protection?.allow_fork_syncing?.enabled ?? false,
                    score,
                    maxScore
                }
            };
        } else {
            branchProtection.status = 'missing';
        }
    } catch {
        console.warn(`Failed to check branch protection for ${owner}/${repo}`);
    }
    branchProtection.details.unreadable = unreadable;
    practices.push(branchProtection);

    // 2. .gitignore
    const gitignoreExists = fileList.includes('.gitignore');
    practices.push({
        type: 'gitignore',
        status: gitignoreExists ? 'healthy' : 'missing',
        details: { exists: gitignoreExists }
    });

    // 3. CI/CD Detection
    const cicdFiles = [
        '.github/workflows',
        '.gitlab-ci.yml',
        'netlify.toml',
        '.circleci',
        'azure-pipelines.yml',
        'bitbucket-pipelines.yml'
    ];
    const detectedCICD = fileList.filter(f => cicdFiles.some(ci => f.includes(ci)));
    const hasCICD = detectedCICD.length > 0;

    // Check if CI/CD files seem minimal/template (dormant check)
    let cicdStatus: HealthState = 'missing';
    if (hasCICD) {
        // If we detect workflow files, consider them healthy by default
        // Could be enhanced to check file size/content in the future
        cicdStatus = 'healthy';
    }

    practices.push({
        type: 'ci_cd',
        status: cicdStatus,
        details: {
            exists: hasCICD,
            detected: detectedCICD
        }
    });

    // 4. Pre-commit Hooks Detection
    const preCommitFiles = ['.husky/', '.git/hooks/', '.pre-commit-config.yaml'];
    const detectedHooks = fileList.filter(f => preCommitFiles.some(hook => f.includes(hook)));
    const hasHooks = detectedHooks.length > 0;
    practices.push({
        type: 'pre_commit_hooks',
        status: hasHooks ? 'healthy' : 'missing',
        details: {
            exists: hasHooks,
            detected: detectedHooks
        }
    });

    // 5. Testing Framework Detection
    const testingFiles = [
        'vitest.config',
        'jest.config',
        'playwright.config',
        'cypress.config',
        '.mocharc',
        'pytest.ini',
        'pyproject.toml',  // Can contain pytest config
        'tox.ini',
        // Web3/Solidity testing frameworks
        'hardhat.config',  // Hardhat testing framework
        'truffle-config',  // Truffle testing framework
        'foundry.toml',    // Foundry testing framework
        'dappfile',        // DappTools testing
        'brownie-config'   // Brownie testing framework
    ];
    const detectedTestingConfigs = fileList.filter(f => testingFiles.some(test => f.includes(test)));
    const hasTesting = detectedTestingConfigs.length > 0;

    // Count test files
    const testFilePatterns = [
        '.test.',
        '.spec.',
        '__tests__/',
        'tests/',      // Match tests/ at any level (not just /tests/)
        'test/',       // Match test/ at any level
        'e2e/',
        'test_',       // Python test files: test_*.py
        '_test.',      // Go test files: *_test.go
        '.t.sol'       // Solidity test files (Foundry convention)
    ];
    const testFiles = fileList.filter(f =>
        testFilePatterns.some(pattern => f.toLowerCase().includes(pattern))
    );

    // Testing is 'dormant' if config exists but no test files, 'healthy' if both exist
    let testingStatus: HealthState = 'missing';
    if (hasTesting) {
        testingStatus = testFiles.length > 0 ? 'healthy' : 'dormant';
    }

    practices.push({
        type: 'testing_framework',
        status: testingStatus,
        details: {
            exists: hasTesting,
            detected: detectedTestingConfigs,
            testFileCount: testFiles.length,
            testFiles: testFiles.slice(0, 10) // Limit to first 10 for details
        }
    });

    // 6. Linting
    const lintingFiles = [
        '.eslintrc',
        'eslint.config',
        '.prettierrc',
        'biome.json',
        '.flake8',
        '.pylintrc',
        'pylint.ini',
        'ruff.toml',
        'pyproject.toml',  // Can contain ruff/black/isort config
        // Web3/Solidity linting
        '.solhint.json',   // Solhint config
        '.solhintrc',      // Alternative Solhint config
        'slither.config',  // Slither static analyzer
        'mythril.yml'      // Mythril security analyzer
    ];
    const hasLinting = fileList.some(f => lintingFiles.some(lint => f.includes(lint)));
    practices.push({
        type: 'linting',
        status: hasLinting ? 'healthy' : 'missing',
        details: {
            exists: hasLinting,
            detected: fileList.filter(f => lintingFiles.some(lint => f.includes(lint)))
        }
    });

    // 7. Deploy Badge
    type Evidence = { url: string; alt?: string; confidence: number; kind: 'deploy'|'ci'|'qa'|'unknown' };
    let deployBadgeStatus: HealthState = 'missing';
    let deployBadgeDetails: { exists: boolean; evidence?: Evidence[]; hasCI?: boolean; isDeployable?: boolean } = { exists: false };

    if (readmeContent) {
        // Use the extracted badge detection module
        const badgeEvidences = evidences(readmeContent);
        const hasDeploy = hasDeployBadge(badgeEvidences);
        const hasAnyCIorQA = hasCIorQABadge(badgeEvidences);
        const isDeployable = isLikelyDeployable(fileList);

        deployBadgeStatus = hasDeploy ? 'healthy' :
                hasAnyCIorQA && !isDeployable ? 'healthy' : // CI badge is good enough for non-deployable repos
                hasAnyCIorQA && isDeployable ? 'dormant' : // Has CI but should have deploy badge
                badgeEvidences.some(e => e.kind === 'deploy' && e.confidence >= 0.4) ? 'dormant' :
                'missing';

        deployBadgeDetails = {
            exists: hasDeploy || (hasAnyCIorQA && !isDeployable),
            evidence: badgeEvidences.slice(0, 5),
            hasCI: hasAnyCIorQA,
            isDeployable
        };
    }

    // Always add deploy_badge practice, even if README is not available
    practices.push({
        type: 'deploy_badge',
        status: deployBadgeStatus,
        details: deployBadgeDetails
    });

    // 8. Environment Template
    const hasEnvExample = fileList.some(f => f.includes('.env.example') || f.includes('.env.template'));
    practices.push({
        type: 'env_template',
        status: hasEnvExample ? 'healthy' : 'missing',
        details: { exists: hasEnvExample }
    });

    // 9. Dependabot
    const hasDependabot = fileList.some(f => f.includes('.github/dependabot.yml'));
    practices.push({
        type: 'dependabot',
        status: hasDependabot ? 'healthy' : 'missing',
        details: { exists: hasDependabot }
    });

    // 10. Docker
    const dockerFiles = ['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', '.dockerignore'];
    const detectedDockerFiles = fileList.filter(f => {
        const lowerF = f.toLowerCase();
        return dockerFiles.some(docker => {
            const lowerDocker = docker.toLowerCase();
            // Match exact files or variants like Dockerfile.test, docker-compose.test.yml
            return lowerF.endsWith(lowerDocker) ||
                   lowerF.includes(`/${lowerDocker}`) ||
                   lowerF.match(new RegExp(`dockerfile(?:\\.\\w+)?$`)) ||
                   lowerF.match(new RegExp(`docker-compose(?:\\.\\w+)?\\.ya?ml$`));
        });
    });
    const hasDocker = detectedDockerFiles.length > 0;
    practices.push({
        type: 'docker',
        status: hasDocker ? 'healthy' : 'missing',
        details: {
            exists: hasDocker,
            detected: detectedDockerFiles
        }
    });

    // 11. Visual docs (CI-generated diagrams + screenshots embedded in README)
    // Visual-named workflows are read so a capture their file names miss still counts.
    const workflowYaml = await readWorkflows(owner, repo, octokit, fileList.filter(f => VISUAL_WORKFLOW.test(f)));
    const visualDocs = detectVisualDocs(fileList, readmeContent, repo, workflowYaml);
    practices.push({ type: VISUAL_DOCS_PRACTICE, ...visualDocs });

    // 12. Nightly journeys — informational until rolled out
    practices.push({ type: JOURNEYS_PRACTICE, ...detectJourneys(fileList, repo) });

    // 13. "Allow GitHub Actions to create and approve pull requests": only checked
    // (and scored) when a visual-docs workflow that opens PRs needs it. Skipped when
    // the token can't read the setting, so a missing scope never costs a point.
    if (needsActionsPrPermission(fileList)) {
        const p = await checkActionsPrPermission(owner, repo, octokit);
        if (p) practices.push(p);
    }

    return { practices };
}