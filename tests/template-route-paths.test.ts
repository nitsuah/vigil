import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { hasTemplate } from '@/lib/template-store';

// Every literal template path these routes read must exist in the bundled map,
// otherwise the read fails on Cloudflare Workers (#644, #652).
const ROUTES = [
    'app/api/repos/[name]/fix-best-practice/route.ts',
    'app/api/repos/[name]/fix-all-practices/route.ts',
    'app/api/repos/generate-best-practice/route.ts',
];
// templates/.env.example is not committed yet (#655).
const KNOWN_MISSING = new Set(['.env.example', 'env/.env.example']);

describe('template paths used by routes', () => {
    for (const route of ROUTES) {
        it(`${route} only reads bundled templates`, () => {
            const src = fs.readFileSync(path.join(process.cwd(), route), 'utf-8');
            const used = [...src.matchAll(/path\.posix\.join\(((?:'[^']+',?\s*)+)\)/g)].map((m) =>
                [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).join('/')
            );
            for (const rel of used) {
                if (KNOWN_MISSING.has(rel)) continue;
                expect(hasTemplate(rel), rel).toBe(true);
            }
            expect(src).not.toMatch(/process\.cwd\(\), 'templates'/);
        });
    }
});

// getTemplateFileName() returns computed paths, so check every mapping output
// (both language branches) directly; a typo would silently fall back to
// getDefaultTemplate otherwise.
describe('generate-best-practice template mapping', () => {
    it('every getTemplateFileName output is bundled', () => {
        const src = fs.readFileSync(
            path.join(process.cwd(), 'app/api/repos/generate-best-practice/route.ts'),
            'utf-8'
        );
        const start = src.indexOf('function getTemplateFileName');
        const end = src.indexOf('function getDefaultTemplate');
        expect(start).toBeGreaterThan(-1);
        expect(end).toBeGreaterThan(start);
        const body = src.slice(start, end);
        const outputs = [...body.matchAll(/return ([^;]+);/g)].flatMap((m) =>
            [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
        );
        expect(outputs.length).toBeGreaterThanOrEqual(15);
        expect(outputs).toContain('env/.env.example');
        for (const rel of outputs) {
            if (KNOWN_MISSING.has(rel)) continue;
            expect(hasTemplate(rel), rel).toBe(true);
        }
    });
});
