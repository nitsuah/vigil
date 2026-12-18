/**
 * GitHub fnmatch semantics for ruleset branch matching.
 * - Dots are literal
 * - * matches single segment (no slash)
 * - ** matches any depth
 * - ~DEFAULT_BRANCH resolves to refs/heads/<defaultBranch>
 * - ~ALL resolves to refs/heads/**
 */
export function matchesPattern(pattern: string, ref: string, defaultBranch: string): boolean {
    // Resolve GitHub selectors
    let resolvedPattern = pattern;
    if (pattern === '~DEFAULT_BRANCH') {
        resolvedPattern = `refs/heads/${defaultBranch}`;
    } else if (pattern === '~ALL') {
        resolvedPattern = 'refs/heads/**';
    }

    // Convert fnmatch to regex: * -> [^/]+, ** -> .*
    // Escape regex metacharacters (including backslash) before restoring wildcards.
    const escaped = resolvedPattern
        .replace(/\*\*/g, '___DOUBLE_STAR___')
        .replace(/\*/g, '___SINGLE_STAR___')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/___DOUBLE_STAR___/g, '.*')
        .replace(/___SINGLE_STAR___/g, '[^/]+');

    const regex = new RegExp('^' + escaped + '$');
    return regex.test(ref);
}

/**
 * Check if a branch is protected by a ruleset based on include/exclude patterns.
 */
export function branchMatchesRuleset(
    includePatterns: string[],
    excludePatterns: string[],
    branchName: string,
    defaultBranch: string,
): boolean {
    const ref = `refs/heads/${branchName}`;

    const matchesInclude = includePatterns.some(pattern =>
        matchesPattern(pattern, ref, defaultBranch),
    );

    const matchesExclude = excludePatterns.some(pattern =>
        matchesPattern(pattern, ref, defaultBranch),
    );

    return matchesInclude && !matchesExclude;
}