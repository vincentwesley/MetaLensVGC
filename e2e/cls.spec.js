// Layout shift while the dashboard loads (v1.23.8). The October QA measured CLS ~0.7 on desktop: the filter bar grew
// once the manifest and the sample line landed, and on phones the header wrapped when the mode switch mounted. This
// replays a slow load (each data file held 300 ms) and sums layout-shift entries into CLS session windows.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/play\.pokemonshowdown\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route(/\/data\/.*\.json/, async (r) => { await new Promise((s) => setTimeout(s, 300)); await r.continue(); });
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ v: e.value, t: e.startTime });
    }).observe({ type: 'layout-shift', buffered: true });
  });
});

async function cls(page) {
  await page.goto('/');
  await page.locator('[data-section="usage"] .card__body .data-table').first().waitFor();
  await expect(page.locator('html')).not.toHaveAttribute('data-rendering', '', { timeout: 15_000 });
  await page.waitForTimeout(500);
  const shifts = await page.evaluate(() => window.__shifts);
  let best = 0; let cur = 0; let start = -1; let last = -1; // session windows: gap < 1 s, window < 5 s
  for (const e of shifts) {
    if (start < 0 || e.t - last > 1000 || e.t - start > 5000) { cur = 0; start = e.t; }
    cur += e.v; last = e.t; best = Math.max(best, cur);
  }
  return best;
}

for (const [name, viewport] of [['desktop 1366', { width: 1366, height: 900 }], ['desktop 1100', { width: 1100, height: 900 }], ['tablet 768', { width: 768, height: 1000 }], ['phone 390', { width: 390, height: 844 }]]) {
  test(`loading shifts the page little (CLS < 0.1): ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    expect(await cls(page)).toBeLessThan(0.1);
  });
}

test('nothing stays hidden once the filter bar is built', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await expect(page.locator('#secnav')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-fb-pending', '');
  await expect(page.locator('.modeswitch button')).toHaveCount(3);
  await expect(page.locator('.filterbar__sizer')).toHaveCount(0, { timeout: 15_000 });
});
