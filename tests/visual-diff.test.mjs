import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { regions, esc, artifactId, resolveSafe } from '../scripts/visual-diff.mjs';

const script = path.resolve('scripts/visual-diff.mjs');

// One isolated fixture per scenario; never reuse a directory across runs.
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-diff-'));
  const before = path.join(root, 'before'), after = path.join(root, 'after');
  fs.mkdirSync(before); fs.mkdirSync(after);
  return { root, before, after, out: path.join(root, 'report') };
}
const rgba = (w, h, paint) => {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = paint ? paint(x, y) : null;
    if (px) data.set(px, (y * w + x) * 4);
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } });
};
const red = [255, 0, 0, 255];
async function putPng(file, w = 4, h = 4, paint, opts) { fs.mkdirSync(path.dirname(file), { recursive: true }); await rgba(w, h, paint).png(opts).toFile(file); }
function run(f, extra = [], env = {}) {
  return spawnSync(process.execPath, [script, '--before', f.before, '--after', f.after, '--out', f.out, ...extra],
    { encoding: 'utf8', env: { ...process.env, ...env } });
}
const report = (f) => JSON.parse(fs.readFileSync(path.join(f.out, 'report.json'), 'utf8'));
const row = (f, name) => report(f).images.find((r) => r.name === name);

test('byte-identical complete inventory is GREEN', async () => {
  const f = fixture(); await putPng(path.join(f.before, 'a.png')); await putPng(path.join(f.after, 'a.png'));
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(report(f).decision, 'GREEN');
  assert.equal(row(f, 'a.png').status, 'unchanged');
});

test('raster pixel-identical but byte-different is AMBER, never GREEN', async () => {
  const f = fixture();
  await putPng(path.join(f.before, 'a.png'), 4, 4, null, { compressionLevel: 0 });
  await putPng(path.join(f.after, 'a.png'), 4, 4, null, { compressionLevel: 9 });
  assert.notDeepEqual(fs.readFileSync(path.join(f.before, 'a.png')), fs.readFileSync(path.join(f.after, 'a.png')));
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(report(f).decision, 'AMBER');
  assert.equal(row(f, 'a.png').status, 'pixel-identical');
  assert.equal(row(f, 'a.png').classification, 'AMBER');
  assert.equal(report(f).summary.pixelIdentical, 1);
});

test('changed pixels: AMBER with counts, one region, and all four renders', async () => {
  const f = fixture();
  await putPng(path.join(f.before, 'a.png')); await putPng(path.join(f.after, 'a.png'), 4, 4, (x, y) => (x === 1 && y === 1 ? red : null));
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  const rep = report(f), a = rep.images[0];
  assert.equal(rep.decision, 'AMBER'); assert.equal(a.changedPixels, 1); assert.equal(a.regions.length, 1);
  assert.deepEqual(a.gallery.map((g) => g.split('.').slice(-2, -1)[0]), ['before', 'after', 'diff', 'annotated']);
  for (const g of a.gallery) assert.ok(fs.existsSync(path.join(f.out, g)), g);
  assert.ok(fs.existsSync(path.join(f.out, 'index.html')));
});

test('nested screenshot and diagram directories are compared', async () => {
  const f = fixture();
  await putPng(path.join(f.before, 'docs/screenshots/deep/dash.png')); await putPng(path.join(f.after, 'docs/screenshots/deep/dash.png'), 4, 4, (x) => (x === 0 ? red : null));
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(report(f).images[0].name, 'docs/screenshots/deep/dash.png');
  assert.equal(report(f).images[0].changedPixels, 4);
});

test('new images are AMBER with an after render; resized images get before and after renders', async () => {
  const f = fixture();
  await putPng(path.join(f.after, 'new.png'));
  await putPng(path.join(f.before, 'size.png'), 4, 4); await putPng(path.join(f.after, 'size.png'), 4, 6);
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(report(f).decision, 'AMBER');
  assert.equal(row(f, 'new.png').status, 'new'); assert.equal(row(f, 'new.png').gallery.length, 1);
  assert.equal(row(f, 'size.png').status, 'dimensions-changed'); assert.equal(row(f, 'size.png').gallery.length, 2);
  for (const g of [...row(f, 'new.png').gallery, ...row(f, 'size.png').gallery]) assert.ok(fs.existsSync(path.join(f.out, g)), g);
  assert.equal(report(f).summary.dimensionsChanged, 1);
});

test('missing baseline image is RED (exit 1) and the report is still written', async () => {
  const f = fixture(); await putPng(path.join(f.before, 'gone.png'));
  const r = run(f); assert.equal(r.status, 1);
  assert.equal(report(f).decision, 'RED'); assert.equal(row(f, 'gone.png').status, 'missing');
  assert.ok(fs.existsSync(path.join(f.out, 'index.html')));
});

test('expected image absent from both trees is RED', async () => {
  const f = fixture(); await putPng(path.join(f.before, 'a.png')); await putPng(path.join(f.after, 'a.png'));
  const r = run(f, ['--expect', 'a.png,docs/screenshots/home.png']); assert.equal(r.status, 1);
  assert.equal(row(f, 'docs/screenshots/home.png').status, 'expected-missing');
  assert.equal(report(f).summary.missing, 1);
});

test('malformed images are RED: identical bad pair, and after-only bad file', async () => {
  const same = fixture();
  fs.writeFileSync(path.join(same.before, 'bad.png'), 'not an image'); fs.writeFileSync(path.join(same.after, 'bad.png'), 'not an image');
  assert.equal(run(same).status, 1); assert.equal(report(same).decision, 'RED'); assert.equal(row(same, 'bad.png').status, 'invalid');
  const fresh = fixture();
  fs.writeFileSync(path.join(fresh.after, 'bad.png'), 'not an image');
  assert.equal(run(fresh).status, 1); assert.equal(report(fresh).summary.invalid, 1);
});

test('empty comparison is not GREEN', () => {
  const f = fixture();
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(report(f).decision, 'AMBER'); assert.match(report(f).note, /nothing was verified/);
});

// sharp writes grey input as RGB(A) unless asked; force real 1- and 2-channel PNGs and prove it.
const grayPng = (alpha, pixel = 90) => sharp(Buffer.from(alpha ? [pixel, 255, pixel, 255, pixel, 255, pixel, 255] : [pixel, pixel, pixel, pixel]),
  { raw: { width: 2, height: 2, channels: alpha ? 2 : 1 } }).toColourspace('b-w').png();

test('grayscale, grayscale+alpha and RGBA of the same picture compare as pixel-identical (AMBER)', async () => {
  const f = fixture();
  await grayPng(true).toFile(path.join(f.before, 'ga.png')); await rgba(2, 2, () => [90, 90, 90, 255]).png().toFile(path.join(f.after, 'ga.png'));
  await grayPng(false).toFile(path.join(f.before, 'g.png')); await rgba(2, 2, () => [90, 90, 90, 255]).png().toFile(path.join(f.after, 'g.png'));
  assert.equal((await sharp(path.join(f.before, 'ga.png')).metadata()).channels, 2, 'fixture must be grey+alpha');
  assert.equal((await sharp(path.join(f.before, 'g.png')).metadata()).channels, 1, 'fixture must be grey');
  const r = run(f); assert.equal(r.status, 0, r.stderr);
  assert.equal(row(f, 'ga.png').status, 'pixel-identical'); assert.equal(row(f, 'g.png').status, 'pixel-identical');
  assert.equal(report(f).decision, 'AMBER');
});

test('grayscale vs RGBA with a real difference reports exact changed pixels', async () => {
  const f = fixture();
  await grayPng(false).toFile(path.join(f.before, 'g.png'));
  await rgba(2, 2, (x, y) => (x === 1 && y === 1 ? [200, 200, 200, 255] : [90, 90, 90, 255])).png().toFile(path.join(f.after, 'g.png'));
  assert.equal((await sharp(path.join(f.before, 'g.png')).metadata()).channels, 1);
  assert.equal(run(f).status, 0); assert.equal(row(f, 'g.png').changedPixels, 1);
});

test('SVG is rasterized: a visual change is detected, a source-only change stays AMBER', async () => {
  const svg = (fill, comment = '') => '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">' + comment + '<rect width="8" height="8" fill="' + fill + '"/></svg>';
  const a = fixture();
  fs.writeFileSync(path.join(a.before, 'd.svg'), svg('blue')); fs.writeFileSync(path.join(a.after, 'd.svg'), svg('red'));
  assert.equal(run(a).status, 0); assert.equal(row(a, 'd.svg').status, 'changed'); assert.equal(row(a, 'd.svg').changedPixels, 64);
  const b = fixture();
  fs.writeFileSync(path.join(b.before, 'd.svg'), svg('blue')); fs.writeFileSync(path.join(b.after, 'd.svg'), svg('blue', '<!-- edited -->'));
  assert.equal(run(b).status, 0); assert.equal(row(b, 'd.svg').status, 'pixel-identical'); assert.equal(row(b, 'd.svg').classification, 'AMBER');
  assert.equal(report(b).decision, 'AMBER');
});

test('same-stem files get distinct artifacts, and hostile names never reach the HTML', async () => {
  const f = fixture();
  const evil = 'a" onerror="alert(1)" x=".png';
  for (const n of ['chart.png', 'chart.webp', evil]) {
    await putPng(path.join(f.before, n)); await putPng(path.join(f.after, n), 4, 4, (x) => (x === 0 ? red : null));
  }
  assert.equal(run(f).status, 0);
  const ids = report(f).images.map((r) => r.id);
  assert.equal(new Set(ids).size, 3);
  const html = fs.readFileSync(path.join(f.out, 'index.html'), 'utf8');
  assert.ok(!html.includes('onerror="alert'), 'unescaped attribute injection');
  assert.ok(html.includes('&quot; onerror=&quot;'));
  assert.equal(artifactId('chart.png') === artifactId('chart.webp'), false);
});

test('provenance: zero base SHA is dropped, viewport and tools ref are recorded', async () => {
  const f = fixture(); await putPng(path.join(f.before, 'a.png')); await putPng(path.join(f.after, 'a.png'));
  run(f, [], { VISUAL_BASE_SHA: '0'.repeat(40), VISUAL_VIEWPORT: '1280x720', VISUAL_TOOLS_REF: 'abc1234' });
  assert.equal(report(f).provenance.baseSha, null); assert.equal(report(f).provenance.viewport, '1280x720'); assert.equal(report(f).provenance.toolsRef, 'abc1234');
  const g = fixture(); await putPng(path.join(g.before, 'a.png')); await putPng(path.join(g.after, 'a.png'));
  run(g, [], { VISUAL_BASE_SHA: 'a'.repeat(40) });
  assert.equal(report(g).provenance.baseSha, 'a'.repeat(40)); assert.equal(report(g).provenance.viewport, 'not-declared');
});

test('images over VISUAL_MAX_PIXELS are RED instead of exhausting memory', async () => {
  const f = fixture(); await putPng(path.join(f.before, 'a.png'), 8, 8); await putPng(path.join(f.after, 'a.png'), 8, 8, (x) => (x === 0 ? red : null));
  assert.equal(run(f, [], { VISUAL_MAX_PIXELS: '10' }).status, 1);
  assert.equal(row(f, 'a.png').status, 'invalid');
});

test('regions(): 8-connectivity, separate islands, sorted by size', () => {
  const w = 8, h = 4, mask = new Uint8Array(w * h);
  for (const [x, y] of [[0, 0], [1, 1], [2, 2]]) mask[y * w + x] = 1; // diagonal chain = one region
  for (const [x, y] of [[6, 0], [7, 0], [6, 1], [7, 1]]) mask[y * w + x] = 1; // 2x2 block
  assert.deepEqual(regions(mask, w, h), [
    { x: 6, y: 0, width: 2, height: 2, pixels: 4 },
    { x: 0, y: 0, width: 3, height: 3, pixels: 3 },
  ]);
  assert.deepEqual(regions(new Uint8Array(w * h), w, h), []);
});

test('regions(): memory scales with runs, not pixels (fully changed 4000x4000 is one region)', () => {
  const w = 4000, h = 4000, mask = new Uint8Array(w * h).fill(1);
  const out = regions(mask, w, h);
  assert.deepEqual(out, [{ x: 0, y: 0, width: w, height: h, pixels: w * h }]);
});

test('regions(): a checkerboard of isolated pixels stays correct', () => {
  const w = 6, h = 6, mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) mask[y * w + x] = 1; // spaced 2 apart: not 8-connected
  assert.equal(regions(mask, w, h).length, 9);
});

test('helpers: esc and resolveSafe', () => {
  assert.equal(esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.throws(() => resolveSafe('/tmp/base', '../etc/passwd'), /traversal/);
  assert.throws(() => resolveSafe('/tmp/base', '..'), /traversal/);
});
