import { readdirSync, readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';

// The light theme turns these shades pale (app/globals.css), so a white label
// on one of them all but disappears.
const PALE = /(?<![\w-])((?:[\w-]+:)*)(?:bg|from|via|to)-(?:[a-z]+-(?:800|900|950)|(?:slate|gray)-700)(?![\d])/g;

function paleUnderWhite(line: string): boolean {
    if (!/(?<![\w-])text-white(?![\w-])/.test(line)) return false;
    // A disabled style with its own text colour doesn't keep the white label.
    return [...line.matchAll(PALE)].some(([, variants]) => !(variants.includes('disabled:') && line.includes('disabled:text-')));
}

const sources = (dir: string): string[] =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.tsx?$/.test(name) && !name.includes('.test.'))
        .map((name) => `${dir}/${name}`);

describe('white text in the light theme', () => {
    it('spots a pale background, hover and gradient included', () => {
        expect(paleUnderWhite('bg-emerald-700 hover:bg-emerald-800 text-white')).toBe(true);
        expect(paleUnderWhite('bg-gradient-to-r from-purple-900/30 to-pink-600 text-white')).toBe(true);
        expect(paleUnderWhite('bg-slate-700 text-white')).toBe(true);
        expect(paleUnderWhite('bg-emerald-700 hover:brightness-90 disabled:bg-slate-700 disabled:text-slate-500 text-white')).toBe(false);
        expect(paleUnderWhite('bg-slate-800 text-foreground')).toBe(false);
    });

    it('is never put on a shade that turns pale', () => {
        const found = ['app', 'components'].flatMap(sources).flatMap((file) =>
            readFileSync(file, 'utf8')
                .split('\n')
                .flatMap((line, i) => (paleUnderWhite(line) ? [`${file}:${i + 1}`] : [])),
        );
        expect(found).toEqual([]);
    });
});
