// Renders a spot's compose.html frame by frame (every frame is a pure
// function of time: window.render(t)). capture.json and spot.json are
// injected as window.PROMO / window.SPOT (into every frame, so a vertical
// spot's embedded landscape composition sees them too) so the page never
// fetches file://.
//
// Usage (inside the promo image): node render.js <spot> [times]
//   times: optional comma list, e.g. "1.8,2.6" → stills only
const { chromium } = require('playwright');
const fs = require('fs');
const { pathToFileURL } = require('url');
const loadSpot = require('./spot-config');

const spot = process.argv[2];
const stills = process.argv[3];
const WORK = `/out/${spot}`;

(async () => {
    const promo = JSON.parse(fs.readFileSync('/out/capture/capture.json', 'utf8'));
    const spotCfg = loadSpot('/repo/promo', spot);
    const width = spotCfg.width ?? 1920, height = spotCfg.height ?? 1080;
    const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('console', (m) => console.log('[page]', m.text()));
    page.on('pageerror', (e) => {
        console.error('[page error]', e.message);
        process.exit(1);
    });
    await page.addInitScript(([p, s]) => { window.PROMO = p; window.SPOT = s; }, [promo, spotCfg]);
    // nosemgrep: javascript.playwright.security.audit.playwright-goto-injection.playwright-goto-injection -- always the local compose.html this script just wrote under /out, never a remote URL
    await page.goto(pathToFileURL(`${WORK}/compose.html`).href);
    await page.evaluate(() => window.ready);
    const { duration, fps } = spotCfg;

    const times = stills
        ? stills.split(',').map(Number)
        : Array.from({ length: Math.round(fps * duration) }, (_, i) => i / fps);
    const dir = stills ? `${WORK}/stills` : `${WORK}/frames`;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < times.length; i++) {
        await page.evaluate((t) => window.render(t), times[i]);
        const name = stills ? `t${times[i].toFixed(2)}.png` : `f${String(i).padStart(4, '0')}.png`;
        await page.screenshot({ path: `${dir}/${name}` });
        if (!stills && i % 90 === 0) console.log(`render: frame ${i}/${times.length}`);
    }
    await browser.close();
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
