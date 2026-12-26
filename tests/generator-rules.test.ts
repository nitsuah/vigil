import { describe, expect, it } from 'vitest';
import { renderChangelog, repoHasTags } from '@/lib/generator-rules';

const TEMPLATE = [
  '# Changelog',
  '',
  '## [Unreleased]',
  '',
  '### Security',
  '',
  '## [0.1.0] - YYYY-MM-DD',
  '',
  '- Project initialization',
  '',
  '[Unreleased]: https://github.com/YOUR_USERNAME/YOUR_REPO/compare/v0.1.0...HEAD',
  '[0.1.0]: https://github.com/YOUR_USERNAME/YOUR_REPO/releases/tag/v0.1.0',
  '',
].join('\n');

describe('renderChangelog', () => {
  it('keeps only the Unreleased section without tags', () => {
    expect(renderChangelog(TEMPLATE, { owner: 'acme', repo: 'widget', hasTags: false })).toBe(
      '# Changelog\n\n## [Unreleased]\n\n### Security\n'
    );
  });

  it('handles CRLF templates', () => {
    const out = renderChangelog(TEMPLATE.replace(/\n/g, '\r\n'), { owner: 'a', repo: 'b', hasTags: false });
    expect(out).toContain('### Security');
    expect(out).not.toContain('0.1.0');
  });

  it('fills in the owner and repo when tags exist', () => {
    const out = renderChangelog(TEMPLATE, { owner: 'acme', repo: 'widget', hasTags: true });
    expect(out).toContain('## [0.1.0]');
    expect(out).toContain('https://github.com/acme/widget/releases/tag/v0.1.0');
    expect(out).not.toContain('YOUR_USERNAME');
  });
});

describe('repoHasTags', () => {
  const api = (listTags: () => Promise<{ data: unknown[] }>) => ({ repos: { listTags } });

  it('is true only when a tag is listed', async () => {
    expect(await repoHasTags(api(async () => ({ data: [{ name: 'v1' }] })), 'a', 'b')).toBe(true);
    expect(await repoHasTags(api(async () => ({ data: [] })), 'a', 'b')).toBe(false);
  });

  it('is false when tags cannot be listed', async () => {
    const failing = api(async () => {
      throw new Error('404');
    });
    expect(await repoHasTags(failing, 'a', 'b')).toBe(false);
  });
});
