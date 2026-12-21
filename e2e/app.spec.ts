import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { clickMove, gameIdByWhite, loadSample } from './helpers';

test.describe.configure({ mode: 'serial' });

test('a new user sees onboarding, not invented statistics', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /Your games, your training/ })).toBeVisible();
  await expect(page.getByText('Practice streak')).toHaveCount(0);
});

test('sample workspace, library and subpath assets', async ({ page }) => {
  await loadSample(page);
  await page.goto('./#/library');
  await expect(page.getByText('5 games stored in this browser')).toBeVisible();
  await expect(page.getByText('Robert James Fischer')).toBeVisible();
});

test('analysis runs Stockfish from the subpath and shows evaluations', async ({ page }) => {
  await page.goto('./#/analysis');
  await expect(page.getByText(/Stockfish 19 Lite WASM · depth \d+/)).toBeVisible({ timeout: 60_000 });
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('.notation button', { hasText: 'e4' })).toBeVisible();
  await expect(page.getByText(/King's Pawn Game|Starting position/)).toBeVisible();
  await page.getByRole('button', { name: 'Save analysis' }).click();
  await expect(page.getByText('Analysis saved.')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'FEN & PGN' }).click();
  await expect(page.getByRole('button', { name: 'Untitled analysis', exact: true })).toBeVisible();
});

test('play a move against the computer and get a reply', async ({ page }) => {
  await page.goto('./#/play');
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('.notation button')).toHaveCount(2, { timeout: 30_000 });
  await page.reload();
  await expect(page.getByText(/You have an unfinished game/)).toBeVisible();
});

test('review a game end to end and create exercises', async ({ page }) => {
  await loadSample(page);
  await page.getByLabel('Game review strength').selectOption('fast');
  const id = await gameIdByWhite(page, 'Reti');
  await page.goto(`./#/review/${id}`);
  await page.getByRole('button', { name: 'Review this game' }).click();
  await page.getByRole('tab', { name: 'Summary' }).click({ timeout: 120_000 });
  await expect(page.getByText('Avg. centipawn loss')).toBeVisible();
  await expect(page.locator('td.text-md').first()).toHaveText(/\d+\.\d/);
  await page.getByRole('button', { name: 'Train these mistakes' }).click();
  await expect(page.getByText(/exercise|already in your training/)).toBeVisible();
});

test('daily puzzle loads deterministically', async ({ page }) => {
  await page.goto('./#/puzzles?mode=daily');
  await expect(page.getByText(/Daily puzzle for \d{4}-\d{2}-\d{2}/)).toBeVisible();
  await expect(page.getByText(/(White|Black) to play/)).toBeVisible();
  const first = await page.getByText(/Lichess puzzle/).textContent();
  await page.reload();
  await expect(page.getByText(/Lichess puzzle/)).toHaveText(first!);
});

test('the live coach rates a move against the computer and XP is earned', async ({ page }) => {
  await page.goto('./#/play');
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('.coach-verdict')).toContainText('Book move', { timeout: 60_000 });
  await expect(page.getByText('1 of 100 XP today')).toBeVisible();
  // A one-move win from a set position is graded "great" (the only good move).
  await page.goto('./#/play?fen=' + encodeURIComponent('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'));
  await page.reload();
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'h5', 'f7');
  await expect(page.locator('.coach-verdict')).toContainText('Great move', { timeout: 60_000 });
  await expect(page.getByText('You won')).toBeVisible();
});

test('solving the daily puzzle celebrates and awards XP', async ({ page }) => {
  await page.goto('./#/puzzles?mode=daily');
  const label = (await page.getByText(/Lichess puzzle/).textContent())!;
  const id = 'li_' + label.replace('Lichess puzzle', '').trim();
  const pz = await page.evaluate(async (pid) => {
    const req = indexedDB.open('chesslab');
    const dbh: IDBDatabase = await new Promise((res) => (req.onsuccess = () => res(req.result)));
    return new Promise<{ fen: string; solution: string[] }>((res) => {
      const q = dbh.transaction('puzzles').objectStore('puzzles').get(pid);
      q.onsuccess = () => res(q.result);
    });
  }, id);
  const o = pz.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  for (let i = 0; i < pz.solution.length; i += 2) {
    await expect(page.getByText(/(White|Black) to play/)).toBeVisible();
    await page.waitForTimeout(500);
    await clickMove(page, pz.solution[i]!.slice(0, 2), pz.solution[i]!.slice(2, 4), o);
  }
  await expect(page.getByText('Solved', { exact: true })).toBeVisible();
  await expect(page.getByText(/32 of 100 XP today/)).toBeVisible();
});

test('the puzzle feed solves, shows the result card, counts XP and moves on', async ({ page }) => {
  await page.goto('./#/puzzles');
  const card = page.locator('section[data-puzzle-id]').filter({ hasText: 'Find the best move' }).first();
  await expect(card).toBeVisible({ timeout: 30_000 });
  const id = (await card.getAttribute('data-puzzle-id'))!;
  const pz = await page.evaluate(async (pid) => {
    const req = indexedDB.open('chesslab');
    const dbh: IDBDatabase = await new Promise((res) => (req.onsuccess = () => res(req.result)));
    return new Promise<{ fen: string; solution: string[] }>((res) => {
      const q = dbh.transaction('puzzles').objectStore('puzzles').get(pid);
      q.onsuccess = () => res(q.result);
    });
  }, id);
  const o = pz.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  for (let i = 0; i < pz.solution.length; i += 2) {
    await page.waitForTimeout(500);
    await clickMove(page, pz.solution[i]!.slice(0, 2), pz.solution[i]!.slice(2, 4), o);
  }
  const result = page.locator(`section[data-puzzle-id="${id}"] .result-card`);
  await expect(result).toContainText(/Perfect!|Nice!|Solved/);
  await expect(result).toContainText('= +12 XP');
  await expect(page.getByText('1 solved')).toBeVisible();
  await expect(page.locator('.feed').getByText('+12 XP', { exact: true })).toBeVisible();
  // Auto-next scrolls to a different puzzle.
  await expect(page.locator('section[data-puzzle-id]').filter({ hasText: 'Find the best move' }).first()).not.toHaveAttribute('data-puzzle-id', id, { timeout: 10_000 });
});

test('repertoire lines persist and become practice cards', async ({ page }) => {
  await page.goto('./#/repertoire');
  await page.getByRole('button', { name: 'New repertoire' }).first().click();
  await page.getByLabel('Name').fill('Test QG');
  await page.getByRole('button', { name: 'Create' }).click();
  await clickMove(page, 'd2', 'd4');
  await clickMove(page, 'd7', 'd5');
  await clickMove(page, 'c2', 'c4');
  await expect(page.getByText('Saved')).toBeVisible();
  await page.waitForTimeout(1200);
  await page.goto('./#/repertoire');
  await expect(page.getByRole('link', { name: 'Test QG' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Practise 2 due/ })).toBeVisible();
});

test('study notes render Markdown without executing HTML', async ({ page }) => {
  await page.goto('./#/studies');
  await page.getByRole('button', { name: 'New study' }).first().click();
  await page.getByLabel('Name').fill('Safety check');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Edit notes' }).click();
  await page.getByLabel('Chapter notes in Markdown').fill('# Heading\n\n<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>\n\n[bad](javascript:alert(1)) [good](https://example.org)');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('heading', { name: 'Heading' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await expect(page.locator('.prose-note a', { hasText: 'bad' })).toHaveCount(0);
  await expect(page.locator('.prose-note a', { hasText: 'good' })).toHaveAttribute('rel', /noopener/);
});

test('backup, wipe and restore the workspace', async ({ page }) => {
  await loadSample(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download full backup' }).click();
  const file = await (await download).path();
  expect(readFileSync(file!).subarray(0, 2).toString()).toBe('PK');
  await page.getByRole('button', { name: 'Delete all ChessLab data…' }).click();
  await page.getByLabel('Type delete to confirm').fill('delete');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.waitForLoadState('load');
  await page.goto('./#/library');
  await expect(page.getByText('Your library is empty')).toBeVisible();
  await page.goto('./#/settings');
  await page.locator('input[type=file][accept*=zip]').setInputFiles(file!);
  await expect(page.getByText('How to apply')).toBeVisible();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.waitForTimeout(2500);
  await page.goto('./#/library');
  await expect(page.getByText('5 games stored in this browser')).toBeVisible();
});

test('works offline after the service worker installs', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.goto('./#/analysis');
  await page.reload();
  await expect(page.getByText('Offline')).toBeVisible();
  await expect(page.getByText(/Stockfish 19 Lite WASM · depth \d+/)).toBeVisible({ timeout: 60_000 });
  await context.setOffline(false);
});
