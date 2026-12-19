// Measures real timings in headless Chrome against the production build.
//   node scripts/perf.mjs <fixturesDir>   (expects the build served at :4173/chesslab/)
import { chromium } from '@playwright/test';
const dir = process.argv[2] ?? 'perf-data';
const base = process.env.BASE ?? 'http://localhost:4173/chesslab/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const results = [];
const time = async (label, fn) => {
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  results.push({ label, ms });
  console.log(`${label}: ${ms} ms`);
};
await page.goto(base + '#/settings');
await page.getByLabel('Other names you appear as in PGN files').fill('me_player');
await page.getByLabel('Other names you appear as in PGN files').blur();
await page.goto(base + '#/library');
await page.getByRole('button', { name: 'Import games' }).first().click();
await time('Import 10,000 games (6.5 MB PGN): parse in worker + write', async () => {
  await page.locator('input[type=file][accept*=pgn]').setInputFiles(`${dir}/games-10k.pgn`);
  await page.getByText(/Imported 10000 new games/).waitFor({ timeout: 600_000 });
});
await page.keyboard.press('Escape');
await time('Re-import the same file (deduplication)', async () => {
  await page.getByRole('button', { name: 'Import games' }).first().click();
  await page.locator('input[type=file][accept*=pgn]').setInputFiles(`${dir}/games-10k.pgn`);
  await page.getByText(/Imported 0 new games; 10000 already in your library/).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
});
await time('Library: open with 10,000 games', async () => {
  await page.goto(base + '#/');
  await page.goto(base + '#/library');
  await page.getByText('10000 games stored in this browser').waitFor();
});
await time('Library: text filter across 10,000 games', async () => {
  await page.getByLabel('Search games').fill('Cleo');
  await page.getByText(/games stored in this browser · \d+ shown/).waitFor();
});
await time('Explorer: start position over 10,000 games', async () => {
  await page.goto(base + '#/explorer');
  await page.getByText(/positions? from your games/).waitFor();
});
await time('Performance page with 10,000 games', async () => {
  await page.goto(base + '#/performance');
  await page.getByText('Results by opening').waitFor();
});
// 100,000 puzzle records written directly into IndexedDB.
await time('Insert 100,000 puzzle records (IndexedDB, batched)', async () => {
  await page.evaluate(async () => {
    const req = indexedDB.open('chesslab');
    const db = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    for (let b = 0; b < 100; b++) {
      await new Promise((res, rej) => {
        const tx = db.transaction('puzzles', 'readwrite');
        const st = tx.objectStore('puzzles');
        for (let i = 0; i < 1000; i++) {
          const n = b * 1000 + i;
          st.put({ id: `perf_${n}`, fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', lastMove: null, solution: ['a1a8'], rating: 600 + (n % 2400), rd: 80, themes: ['mateIn1', n % 2 ? 'backRankMate' : 'endgame'], opening: [], source: 'pack', packId: 'perf', gameId: null, ply: null, createdAt: 0, bookmarked: 0 });
        }
        tx.oncomplete = res;
        tx.onerror = rej;
      });
    }
    db.close();
  });
});
await time('Rated puzzle selection with 100,000 puzzles stored', async () => {
  await page.goto(base + '#/puzzles?mode=rated');
  await page.getByText(/(White|Black) to play/).waitFor({ timeout: 60_000 });
});
await time('Annotated game with 240 nodes and comments: open in analysis', async () => {
  await page.goto(base + '#/analysis');
  await page.getByRole('tab', { name: 'FEN & PGN' }).click();
  await page.getByLabel(/Load a FEN or PGN/).fill((await import('node:fs')).readFileSync(`${dir}/annotated.pgn`, 'utf8'));
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('tab', { name: 'Moves' }).click();
  await page.getByText('sideline').first().waitFor();
});
const nav = await page.evaluate(async () => {
  const est = await navigator.storage.estimate();
  return { usageMB: Math.round((est.usage ?? 0) / 1048576), heapMB: Math.round(((performance).memory?.usedJSHeapSize ?? 0) / 1048576) };
});
console.log('storage used MB', nav.usageMB, 'JS heap MB', nav.heapMB);
console.log(JSON.stringify({ results, ...nav }));
await browser.close();
