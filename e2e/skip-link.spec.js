// The first Tab stop is the "Skip to main content" link. It stayed a 1px screen-reader-only box when it had the focus, so
// a keyboard user pressed Tab and saw nothing focused; and following it put "#main" in the address, where the whole view
// lives, so it reset every filter and the regulation and left the focus at the top. It now shows while focused and moves
// the focus to the content without touching the address.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/play\.pokemonshowdown\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 204, body: '' }));
});

test('the skip link shows while it has the focus and moves the focus to the main content, keeping the view', async ({ page }) => {
  await page.goto('/#reg=M-C&place=top8');
  await expect(page.locator('html')).not.toHaveAttribute('data-rendering', '');
  const skip = page.locator('a.skip-link');
  expect((await skip.boundingBox()).width).toBeLessThanOrEqual(1); // out of sight until it has the focus
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  const box = await skip.boundingBox();
  expect(box.width).toBeGreaterThan(80);
  expect(box.height).toBeGreaterThan(20);
  // nothing covers it: the sticky header sits under it
  expect(await page.evaluate(() => {
    const e = document.activeElement, r = e.getBoundingClientRect();
    return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })).toBe(true);
  const url = page.url();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  await page.waitForTimeout(500);
  expect(page.url()).toBe(url); // the filters and the regulation stay as they were
});
