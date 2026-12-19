// Captures README screenshots from the production build.
//   node scripts/screenshots.mjs  (build served at :4173/chesslab/)
import { chromium } from '@playwright/test';
const base = process.env.BASE ?? 'http://localhost:4173/chesslab/';
const out = 'docs/screenshots';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
async function session(colorScheme, viewport, fn) {
  const ctx = await browser.newContext({ viewport, colorScheme, deviceScaleFactor: viewport.width < 600 ? 2 : 1 });
  const page = await ctx.newPage();
  await page.goto(base + '#/settings');
  await page.getByLabel('Other names you appear as in PGN files').fill('Paul Morphy, Robert James Fischer, Adolf Anderssen');
  await page.getByLabel('Other names you appear as in PGN files').blur();
  await page.getByRole('button', { name: 'Load the sample workspace' }).click();
  await page.getByText(/Loaded 5 sample games/).waitFor();
  await page.getByText(/Loaded 5 sample games/).waitFor({ state: 'detached', timeout: 10000 });
  await fn(page);
  await ctx.close();
}
const idOf = (page, n) => page.evaluate(async (needle) => {
  const r = indexedDB.open('chesslab');
  const db = await new Promise((res) => (r.onsuccess = () => res(r.result)));
  const all = await new Promise((res) => { const q = db.transaction('games').objectStore('games').getAll(); q.onsuccess = () => res(q.result); });
  return all.find((g) => g.white.includes(needle)).id;
}, n);
await session('light', { width: 1440, height: 900 }, async (page) => {
  const id = await idOf(page, 'Morphy');
  await page.goto(base + `#/review/${id}`);
  await page.getByRole('button', { name: 'Review this game' }).click();
  await page.getByRole('tab', { name: 'Summary' }).waitFor({ timeout: 300000 });
  await page.goto(base + `#/review/${id}?ply=19`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/review.png` });
  await page.getByRole('button', { name: 'Train these mistakes' }).click();
  await page.waitForTimeout(5000);
  await page.goto(base + `#/analysis?game=${id}&ply=24`);
  await page.getByText(/depth (1[6-9]|2\d)/).waitFor({ timeout: 60000 });
  await page.screenshot({ path: `${out}/analysis.png` });
  await page.goto(base + '#/training');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/training.png` });
  await page.goto(base + '#/endgames?id=lucena');
  await page.waitForTimeout(800);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/endgames.png` });
  await page.goto(base + '#/');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/today.png` });
});
await session('dark', { width: 1440, height: 900 }, async (page) => {
  await page.goto(base + '#/puzzles?mode=daily');
  await page.getByText(/(White|Black) to play/).waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/puzzles-dark.png` });
  await page.goto(base + '#/library');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${out}/library-dark.png` });
});
await session('light', { width: 390, height: 844 }, async (page) => {
  await page.goto(base + '#/analysis?fen=' + encodeURIComponent('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'));
  await page.getByText(/WASM · depth \d+/).first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/mobile-analysis.png` });
});
await browser.close();
console.log('done');
