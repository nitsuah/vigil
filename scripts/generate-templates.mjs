#!/usr/bin/env node
// Bundles every file under templates/ into lib/templates.generated.json so the
// Cloudflare Workers build (OpenNext) can read templates without a filesystem.
// Run `npm run templates:generate` after editing templates/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function buildTemplateMap(rootDir) {
  const map = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        map[path.relative(rootDir, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf-8');
      }
    }
  };
  walk(rootDir);
  return Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
}

export const EXTRA_FILES = { 'visual-docs/visual-docs-readme.mjs': 'scripts/visual-docs-readme.mjs' };

export function buildBundle(cwd) {
  const map = buildTemplateMap(path.join(cwd, 'templates'));
  for (const [key, src] of Object.entries(EXTRA_FILES)) {
    map[key] = fs.readFileSync(path.join(cwd, src), 'utf-8');
  }
  return Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(process.cwd(), 'lib', 'templates.generated.json');
  const map = buildBundle(process.cwd());
  fs.writeFileSync(out, JSON.stringify(map) + '\n');
  console.log(`Wrote ${Object.keys(map).length} templates to ${path.relative(process.cwd(), out)}`);
}
