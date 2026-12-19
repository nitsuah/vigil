/**
 * YAML parsing utilities for GitHub Actions workflow files.
 * Extracted from showcase.ts to keep that module focused on showcase logic.
 */

/**
 * Drops a line's ` # ...` comment: a `#` at the start or after whitespace,
 * outside single/double quotes.
 */
export function stripLineComment(line: string): string {
    let quote: '"' | "'" | null = null;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) {
            if (c === '\\' && quote === '"') i++; // escaped char inside "..."
            else if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd();
    }
    return line;
}

export const stripYamlComments = (yaml: string) => yaml.split(/\r?\n/).map(stripLineComment).join('\n');

/**
 * Each job's block under `jobs:`, so a check can require its signals in the same
 * job. Falls back to the whole file when there's no `jobs:` map.
 */
export function jobBlocks(yaml: string): string[] {
    const lines = yaml.split(/\r?\n/);
    const at = lines.findIndex(l => /^\s*jobs:\s*$/.test(l));
    if (at < 0) return [yaml];
    const indentOf = (l: string) => l.match(/^\s*/)![0].length;
    const jobsIndent = indentOf(lines[at]);
    let jobIndent = -1; // indent of the job keys, set by the first one
    const blocks: string[][] = [];
    for (const l of lines.slice(at + 1)) {
        if (!l.trim()) continue;
        const ind = indentOf(l);
        if (ind <= jobsIndent) break; // the jobs map ended
        if (jobIndent < 0) jobIndent = ind;
        if (ind === jobIndent) blocks.push([]);
        blocks[blocks.length - 1]?.push(l);
    }
    return blocks.length ? blocks.map(b => b.join('\n')) : [yaml];
}

/** Script names and visual-docs configs are matched per path-like token. */
export const SCREENSHOT_SCRIPT_TOKEN = /screenshots?[\w.-]*\.(?:m?[jt]s|cjs|sh|py)\b/i;
export const VISUAL_DOCS_CONFIG_TOKEN = /playwright[\w.-]*visual[\w.-]*\.config\.[cm]?[jt]s\b/i;
export const MAX_TOKEN_LENGTH = 300;

export function hasScreenshotToken(job: string): boolean {
    for (const token of job.split(/[^\w./-]+/)) {
        if (token.length > MAX_TOKEN_LENGTH) continue;
        if (SCREENSHOT_SCRIPT_TOKEN.test(token) || VISUAL_DOCS_CONFIG_TOKEN.test(token)) return true;
    }
    return false;
}

/** A step that drives a browser capture: Playwright, a capture-screenshots script, or an npm script named after screenshots. */
export const NPM_SCREENSHOT_SCRIPT = /npm\s+run\s+[\w:-]*screenshots?\b/i;
export const SCREENSHOT_RUNNER = new RegExp(`playwright\\s+test|capture[-_:]?screenshots?|${NPM_SCREENSHOT_SCRIPT.source}`, 'i');

/**
 * What it captures: a screenshots/ folder the job creates or mounts, or an
 * npm script named after screenshots (`npm run capture:screenshots`). Script
 * names and visual-docs configs are matched per token by hasScreenshotToken.
 */
export const SCREENSHOT_TARGET = new RegExp(
    String.raw`mkdir\s+(?:-p\s+)?\S*screenshots\b|-v\s+\S*screenshots:|` + NPM_SCREENSHOT_SCRIPT.source,
    'i',
);
