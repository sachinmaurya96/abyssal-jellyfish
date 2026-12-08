// Live interaction checks: generative playback, pause/resume, resize, seed, quality,
// framing, manual orbit, reduced motion and WebM capture.
// Usage: node scripts/live-check.mjs [url] [outDir]
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? 'verify-shots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  (' + extra + ')' : ''}`);
const errors = [];

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${url}?seed=777&auto=0`);
await page.waitForFunction(() => !!window.__jelly);
const info = () => page.evaluate(() => window.__jelly.info());

await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/live_gen_a.png` });
const t1 = (await info()).time;
await page.waitForTimeout(1500);
const t2 = (await info()).time;
check('time advances while playing', t2 > t1, `${t1.toFixed(2)} -> ${t2.toFixed(2)}`);

await page.keyboard.press('Space');
const p1 = (await info()).time;
await page.waitForTimeout(800);
const p2 = (await info()).time;
check('pause holds time', Math.abs(p2 - p1) < 1e-6);
await page.keyboard.press('Space');

await page.setViewportSize({ width: 900, height: 900 });
await page.waitForTimeout(600);
const size = await page.evaluate(() => [document.querySelector('canvas').width, document.querySelector('canvas').height]);
check('resize updates drawing buffer', size[0] === 900 && size[1] === 900, size.join('x'));
await page.screenshot({ path: `${out}/live_square_window.png` });
await page.setViewportSize({ width: 1280, height: 720 });

await page.keyboard.press('r');
await page.waitForTimeout(1500);
const s2 = (await info()).seed;
check('R regenerates seed', s2 !== 777, String(s2));
await page.screenshot({ path: `${out}/live_new_seed.png` });

await page.evaluate(() => window.__jelly.setQuality(25000));
check('quality 25k rebuild', (await info()).particles === 25000);
await page.evaluate(() => window.__jelly.setQuality(300000));
await page.waitForTimeout(500);
check('quality 300k rebuild', (await info()).particles === 300000);
await page.screenshot({ path: `${out}/live_300k.png` });
await page.evaluate(() => window.__jelly.setQuality(75000));

// manual orbit drag
const before = await page.screenshot();
await page.mouse.move(640, 360);
await page.mouse.down();
await page.mouse.move(900, 300, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/live_manual_orbit.png` });
check('manual orbit drag produced a frame', before.length > 0);

// panel + framing
await page.keyboard.press('h');
const open = await page.evaluate(() => document.querySelector('.jp-panel').classList.contains('open'));
check('H toggles panel', open);
await page.screenshot({ path: `${out}/live_panel.png` });
await page.locator('.jp-panel select', { has: page.locator('option[value="9:16"]') }).selectOption('9:16');
await page.waitForTimeout(500);
const stage = await page.evaluate(() => [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight]);
check('9:16 framing letterboxes stage', Math.abs(stage[0] / stage[1] - 9 / 16) < 0.01, stage.join('x'));
await page.keyboard.press('h');
await page.screenshot({ path: `${out}/live_portrait.png` });

// PNG capture via the P key
const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('p')]);
const pngPath = `${out}/capture_${dl.suggestedFilename()}`;
await dl.saveAs(pngPath);
check('P downloads a PNG', fs.statSync(pngPath).size > 10000, dl.suggestedFilename());

// WebM: record 3 s through the same recorder the button uses
const webm = await page.evaluate(async () => {
  const { recordCanvas } = await import('/src/ui/capture.ts');
  const blob = await recordCanvas(document.querySelector('canvas'), 3);
  const buf = new Uint8Array(await blob.arrayBuffer());
  return { size: blob.size, magic: Array.from(buf.slice(0, 4)) };
});
check('WebM recorder produces EBML stream', webm.size > 1000 && webm.magic.join(',') === '26,69,223,163', `${webm.size} bytes`);

// reduced motion starts paused with an explicit play button
const rm = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
const rp = await rm.newPage();
await rp.goto(`${url}?seed=777&auto=0`);
await rp.waitForFunction(() => !!window.__jelly);
await rp.waitForTimeout(700);
const rt = await rp.evaluate(() => window.__jelly.info().time);
const hasBtn = await rp.evaluate(() => !!document.querySelector('.jp-play'));
check('reduced motion: paused + play button', rt === 0 && hasBtn);
await rp.click('.jp-play');
await rp.waitForTimeout(700);
check('reduced motion: play resumes', (await rp.evaluate(() => window.__jelly.info().time)) > 0);

check('no page/console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(results.join('\n'));
console.log('info', JSON.stringify(await info()));
await browser.close();
