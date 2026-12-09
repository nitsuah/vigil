import { describe, it, expect, vi } from 'vitest';
import path from 'path';
import committed from '../lib/templates.generated.json';
import { buildTemplateMap } from '../scripts/generate-templates.mjs';

vi.mock('fs/promises', () => {
  const readFile = vi.fn().mockRejectedValue(new Error('ENOENT: no filesystem on Workers'));
  return { default: { readFile }, readFile };
});

import { readTemplate, hasTemplate } from '../lib/template-store';

describe('template store', () => {
  it('committed lib/templates.generated.json matches templates/ (run npm run templates:generate)', () => {
    const fresh = buildTemplateMap(path.join(process.cwd(), 'templates'));
    expect(committed).toEqual(fresh);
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
