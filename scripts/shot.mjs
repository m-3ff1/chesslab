// Dev helper: screenshot routes of a running server.
// node scripts/shot.mjs <baseUrl> <outDir> <route[@WxH][#wait]>...
import { chromium } from '@playwright/test';
const [base, out, ...routes] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const spec of routes) {
  const [routeSize, wait] = spec.split('#');
  const [route, size] = routeSize.split('@');
  const [w, h] = (size ?? '1440x900').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: process.env.DARK ? 'dark' : 'light' });
  page.on('pageerror', (e) => console.log('PAGEERROR', route, e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', route, m.text()); });
  await page.goto(`${base}/#${route}`);
  await page.waitForTimeout(Number(wait ?? 2500));
  const name = (route.replace(/[^a-z0-9]+/gi, '_') || 'root') + `_${w}`;
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
  await page.close();
}
await browser.close();
