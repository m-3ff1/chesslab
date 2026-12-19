import type { Page } from '@playwright/test';

export async function loadSample(page: Page) {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Load the sample workspace' }).click();
  await page.getByText(/Loaded 5 sample games/).waitFor();
}

export async function gameIdByWhite(page: Page, needle: string): Promise<string> {
  return page.evaluate(async (n) => {
    const req = indexedDB.open('chesslab');
    const dbh: IDBDatabase = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    const all: { id: string; white: string }[] = await new Promise((res) => {
      const q = dbh.transaction('games').objectStore('games').getAll();
      q.onsuccess = () => res(q.result);
    });
    dbh.close();
    return all.find((g) => g.white.includes(n))!.id;
  }, needle);
}

/** Drags are flaky across viewports; click-to-move through chessground squares. */
export async function clickMove(page: Page, from: string, to: string, orientation: 'white' | 'black' = 'white') {
  const board = page.locator('cg-board').first();
  await board.waitFor();
  const box = (await board.boundingBox())!;
  const sq = (s: string) => {
    const f = s.charCodeAt(0) - 97;
    const r = Number(s[1]) - 1;
    const x = orientation === 'white' ? f : 7 - f;
    const y = orientation === 'white' ? 7 - r : r;
    return { x: box.x + (x + 0.5) * (box.width / 8), y: box.y + (y + 0.5) * (box.height / 8) };
  };
  const a = sq(from);
  const b = sq(to);
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
}
