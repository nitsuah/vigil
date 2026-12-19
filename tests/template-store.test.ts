import { describe, it, expect, vi } from 'vitest';
import path from 'path';
import { readFileSync } from 'fs';
import committed from '../lib/templates.generated.json';
import { buildBundle } from '../scripts/generate-templates.mjs';

vi.mock('fs/promises', () => {
  const readFile = vi.fn().mockRejectedValue(new Error('ENOENT: no filesystem on Workers'));
  return { default: { readFile }, readFile };
});

import { readTemplate, hasTemplate } from '../lib/template-store';

describe('template store', () => {
  it('committed lib/templates.generated.json matches templates/ (run npm run templates:generate)', () => {
    const fresh = buildBundle(process.cwd());
    expect(committed).toEqual(fresh);
    expect((committed as Record<string, string>)['visual-docs/visual-docs-readme.mjs']).toBe(
      readFileSync(path.join(process.cwd(), 'scripts', 'visual-docs-readme.mjs'), 'utf-8')
    );
  });

  it('reads bundled templates when the filesystem is unavailable', async () => {
    await expect(readTemplate('.github/dependabot.yml')).resolves.toMatch(/\S/);
    await expect(readTemplate('docker/Dockerfile')).resolves.toMatch(/\S/);
    await expect(readTemplate('.github\\dependabot.yml')).resolves.toMatch(/\S/);
    expect(hasTemplate('community-standards/README.md')).toBe(true);
  });

  it('rejects path traversal', async () => {
    await expect(readTemplate('../package.json')).rejects.toThrow(/Invalid template path/);
  });
});
