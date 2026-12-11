#!/usr/bin/env node
// Visual diff for generated docs images (screenshots, diagrams).
//
//   node visual-diff.mjs --before DIR --after DIR [--out DIR] [--expect a.png,b.png]
//
// Writes <out>/report.json and <out>/index.html plus review renders. Exit code: 0 for GREEN/AMBER,
// 1 for RED, 2 for bad usage. The report is review evidence, never semantic approval.
//
// Environment (provenance only): GITHUB_SHA, VISUAL_BASE_SHA, GITHUB_WORKFLOW_REF, VISUAL_TOOLS_REF,
// VISUAL_BROWSER, VISUAL_VIEWPORT. VISUAL_MAX_PIXELS caps decoded image size (default 40,000,000).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
// Bare specifier on purpose: sharp 0.35 publishes only the "." export (dist/index.mjs|cjs), so deep
// paths such as sharp/lib/index.js do not resolve. visual-docs/package.json pins and installs it.
import sharp from 'sharp';

export const IMAGE_EXT = /\.(png|jpe?g|webp|svg)$/i;
const DEFAULT_MAX_PIXELS = 40_000_000;

export function hash(data) { return createHash('sha256').update(data).digest('hex'); }

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Artifact ids depend only on the relative path (extension included), never on file name text, so
// `a.png` and `a.svg` cannot collide and a hostile name cannot reach an HTML attribute.
export function artifactId(name) { return hash(name).slice(0, 16); }

export function resolveSafe(base, rel) {
  const baseResolved = path.resolve(base);
  const full = path.resolve(baseResolved, rel);
  const basePosix = baseResolved.split(path.sep).join('/');
  const fullPosix = full.split(path.sep).join('/');
  if (!fullPosix.startsWith(basePosix + '/')) {
    throw new Error('Path traversal attempt blocked: ' + rel);
  }
  return full;
}

// Regular image files only (symlinks are not followed), as sorted POSIX-style relative paths.
export function listImages(dir) {
  const out = [];
  (function walk(d, rel) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(path.join(d, entry.name), r);
      else if (entry.isFile() && IMAGE_EXT.test(entry.name)) out.push(r);
    }
  })(dir, '');
  return out.sort();
}

// 8-connected regions of a changed-pixel mask. Memory is O(changed runs), not O(width*height):
// the mask is scanned row by row into horizontal runs, and overlapping runs of adjacent rows are
// merged with union-find. No per-pixel stack or queue.
export function regions(mask, width, height) {
  let cap = 1024, count = 0;
  let rx0 = new Int32Array(cap), rx1 = new Int32Array(cap), ry = new Int32Array(cap), parent = new Int32Array(cap);
  const grow = () => {
    cap *= 2;
    for (const [name, arr] of [['rx0', rx0], ['rx1', rx1], ['ry', ry], ['parent', parent]]) {
      const next = new Int32Array(cap); next.set(arr);
      if (name === 'rx0') rx0 = next; else if (name === 'rx1') rx1 = next;
      else if (name === 'ry') ry = next; else parent = next;
    }
  };
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); };
  let prevStart = 0, prevEnd = 0;
  for (let y = 0; y < height; y++) {
    const rowStart = count, base = y * width;
    let x = 0;
    while (x < width) {
      if (!mask[base + x]) { x++; continue; }
      const x0 = x;
      while (x < width && mask[base + x]) x++;
      if (count === cap) grow();
      rx0[count] = x0; rx1[count] = x - 1; ry[count] = y; parent[count] = count; count++;
    }
    let j = prevStart;
    for (let i = rowStart; i < count; i++) {
      while (j < prevEnd && rx1[j] < rx0[i] - 1) j++;
      for (let k = j; k < prevEnd && rx0[k] <= rx1[i] + 1; k++) union(i, k);
    }
    prevStart = rowStart; prevEnd = count;
  }
  const byRoot = new Map();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    const b = byRoot.get(root) || { x0: Infinity, y0: Infinity, x1: -1, y1: -1, pixels: 0 };
    b.x0 = Math.min(b.x0, rx0[i]); b.x1 = Math.max(b.x1, rx1[i]);
    b.y0 = Math.min(b.y0, ry[i]); b.y1 = Math.max(b.y1, ry[i]);
    b.pixels += rx1[i] - rx0[i] + 1;
    byRoot.set(root, b);
  }
  return [...byRoot.values()]
    .map((b) => ({ x: b.x0, y: b.y0, width: b.x1 - b.x0 + 1, height: b.y1 - b.y0 + 1, pixels: b.pixels }))
    .sort((a, b) => b.pixels - a.pixels || a.y - b.y || a.x - b.x);
}

function boxSvg(width, height, boxes) {
  const rects = boxes.map((r) => '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.width +
    '" height="' + r.height + '" fill="none" stroke="#ff3030" stroke-width="2"/>').join('');
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' + rects + '</svg>');
}

// Decode to 8-bit sRGB RGBA regardless of source colour model (grey, grey+alpha, palette, 16-bit,
// CMYK, SVG). The channel count is asserted so pixel offsets can never be misread.
export async function decode(bytes, maxPixels) {
  const { data, info } = await sharp(bytes, { limitInputPixels: maxPixels })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4 || data.length !== info.width * info.height * 4) {
    throw new Error('unexpected decoded layout: ' + info.channels + ' channels');
  }
  return { data, width: info.width, height: info.height };
}

function png(img) {
  return sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } }).png();
}

export async function compare({ beforeDir, afterDir, outDir, expect = [], env = process.env }) {
  const maxPixels = Number(env.VISUAL_MAX_PIXELS) || DEFAULT_MAX_PIXELS;
  const imgDir = path.join(outDir, 'images');
  fs.mkdirSync(imgDir, { recursive: true });
  const oldNames = new Set(listImages(beforeDir)), newNames = new Set(listImages(afterDir));
  const names = [...new Set([...oldNames, ...newNames, ...expect])].sort();
  const results = [];
  const preview = async (id, kind, img) => { await png(img).toFile(path.join(imgDir, id + '.' + kind + '.png')); return 'images/' + id + '.' + kind + '.png'; };

  for (const name of names) {
    const id = artifactId(name);
    const row = { name, id, status: 'unchanged', classification: 'GREEN' };
    const hasOld = oldNames.has(name), hasNew = newNames.has(name);
    const isSvg = /\.svg$/i.test(name);
    let oldBytes, newBytes, oldImg, newImg;
    const fail = (status, reason) => { row.status = status; row.classification = 'RED'; row.reason = reason; };

    if (hasOld) {
      oldBytes = fs.readFileSync(resolveSafe(beforeDir, name));
      row.beforeSha256 = hash(oldBytes);
    }
    if (hasNew) {
      newBytes = fs.readFileSync(resolveSafe(afterDir, name));
      row.afterSha256 = hash(newBytes);
    }
    // Every present image is decoded first, even when byte-identical or new: malformed data is RED.
    const decodeErrors = [];
    for (const [side, bytes] of [['before', oldBytes], ['after', newBytes]]) {
      if (!bytes) continue;
      try {
        const img = await decode(bytes, maxPixels);
        if (side === 'before') oldImg = img; else newImg = img;
      } catch (e) { decodeErrors.push(side + ': ' + e.message); }
    }
    if (decodeErrors.length) {
      fail('invalid', 'Unable to decode image (' + decodeErrors.join('; ') + ').');
      if (oldImg) row.gallery = [await preview(id, 'before', oldImg)];
    } else if (!hasNew) {
      fail(hasOld ? 'missing' : 'expected-missing',
        hasOld ? 'Baseline image is missing from regenerated output.' : 'Expected image was not produced by capture.');
      if (oldImg) row.gallery = [await preview(id, 'before', oldImg)];
    } else if (!hasOld) {
      row.status = 'new'; row.classification = 'AMBER';
      row.reason = 'New image requires human review.';
      row.gallery = [await preview(id, 'after', newImg)];
    } else if (row.beforeSha256 === row.afterSha256) {
      row.reason = 'Byte-identical.';
    } else if (oldImg.width !== newImg.width || oldImg.height !== newImg.height) {
      row.status = 'dimensions-changed'; row.classification = 'AMBER';
      row.beforeDimensions = { width: oldImg.width, height: oldImg.height };
      row.afterDimensions = { width: newImg.width, height: newImg.height };
      row.reason = 'Image dimensions changed; review required.';
      row.gallery = [await preview(id, 'before', oldImg), await preview(id, 'after', newImg)];
    } else {
      const { width, height } = oldImg, total = width * height;
      let changed = 0;
      const mask = new Uint8Array(total);
      if (!oldImg.data.equals(newImg.data)) {
        for (let p = 0, o = 0; p < total; p++, o += 4) {
          if (oldImg.data[o] !== newImg.data[o] || oldImg.data[o + 1] !== newImg.data[o + 1] ||
              oldImg.data[o + 2] !== newImg.data[o + 2] || oldImg.data[o + 3] !== newImg.data[o + 3]) {
            mask[p] = 1; changed++;
          }
        }
      }
      if (changed === 0) {
        // Policy: only byte-identical output is GREEN. Re-encoded or metadata-only changes (and SVG
        // source edits, which rendering cannot vouch for) stay AMBER for a human.
        row.status = 'pixel-identical'; row.classification = 'AMBER';
        row.reason = isSvg
          ? 'SVG source changed but renders pixel-identically; review the source.'
          : 'Byte-different but pixel-identical (re-encoding or metadata only); review required.';
      } else {
        const boxes = regions(mask, width, height);
        const heat = Buffer.alloc(total * 4);
        for (let p = 0, o = 0; p < total; p++, o += 4) {
          if (mask[p]) { heat[o] = 255; heat[o + 3] = 255; }
          else {
            heat[o] = newImg.data[o] >> 2; heat[o + 1] = newImg.data[o + 1] >> 2;
            heat[o + 2] = newImg.data[o + 2] >> 2; heat[o + 3] = 255;
          }
        }
        row.status = 'changed'; row.classification = 'AMBER';
        row.width = width; row.height = height; row.changedPixels = changed;
        row.changedRatio = Number((changed / total).toFixed(8));
        row.regions = boxes.slice(0, 100);
        row.reason = 'Pixel change detected. Pixel counts do not establish semantic correctness.';
        row.gallery = [
          await preview(id, 'before', oldImg), await preview(id, 'after', newImg),
          await sharp(heat, { raw: { width, height, channels: 4 } }).png().toFile(path.join(imgDir, id + '.diff.png')).then(() => 'images/' + id + '.diff.png'),
          await sharp(newImg.data, { raw: { width, height, channels: 4 } })
            .composite([{ input: boxSvg(width, height, boxes) }]).png()
            .toFile(path.join(imgDir, id + '.annotated.png')).then(() => 'images/' + id + '.annotated.png'),
        ];
      }
    }
    results.push(row);
  }

  const any = (c) => results.some((r) => r.classification === c);
  const count = (s) => results.filter((r) => r.status === s).length;
  const decision = any('RED') ? 'RED' : (any('AMBER') || results.length === 0) ? 'AMBER' : 'GREEN';
  const baseSha = /^[0-9a-f]{7,64}$/i.test(env.VISUAL_BASE_SHA || '') && !/^0+$/.test(env.VISUAL_BASE_SHA) ? env.VISUAL_BASE_SHA : null;
  const report = {
    schemaVersion: 2, decision,
    policy: 'GREEN: every image decodes and is byte-identical. All other changes, including pixel-identical re-encodes, need review.',
    ...(results.length === 0 ? { note: 'No images found in either tree; nothing was verified.' } : {}),
    generatedAt: new Date().toISOString(),
    provenance: {
      sourceSha: env.GITHUB_SHA || null,
      baseSha,
      workflowRef: env.GITHUB_WORKFLOW_REF || null,
      toolsRef: env.VISUAL_TOOLS_REF || null,
      browser: env.VISUAL_BROWSER || 'not-declared',
      viewport: env.VISUAL_VIEWPORT || 'not-declared',
    },
    summary: {
      images: results.length,
      unchanged: count('unchanged'), pixelIdentical: count('pixel-identical'),
      changed: count('changed'), new: count('new'), dimensionsChanged: count('dimensions-changed'),
      missing: count('missing') + count('expected-missing'), invalid: count('invalid'),
      changedPixels: results.reduce((n, x) => n + (x.changedPixels || 0), 0),
    },
    images: results,
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'index.html'), renderHtml(report));
  return report;
}

function renderHtml(report) {
  const s = report.summary;
  const rows = report.images.map((r) => {
    const imgs = (r.gallery || []).map((src) => {
      const kind = src.split('.').slice(-2, -1)[0];
      return '<figure><img loading="lazy" src="' + esc(src) + '" alt="' + esc(kind) + '"><figcaption>' + esc(kind) + '</figcaption></figure>';
    }).join('');
    const boxes = (r.regions || []).slice(0, 15).map((b) =>
      b.x + ',' + b.y + ' ' + b.width + 'x' + b.height + ' (' + b.pixels + 'px)').join('<br>');
    return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.status) + '</td><td>' + esc(r.classification) +
      '</td><td>' + (r.changedPixels || 0) + '</td><td>' + boxes + '<div class="gallery">' + imgs +
      '</div><small>' + esc(r.reason || '') + '</small></td></tr>';
  }).join('\n');
  return '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'">' +
    '<meta name="viewport" content="width=device-width"><title>Visual review</title>' +
    '<style>body{font:14px system-ui;margin:24px;background:#111;color:#eee}table{border-collapse:collapse;width:100%}' +
    'td,th{border:1px solid #555;padding:8px;vertical-align:top}img{width:100%;height:auto}' +
    '.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}figure{margin:0}small{color:#aaa}</style>' +
    '<h1>Visual review: ' + esc(report.decision) + '</h1><p>' + s.images + ' images: ' + s.unchanged + ' unchanged; ' +
    s.pixelIdentical + ' pixel-identical; ' + s.changed + ' changed; ' + s.new + ' new; ' + s.dimensionsChanged +
    ' resized; ' + s.missing + ' missing; ' + s.invalid + ' invalid; ' + s.changedPixels + ' changed pixels.</p>' +
    (report.note ? '<p>' + esc(report.note) + '</p>' : '') +
    '<table><thead><tr><th>Image</th><th>Status</th><th>Decision</th><th>Changed px</th><th>Regions / gallery</th></tr></thead><tbody>' +
    rows + '</tbody></table></html>';
}

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
}

async function main() {
  const beforeDir = arg('before', ''), afterDir = arg('after', ''), outDir = arg('out', 'visual-review');
  const expect = (arg('expect', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!beforeDir || !afterDir || !fs.existsSync(beforeDir) || !fs.existsSync(afterDir)) {
    console.error('Usage: node visual-diff.mjs --before DIR --after DIR [--out DIR] [--expect a.png,b.png]');
    process.exit(2);
  }
  const report = await compare({ beforeDir, afterDir, outDir, expect });
  console.log(JSON.stringify({ decision: report.decision, summary: report.summary }, null, 2));
  if (report.decision === 'RED') process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
