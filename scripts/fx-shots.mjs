// Dev helper: capture the new effects mid-animation.
// node scripts/fx-shots.mjs <baseUrl> <outDir>
import { chromium } from '@playwright/test';
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: process.env.DARK ? 'dark' : 'light' });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });

async function sq(s, orientation) {
  const box = await page.locator('cg-board').first().boundingBox();
  const f = s.charCodeAt(0) - 97, r = Number(s[1]) - 1;
  const x = orientation === 'white' ? f : 7 - f, y = orientation === 'white' ? 7 - r : r;
  return { x: box.x + (x + 0.5) * (box.width / 8), y: box.y + (y + 0.5) * (box.height / 8) };
}
async function move(from, to, o = 'white') {
  const a = await sq(from, o), b = await sq(to, o);
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
}

// 1. Play with the coach.
await page.goto(`${base}/#/play`);
await page.getByRole('button', { name: 'Start game' }).click();
await page.waitForTimeout(2500);
await move('e2', 'e4');
await page.locator('.coach-verdict').waitFor({ timeout: 30000 });
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/play_coach_1.png` });
console.log('verdict 1:', await page.locator('.coach-verdict').innerText());
await page.waitForTimeout(2500);
await move('g1', 'f3');
await page.waitForFunction(() => document.querySelectorAll('.coach-verdict').length && !document.body.innerText.includes('Rating your move'), null, { timeout: 30000 });
await page.waitForTimeout(150);
await page.screenshot({ path: `${out}/play_coach_2.png` });
console.log('verdict 2:', await page.locator('.coach-verdict').innerText());

// 2. Solve the daily puzzle.
await page.goto(`${base}/#/puzzles?mode=daily`);
await page.getByText(/Lichess puzzle/).waitFor();
const pid = 'li_' + (await page.getByText(/Lichess puzzle/).innerText()).replace('Lichess puzzle', '').trim();
const pz = await page.evaluate(async (id) => {
  const req = indexedDB.open('chesslab');
  const db = await new Promise((res) => (req.onsuccess = () => res(req.result)));
  return new Promise((res) => { const q = db.transaction('puzzles').objectStore('puzzles').get(id); q.onsuccess = () => res(q.result); });
}, pid);
const o = pz.fen.split(' ')[1] === 'w' ? 'white' : 'black';
console.log('puzzle', pid, pz.solution.join(' '));
for (let i = 0; i < pz.solution.length; i += 2) {
  await page.waitForTimeout(900);
  await move(pz.solution[i].slice(0, 2), pz.solution[i].slice(2, 4), o);
  if (i === 0 && pz.solution.length > 2) { await page.waitForTimeout(140); await page.screenshot({ path: `${out}/puzzle_step.png` }); }
}
await page.waitForTimeout(180);
await page.screenshot({ path: `${out}/puzzle_solved.png` });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/puzzle_solved_late.png` });
console.log('xp:', await page.locator('aside').innerText());
await browser.close();
