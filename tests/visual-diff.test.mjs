import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';

const script = path.resolve('scripts/visual-diff.mjs');
async function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-diff-'));
  const before = path.join(root, 'before'), after = path.join(root, 'after');
  fs.mkdirSync(before); fs.mkdirSync(after);
  return { root, before, after, out: path.join(root, 'report') };
}
async function png(file, pixel) {
  const data = Buffer.alloc(4 * 4 * 4);
  if (pixel) data.set([255, 0, 0, 255], (pixel[1] * 4 + pixel[0]) * 4);
  await sharp(data, { raw: { width: 4, height: 4, channels: 4 } }).png().toFile(file);
}
function run(f) {
  return spawnSync(process.execPath, [script, '--before', f.before, '--after', f.after, '--out', f.out], { encoding: 'utf8' });
}
describe('visual diff', () => {
  it('classifies byte-identical complete inventory as GREEN', async () => {
    const f = await fixture(); await png(path.join(f.before, 'a.png')); await png(path.join(f.after, 'a.png'));
    const r = run(f); expect(r.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(f.out, 'report.json'))).decision).toBe('GREEN');
  });
  it('reports changed pixels, connected regions and gallery images as AMBER', async () => {
    const f = await fixture(); await png(path.join(f.before, 'a.png')); await png(path.join(f.after, 'a.png'), [1, 1]);
    const r = run(f); expect(r.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(path.join(f.out, 'report.json')));
    expect(report.decision).toBe('AMBER'); expect(report.images[0].changedPixels).toBe(1);
    expect(report.images[0].regions).toHaveLength(1);
    expect(fs.existsSync(path.join(f.out, 'images/a.annotated.png'))).toBe(true);
    expect(fs.existsSync(path.join(f.out, 'index.html'))).toBe(true);
  });
  it('recurses into nested screenshot and diagram directories', async () => {
    const f = await fixture();
    const before = path.join(f.before, 'docs', 'screenshots');
    const after = path.join(f.after, 'docs', 'screenshots');
    fs.mkdirSync(before, { recursive: true });
    fs.mkdirSync(after, { recursive: true });
    await png(path.join(before, 'dashboard.png'));
    await png(path.join(after, 'dashboard.png'), [1, 1]);
    const result = run(f);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(path.join(f.out, 'report.json')));
    expect(report.images[0].name).toBe('docs/screenshots/dashboard.png');
    expect(report.decision).toBe('AMBER');
    expect(report.images[0].changedPixels).toBe(1);
    expect(fs.readdirSync(path.join(f.out, 'images')).some((name) => name.endsWith('.annotated.png'))).toBe(true);
  });
  it('classifies new images AMBER and missing baseline images RED', async () => {
    const f = await fixture(); await png(path.join(f.after, 'new.png'));
    expect(run(f).status).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(f.out, 'report.json'))).decision).toBe('AMBER');
    fs.rmSync(path.join(f.after, 'new.png'));
    await png(path.join(f.before, 'gone.png'));
    expect(run(f).status).toBe(1);
    expect(JSON.parse(fs.readFileSync(path.join(f.out, 'report.json'))).decision).toBe('RED');
  });
  it('fails closed for malformed image data', async () => {
    const f = await fixture(); fs.writeFileSync(path.join(f.before, 'bad.png'), 'not an image');
    fs.writeFileSync(path.join(f.after, 'bad.png'), 'also not an image');
    expect(run(f).status).toBe(1);
    expect(JSON.parse(fs.readFileSync(path.join(f.out, 'report.json'))).decision).toBe('RED');
  });
});
