import { extractBadgeCandidates, MAX_BADGE_URL_CHARS } from '@/lib/badge-scan';

export type Evidence = {
    url: string;
    alt?: string;
    confidence: number;
    kind: 'deploy' | 'ci' | 'qa' | 'unknown';
};

const urlPatterns: RegExp[] = [
    /github\.com\/[^/]+\/[^/]+\/actions\/workflows\/[^/]+\.yml\/badge\.svg/i, // GitHub Actions workflow badge
    /api\.netlify\.com\/api\/v1\/badges\/[a-f0-9-]+\/deploy-status(?:\?branch=[^\s"')]+)?/i, // Netlify deploy badge
    /img\.shields\.io\/badge\/Deployed%20on-Vercel(?:-black)?/i, // Vercel deployed-on badge
    /gitlab\.com\/(?:[^/]+\/)+badges\/(?:[^/]+\/)+pipeline\.svg/i, // GitLab pipeline
    /circleci\.com\/gh\/[^\s]+\.svg/i, // CircleCI
    /travis-ci\.(?:com|org)\/[^\s]+\.svg/i // Travis
];

const lowConfidencePatterns: RegExp[] = [
    /img\.shields\.io\/.*(deploy|deployment|vercel|netlify|render|pages)/i, // generic shields - low confidence
];

const altKeywords = /(deploy|deployment|deployed|ci|cd|build|pipeline|actions|netlify|vercel|render|pages|status)/i;

/**
 * Score a badge URL and optional alt text.
 * Returns an Evidence object with confidence (0-1) and kind classification.
 */
export function score(url: string, alt?: string): Evidence {
    if (url.length > MAX_BADGE_URL_CHARS) return { url: url.slice(0, 64), alt, confidence: 0, kind: 'unknown' };
    let confidence = 0;
    const highConfidenceMatch = urlPatterns.some(p => p.test(url));
    const lowConfidenceMatch = lowConfidencePatterns.some(p => p.test(url));
    if (highConfidenceMatch) confidence += 0.6;
    else if (lowConfidenceMatch) confidence += 0.4; // Lower confidence for generic patterns
    if (alt && altKeywords.test(alt)) confidence += 0.3;
    // simple type classification
    const lower = url.toLowerCase() + ' ' + (alt || '').toLowerCase();
    let kind: Evidence['kind'] = 'unknown';
    if (/(netlify|vercel|render|pages|deploy)/.test(lower)) kind = 'deploy';
    else if (/(actions|workflow|pipeline|circleci|travis|gitlab)/.test(lower)) kind = 'ci';
    else if (/(pylint|bandit|codeql|coverage|lint|test)/.test(lower)) kind = 'qa';
    return { url, alt, confidence, kind };
}

/**
 * Extract and score badge candidates from README content.
 */
export function evidences(readmeContent: string): Evidence[] {
    const candidates = extractBadgeCandidates(readmeContent);
    const results: Evidence[] = [];

    for (const src of candidates.markdown) results.push(score(src));
    for (const src of candidates.linked) results.push(score(src));
    for (const img of candidates.html) results.push(score(img.src, img.alt));

    return results.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Determine if a repo has a deploy badge based on scored evidence.
 */
export function hasDeployBadge(evidences: Evidence[]): boolean {
    return evidences.some(e => e.kind === 'deploy' && e.confidence >= 0.6) ||
        (!!evidences[0] && evidences[0].confidence >= 0.8 &&
            /deploy|netlify|vercel|render|pages/i.test((evidences[0].alt || '') + evidences[0].url));
}

/**
 * Determine if a repo has any CI/QA badge based on scored evidence.
 */
export function hasCIorQABadge(evidences: Evidence[]): boolean {
    return evidences.some(e =>
        (e.kind === 'ci' || e.kind === 'qa') && e.confidence >= 0.6
    );
}

/**
 * Determine if a repo is likely deployable based on file list.
 */
export function isLikelyDeployable(fileList: string[]): boolean {
    return fileList.some(f =>
        f.includes('netlify.toml') ||
        f.includes('vercel.json') ||
        f.includes('render.yaml') ||
        f.includes('fly.toml') ||
        f.includes('railway.json') ||
        f.includes('Procfile') ||
        f.includes('app.yaml') || // Google App Engine
        f.includes('azure-pipelines.yml')
    );
}