// Quick smoke test: open the app, capture console errors and a screenshot.
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? 'smoke.png';
(async () => {
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForSelector('[data-testid=badge432]', { timeout: 20000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
console.log(JSON.stringify({ errors, title: await page.title() }, null, 1));
await browser.close();
})();
