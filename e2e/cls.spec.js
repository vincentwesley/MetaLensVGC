// Layout shift while the dashboard loads (v1.23.8). The October QA measured CLS ~0.7 on desktop: the filter bar grew
// once the manifest and the sample line landed, and on phones the header wrapped when the mode switch mounted. This
// replays a slow load (each data file held 300 ms) and sums layout-shift entries into CLS session windows.
// v1.23.10: the opt-in retro skin measured up to ~0.8 when its pixel fonts arrived late (they are far wider than the
// plain monospace shown meanwhile); fonts.css adds size-matched fallbacks and main.js waits for the fonts (max 1.5 s).
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/play\.pokemonshowdown\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route(/\/data\/.*\.json/, async (r) => { await new Promise((s) => setTimeout(s, 300)); await r.continue(); });
  // The retro tests hold the self-hosted fonts back as well, like a slow first visit.
  await page.route(/\/fonts\/.*\.woff2/, async (r) => { await new Promise((s) => setTimeout(s, fontDelay)); await r.continue(); });
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ v: e.value, t: e.startTime });
    }).observe({ type: 'layout-shift', buffered: true });
  });
});

let fontDelay = 0; // read when each font is requested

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

for (const [name, viewport] of [['desktop 1366', { width: 1366, height: 900 }], ['desktop 1100', { width: 1100, height: 900 }], ['desktop 900', { width: 900, height: 900 }], ['tablet 768', { width: 768, height: 1000 }], ['phone 390', { width: 390, height: 844 }]]) {
  for (const delay of [400, 1200]) {
    test(`retro skin, fonts ${delay} ms late: CLS < 0.1: ${name}`, async ({ page }) => {
      fontDelay = delay;
      try {
        await page.addInitScript(() => localStorage.setItem('metalens.prefs', JSON.stringify({ skin: 'retro' })));
        await page.setViewportSize(viewport);
        expect(await cls(page)).toBeLessThan(0.1);
      } finally { fontDelay = 0; }
    });
  }
}

// v1.24.0: a link straight to the Teambuilder pushed the Credits card off the phone screen when the tool filled in (0.7),
// and a ranked-source link moved the whole first card.
for (const [name, hash, ready, old] of [
  ['Teambuilder link', '#tool=teambuilder', '.tb .dr-join'],
  ['ranked source link', '#source=ranked', '[data-section="snapshot"] .snapshot__mon'],
  ['data over 10 days old (the notice on top)', '#source=ranked', '[data-section="snapshot"] .snapshot__mon', true],
]) {
  test(`phone, ${name}: CLS < 0.1`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    if (old) await page.route('**/data/manifest.json', async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, json: { ...(await res.json()), generated: '2026-10-01T00:00:00.000Z' } });
    });
    await page.goto(`/${hash}`);
    if (old) await expect(page.locator('#stale-notice')).toBeVisible();
    await page.locator(ready).first().waitFor();
    await expect(page.locator('html')).not.toHaveAttribute('data-rendering', '', { timeout: 15_000 });
    await page.waitForTimeout(800);
    const shifts = await page.evaluate(() => window.__shifts);
    expect(shifts.reduce((a, e) => a + e.v, 0)).toBeLessThan(0.1);
  });
}

test('under a Teambuilder link the dashboard is built only when it is opened', async ({ page }) => {
  await page.goto('/#tool=teambuilder');
  await page.locator('.tb .pl-rows .pl-row').first().waitFor();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-section="countries"] table')).toHaveCount(0);
  await page.locator('#header-mode button', { hasText: 'VGC' }).first().click();
  await page.locator('[data-section="usage"] .card__body .data-table').first().waitFor();
  await expect(page.locator('html')).not.toHaveAttribute('data-rendering', '', { timeout: 30_000 });
  await expect(page.locator('[data-section="countries"] table')).toHaveCount(1);
});

test('the first card has its title and hint before any script has run', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto('/');
  await expect(page.locator('[data-section="snapshot"] h3')).toHaveText('Meta Snapshot');
  await expect(page.locator('[data-section="snapshot"] .click-hint')).toBeVisible();
  await page.close();
});

test('retro fallbacks are size-matched to the pixel fonts', async ({ page }) => {
  await page.goto('/');
  const widths = await page.evaluate(async () => {
    // The fallbacks use local() fonts; on a machine with none of them the faces fail to load and there is nothing to check.
    const faces = [...document.fonts].filter((f) => / Fallback$/.test(f.family) && f.weight === '400');
    const ok = (await Promise.allSettled(faces.map((f) => f.load()))).every((r) => r.status === 'fulfilled');
    if (!ok || faces.length !== 3) return null;
    const s = 'Tournaments 1,626 teams REG RATING';
    const w = (fam) => { const el = document.createElement('span'); el.textContent = s; el.style.cssText = `font: 400 20px ${fam}; position: absolute; white-space: nowrap`; document.body.append(el); const x = el.getBoundingClientRect().width; el.remove(); return x; };
    return { press: w("'Press Start 2P Fallback', monospace"), silk: w("'Silkscreen Fallback', monospace"), vt: w("'VT323 Fallback', monospace") };
  });
  test.skip(!widths, 'none of the local monospace fonts the fallbacks use is installed here');
  const per = (x) => x / 34 / 20; // em per letter (34 letters at 20 px, where the pixel grid rounds little)
  expect(per(widths.press)).toBeGreaterThan(0.95);
  expect(per(widths.press)).toBeLessThan(1.05);
  expect(per(widths.silk)).toBeGreaterThan(0.66);
  expect(per(widths.silk)).toBeLessThan(0.73);
  expect(per(widths.vt)).toBeGreaterThan(0.37);
  expect(per(widths.vt)).toBeLessThan(0.43);
});

test('nothing stays hidden once the filter bar is built', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await expect(page.locator('#secnav')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-fb-pending', '');
  await expect(page.locator('.modeswitch button')).toHaveCount(3);
  await expect(page.locator('.filterbar__sizer')).toHaveCount(0, { timeout: 15_000 });
});
