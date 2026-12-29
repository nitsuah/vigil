import type { Octokit } from '@octokit/rest';
import { readTemplate } from '@/lib/template-store';
import logger from '@/lib/log';

const FILES: Array<[path: string, template: string]> = [
    ['.github/workflows/journeys.yml', 'journeys/journeys.yml'],
    ['playwright.journeys.config.ts', 'journeys/playwright.journeys.config.ts'],
    ['tests/journeys/journey.js', 'journeys/journey.js'],
    ['tests/journeys/home.spec.js', 'journeys/home.spec.js'],
    ['docs/JOURNEYS_HOWTO.md', 'journeys/HOWTO.md'],
];

const LABELS = [
    { name: 'bot:journey', color: 'd93f0b', description: 'Filed by nightly journeys' },
    { name: 'bot:review', color: '5319e7', description: 'Filed by a journeys review' },
];

const IGNORED = ['/journeys-report/', '/test-results/'];

/**
 * Files for the "Enable nightly journeys" PR. Existing files are left alone;
 * package.json and .gitignore only gain what is missing. Returns null when the
 * repo has no package.json to hang `test:journeys` on.
 */
export async function journeysFiles(
    existing: ReadonlySet<string>,
    read: (path: string) => Promise<string | null>
): Promise<{ path: string; content: string }[] | null> {
    const packageJson = existing.has('package.json') ? await read('package.json') : null;
    if (!packageJson) return null;

    const files: { path: string; content: string }[] = [];
    // A second nightly under another name would run the journeys twice.
    const hasWorkflow = [...existing].some((p) => /^\.github\/workflows\/[^/]*journeys[^/]*\.ya?ml$/i.test(p));
    for (const [path, template] of FILES) {
        if (hasWorkflow && path.startsWith('.github/workflows/')) continue;
        if (!existing.has(path)) files.push({ path, content: await readTemplate(template) });
    }
    // Without this, require() in the .js journeys fails in an ES module package.
    const pkg = JSON.parse(packageJson) as { type?: string; scripts?: Record<string, string> };
    if (pkg.type === 'module' && !existing.has('tests/journeys/package.json')) {
        files.push({ path: 'tests/journeys/package.json', content: '{ "type": "commonjs" }\n' });
    }
    if (!pkg.scripts?.['test:journeys']) {
        pkg.scripts = { ...pkg.scripts, 'test:journeys': 'playwright test -c playwright.journeys.config.ts' };
        const indent = /^[ \t]+/m.exec(packageJson)?.[0] ?? 2;
        files.push({ path: 'package.json', content: JSON.stringify(pkg, null, indent) + '\n' });
    }

    let ignore = '';
    if (existing.has('.gitignore')) {
        const current = await read('.gitignore');
        // Never replace a .gitignore that could not be read.
        if (current === null) return files;
        ignore = current;
    }
    const lines = new Set(ignore.split('\n').map((l) => l.trim()));
    const added = IGNORED.filter((l) => !lines.has(l));
    if (added.length) {
        const head = ignore && !ignore.endsWith('\n') ? `${ignore}\n` : ignore;
        files.push({ path: '.gitignore', content: `${head}${added.join('\n')}\n` });
    }
    return files;
}

/** Create the labels journeys files issues under; existing ones are kept. */
export async function createJourneyLabels(octokit: Octokit, owner: string, repo: string): Promise<void> {
    for (const label of LABELS) {
        try {
            await octokit.issues.createLabel({ owner, repo, ...label });
        } catch (error) {
            // 422 = already there. The workflow can still create labels itself.
            if ((error as { status?: number }).status !== 422) {
                logger.warn(`[journeys] Could not create label ${label.name}:`, error);
            }
        }
    }
}
