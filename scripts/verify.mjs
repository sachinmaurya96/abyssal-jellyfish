// Headless visual verification: console errors + deterministic frames + live run.
// Usage: node scripts/verify.mjs [url] [outDir]
// Requires the `playwright` package (npm i -D playwright && npx playwright install chromium).
import { chromium } from 'playwright';
import fs from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? 'verify-shots';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

const seed = process.env.SEED ?? '12345';
const quality = process.env.QUALITY ?? '75000';
await page.goto(`${url}?seed=${seed}&auto=0&loop=1&quality=${quality}`, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__jelly, null, { timeout: 30000 });

const save = async (name, dataUrl) => fs.writeFileSync(`${out}/${name}.png`, Buffer.from(dataUrl.split(',')[1], 'base64'));
await page.evaluate(() => window.__jelly.setPlaying(false));
const times = (process.env.TIMES ?? '0,5,10,20,29.99').split(',').map(Number);
for (const t of times) {
  const d = await page.evaluate((t) => window.__jelly.renderFrame(t, 1280, 720), t);
  await save(`loop_t${String(t).replace('.', '_')}`, d);
}
console.log('info', JSON.stringify(await page.evaluate(() => window.__jelly.info())));
console.log(logs.filter((l) => !l.includes('[vite]')).join('\n') || 'no console output');
await browser.close();
