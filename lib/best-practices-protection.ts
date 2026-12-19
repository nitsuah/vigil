/**
 * Branch protection merging utilities.
 * Extracted from best-practices.ts to reduce its size.
 */

export interface ProtectionRules {
  required_pull_request_reviews?: { required_approving_review_count?: number; dismiss_stale_reviews?: boolean; require_code_owner_reviews?: boolean };
  required_status_checks?: { strict?: boolean; contexts?: string[] };
  required_signatures?: { enabled?: boolean };
  required_linear_history?: { enabled?: boolean };
  required_conversation_resolution?: { enabled?: boolean };
  allow_force_pushes?: { enabled: boolean };
  allow_deletions?: { enabled: boolean };
  lock_branch?: { enabled: boolean };
  allow_fork_syncing?: { enabled: boolean };
}

export type RulesetRule = { type: string; parameters?: Record<string, unknown> };

type EnabledRule = { enabled?: boolean } | undefined;

/**
 * Merges required flags (OR logic - enabled if either source has it).
 */
function mergeRequiredFlag(
  classic: EnabledRule,
  ruleset: EnabledRule,
): { enabled: boolean } | undefined {
  if (!classic && !ruleset) return undefined;
  return { enabled: Boolean(classic?.enabled || ruleset?.enabled) };
}

/**
 * Merges allow flags (AND logic - enabled only if both sources allow it).
 */
function mergeAllowFlag(
  classic: { enabled: boolean } | undefined,
  ruleset: { enabled: boolean } | undefined,
): { enabled: boolean } | undefined {
  if (!classic && !ruleset) return undefined;
  if (classic && ruleset) {
    return { enabled: classic.enabled && ruleset.enabled };
  }
  return { enabled: (classic ?? ruleset)!.enabled };
}

/**
 * Merges classic branch protection with ruleset-derived protection.
 * Required controls combined conservatively (OR); allowances are restrictive (AND both sources specify them).
 * This function is pure.
 */
export function mergeProtection(
  classic?: ProtectionRules | null,
  ruleset?: ProtectionRules | null,
): ProtectionRules | null {
  if (classic == null && ruleset == null) return null;

  const merged: ProtectionRules = {};
  const classicReviews = classic?.required_pull_request_reviews;
  const rulesetReviews = ruleset?.required_pull_request_reviews;
  if (classicReviews || rulesetReviews) {
    merged.required_pull_request_reviews = {
      required_approving_review_count: Math.max(
        classicReviews?.required_approving_review_count ?? 0,
        rulesetReviews?.required_approving_review_count ?? 0,
      ),
      dismiss_stale_reviews: Boolean(
        classicReviews?.dismiss_stale_reviews ||
          rulesetReviews?.dismiss_stale_reviews,
      ),
      require_code_owner_reviews: Boolean(
        classicReviews?.require_code_owner_reviews ||
          rulesetReviews?.require_code_owner_reviews,
      ),
    };
  }

  const classicChecks = classic?.required_status_checks;
  const rulesetChecks = ruleset?.required_status_checks;
  if (classicChecks || rulesetChecks) {
    const classicContexts = classicChecks?.contexts ?? [];
    const rulesetContexts = rulesetChecks?.contexts ?? [];
    const mergedContexts = [...new Set([...classicContexts, ...rulesetContexts])];
    merged.required_status_checks = {
      strict: Boolean(classicChecks?.strict || rulesetChecks?.strict),
      contexts: mergedContexts,
    };
  }

  const signatures = mergeRequiredFlag(
    classic?.required_signatures,
    ruleset?.required_signatures,
  );
  if (signatures) merged.required_signatures = signatures;

  const linearHistory = mergeRequiredFlag(
    classic?.required_linear_history,
    ruleset?.required_linear_history,
  );
  if (linearHistory) merged.required_linear_history = linearHistory;

  const conversationResolution = mergeRequiredFlag(
    classic?.required_conversation_resolution,
    ruleset?.required_conversation_resolution,
  );
  if (conversationResolution) merged.required_conversation_resolution = conversationResolution;

  const forcePushes = mergeAllowFlag(
    classic?.allow_force_pushes,
    ruleset?.allow_force_pushes,
  );
  if (forcePushes) merged.allow_force_pushes = forcePushes;

  const deletions = mergeAllowFlag(
    classic?.allow_deletions,
    ruleset?.allow_deletions,
  );
  if (deletions) merged.allow_deletions = deletions;

  const forkSyncing = mergeAllowFlag(
    classic?.allow_fork_syncing,
    ruleset?.allow_fork_syncing,
  );
  if (forkSyncing) merged.allow_fork_syncing = forkSyncing;

  if (classic?.lock_branch) {
    merged.lock_branch = { ...classic.lock_branch };
  }

  return merged;
}

/**
 * Converts ruleset rules array into ProtectionRules structure.
 */
export function rulesetRulesToDetails(rules: RulesetRule[]): ProtectionRules {
  const result: ProtectionRules = {};
  const rulesCopy = [...rules];

  const reviewsRule = rulesCopy.find((r) => r.type === 'pull_request');
  if (reviewsRule?.parameters) {
    result.required_pull_request_reviews = {
      required_approving_review_count:
        (reviewsRule.parameters.required_approving_review_count as number) ?? 0,
      dismiss_stale_reviews:
        reviewsRule.parameters.dismiss_stale_reviews_on_push as boolean,
      require_code_owner_reviews:
        reviewsRule.parameters.require_code_owner_review as boolean,
    };
  }

  const statusChecksRule = rulesCopy.find(
    (r) => r.type === 'required_status_checks',
  );
  if (statusChecksRule?.parameters) {
    const contexts = (
      (statusChecksRule.parameters.required_status_checks as Array<{ context: string }>) ??
      []
    )
      .map((c) => c.context)
      .filter((c): c is string => Boolean(c));
    result.required_status_checks = {
      strict: statusChecksRule.parameters.strict_required_status_checks_policy as boolean,
      contexts,
    };
  }

  const signaturesRule = rulesCopy.find((r) => r.type === 'required_signatures');
  if (signaturesRule) {
    result.required_signatures = { enabled: true };
  }

  const linearHistoryRule = rulesCopy.find(
    (r) => r.type === 'required_linear_history',
  );
  if (linearHistoryRule) {
    result.required_linear_history = { enabled: true };
  }

  const nonFastForwardRule = rulesCopy.find((r) => r.type === 'non_fast_forward');
  if (nonFastForwardRule) {
    result.allow_force_pushes = { enabled: false };
  }

  const deletionRule = rulesCopy.find((r) => r.type === 'deletion');
  if (deletionRule) {
    result.allow_deletions = { enabled: false };
  }

  const conversationResolutionRule = rulesCopy.find(
    (r) => r.type === 'required_conversation_resolution',
  );
  if (conversationResolutionRule?.parameters) {
    result.required_conversation_resolution = {
      enabled: conversationResolutionRule.parameters.required_review_thread_resolution as boolean,
    };
  }

  const forkSyncRule = rulesCopy.find((r) => r.type === 'fork_sync');
  if (forkSyncRule?.parameters) {
    result.allow_fork_syncing = forkSyncRule.parameters as { enabled: boolean };
  }

  return result;
}
