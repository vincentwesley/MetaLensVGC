import { test, expect } from '@playwright/test';

if (process.env.E2E_OFFLINE) {
  test.beforeEach(async ({ page }) => {
    await page.route(/play\.pokemonshowdown\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  });
}

for (const [reg, hash] of [['ND', '#reg=ND']]) {
  test(`threats renders rows and a click adds one species chip (${reg})`, async ({ page }) => {
    await page.goto(`/${hash}`);
    const rows = page.locator('[data-section="threats"] .threats__row');
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });
    expect(await rows.count()).toBeGreaterThan(0);
    expect(await page.locator('[data-section="threats"]').innerText()).not.toContain('NaN');
    await rows.first().click();
    await expect(page.locator('#chips .chip')).toHaveCount(1);
  });
}

// Smogon's doubles files have no checks and counters: the section is hidden there, never an empty "no data yet".
for (const hash of ['#reg=M-C&source=ladder', '#reg=NDD']) {
  test(`threats is hidden where Smogon publishes no counters (${hash})`, async ({ page }) => {
    await page.goto(`/${hash}`);
    await expect(page.locator('[data-section="usage"] tbody tr').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-section="threats"]')).toBeHidden();
    await expect(page.locator('#secnav a[data-jump="threats"]')).toBeHidden();
  });
}
