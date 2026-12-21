// Dev helper: solve puzzles in the feed and capture the effects. node scripts/fx-feed.mjs <baseUrl> <outDir>
import { chromium } from '@playwright/test';
const [base, out] = process.argv.slice(2);
const [w, h] = (process.env.SIZE ?? '1440x900').split('x').map(Number);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: w < 600, isMobile: w < 600 });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`${base}/#/puzzles`);
await page.getByText('Find the best move').first().waitFor({ timeout: 30000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/feed_start.png` });
const tag = process.env.TAG ?? '';
async function solveCurrent(shot) {
  const sec = page.locator('section').filter({ has: page.locator('.cl-board') }).filter({ hasText: 'Find the best move' }).first();
  const id = await sec.getAttribute('data-puzzle-id');
  const pz = await page.evaluate(async (pid) => {
    const req = indexedDB.open('chesslab');
    const db = await new Promise((res) => (req.onsuccess = () => res(req.result)));
    return new Promise((res) => { const q = db.transaction('puzzles').objectStore('puzzles').get(pid); q.onsuccess = () => res(q.result); });
  }, id);
  const o = pz.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  for (let i = 0; i < pz.solution.length; i += 2) {
    const box = await sec.locator('cg-board').boundingBox();
    const sq = (s) => { const f = s.charCodeAt(0) - 97, r = Number(s[1]) - 1; const x = o === 'white' ? f : 7 - f, y = o === 'white' ? 7 - r : r; return { x: box.x + (x + .5) * box.width / 8, y: box.y + (y + .5) * box.height / 8 }; };
    const a = sq(pz.solution[i].slice(0, 2)), b = sq(pz.solution[i].slice(2, 4));
    await page.mouse.click(a.x, a.y); await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(i + 2 >= pz.solution.length ? 0 : 700);
  }
  if (shot) {
    let t = 0;
    for (const at of (process.env.SHOTS ?? '0').split(',').map(Number)) {
      await page.waitForTimeout(Math.max(0, at - t));
      t = at;
      await page.screenshot({ path: `${out}/${shot}_${at}.png` });
    }
  }
  await page.waitForTimeout(Number(process.env.AFTER ?? 3800));
}
const count = Number(process.env.SOLVES ?? 2);
for (let k = 0; k < count; k++) await solveCurrent(k === count - 1 ? `feed_solved${tag}` : null);
await page.screenshot({ path: `${out}/feed_next${tag}.png` });
console.log(await page.locator('.feed').innerText().then((t) => t.slice(0, 120).replace(/\n/g, ' | ')));
await browser.close();
