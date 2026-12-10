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
