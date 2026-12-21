// Dev helper: play the Scholar's mate finish from a set position to see the "great move" and victory effects.
import { chromium } from '@playwright/test';
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const [vw, vh] = (process.env.SIZE ?? '1440x900').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh }, colorScheme: process.env.DARK ? 'dark' : 'light' });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const fen = process.env.FEN ?? 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const [from, to] = (process.env.MOVE ?? 'h5f7').match(/../g);
if (process.env.PRE_XP) {
  await page.goto(`${base}/#/settings`);
  await page.waitForTimeout(1500);
  await page.evaluate(async ([xp, nDays]) => {
    const req = indexedDB.open('chesslab');
    const db = await new Promise((res) => (req.onsuccess = () => res(req.result)));
    await new Promise((res) => { const t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put({ key: 'progress', value: { version: 1, xp, days: Object.fromEntries(Array.from({ length: nDays }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 1 - i); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 30]; })), bestCombo: 3, bestPuzzleStreak: 0 } }); t.oncomplete = res; });
    db.close();
  }, [Number(process.env.PRE_XP), Number(process.env.DAYS ?? 2)]);
}
await page.goto(`${base}/#/play?fen=${encodeURIComponent(fen)}`);
await page.reload();
await page.getByRole('button', { name: 'Start game' }).click();
await page.waitForTimeout(2500);
const box = await page.locator('cg-board').first().boundingBox();
const sq = (s) => ({ x: box.x + (s.charCodeAt(0) - 97 + 0.5) * (box.width / 8), y: box.y + (8 - Number(s[1]) + 0.5) * (box.height / 8) });
await page.mouse.click(sq(from).x, sq(from).y);
await page.mouse.click(sq(to).x, sq(to).y);
await page.locator('.coach-verdict').waitFor({ timeout: 30000 });
await page.waitForTimeout(Number(process.env.WAIT ?? 150));
await page.screenshot({ path: `${out}/great.png` });
console.log(await page.locator('.coach-verdict').innerText());
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/great_after.png` });
await browser.close();
