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

    // Match with plain string operations; no RegExp is built from the pattern.
    return matchTokens(tokenize(resolvedPattern), ref);
}

type GlobToken = { kind: 'literal'; char: string } | { kind: 'segment' } | { kind: 'any' };

/** `**` -> any run (possibly empty), `*` -> one or more non-slash chars, anything else literal. */
function tokenize(pattern: string): GlobToken[] {
    const tokens: GlobToken[] = [];
    let i = 0;
    while (i < pattern.length) {
        if (pattern.startsWith('**', i)) {
            tokens.push({ kind: 'any' });
            i += 2;
        } else if (pattern[i] === '*') {
            tokens.push({ kind: 'segment' });
            i += 1;
        } else {
            tokens.push({ kind: 'literal', char: pattern[i] });
            i += 1;
        }
    }
    return tokens;
}

function matchTokens(tokens: GlobToken[], ref: string): boolean {
    const memo = new Map<number, boolean>();
    const matchFrom = (t: number, r: number): boolean => {
        const key = t * (ref.length + 1) + r;
        const cached = memo.get(key);
        if (cached !== undefined) return cached;
        let result = false;
        if (t === tokens.length) {
            result = r === ref.length;
        } else {
            const token = tokens[t];
            if (token.kind === 'literal') {
                result = r < ref.length && ref[r] === token.char && matchFrom(t + 1, r + 1);
            } else if (token.kind === 'segment') {
                for (let end = r; end < ref.length && ref[end] !== '/'; end++) {
                    if (matchFrom(t + 1, end + 1)) {
                        result = true;
                        break;
                    }
                }
            } else {
                for (let end = r; end <= ref.length; end++) {
                    if (matchFrom(t + 1, end)) {
                        result = true;
                        break;
                    }
                }
            }
        }
        memo.set(key, result);
        return result;
    };
    return matchFrom(0, 0);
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