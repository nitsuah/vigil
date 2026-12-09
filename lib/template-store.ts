import templates from './templates.generated.json';

const TEMPLATE_MAP = templates as Record<string, string>;

function normalize(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\.?\//, '');
}

/**
 * Read a file from templates/ by its path relative to templates/.
 * Uses the bundled map first (Cloudflare Workers has no templates/ on disk),
 * then falls back to the filesystem for local dev.
 */
export async function readTemplate(relPath: string): Promise<string> {
  const key = normalize(relPath);
  if (!key || key.split('/').includes('..')) {
    throw new Error(`Invalid template path: ${relPath}`);
  }
  const bundled = TEMPLATE_MAP[key];
  if (typeof bundled === 'string') return bundled;
  const [{ default: fs }, { default: path }] = await Promise.all([
    import('fs/promises'),
    import('path'),
  ]);
  return fs.readFile(path.join(process.cwd(), 'templates', key), 'utf-8');
}

export function hasTemplate(relPath: string): boolean {
  return typeof TEMPLATE_MAP[normalize(relPath)] === 'string';
}
