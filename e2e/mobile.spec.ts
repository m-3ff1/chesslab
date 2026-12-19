import { expect, test } from '@playwright/test';

test('mobile layout keeps the board on screen with bottom navigation', async ({ page }) => {
  await page.goto('./#/analysis');
  const nav = page.getByRole('navigation', { name: 'Quick' });
  await expect(nav).toBeVisible();
  await page.locator('cg-board').waitFor();
  const board = (await page.locator('cg-board').boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(board.width).toBeLessThanOrEqual(vw);
  expect(board.width).toBeGreaterThan(vw * 0.8);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'Library' }).click();
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
});
