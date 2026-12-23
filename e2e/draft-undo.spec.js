// v1.23.13: a toast's Undo takes back the change it reports, never a later one. Run: npx playwright test e2e/draft-undo.spec.js
import { test, expect } from '@playwright/test';
const DRAFT = 'metalens.draft.v1';

test('draft board: Undo on an older pick toast never takes back the newer pick', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript(([KEY]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(KEY, JSON.stringify({ v: 1, enabled: true, league: { id: null, name: 'League draft' },
      board: { players: [{ id: 'p1', name: 'Vin' }, { id: 'p2', name: 'Sam' }], me: 'p1', picks: [], roster: 10, budget: 95 },
      history: [], plans: [{ id: 'k1', name: 'Plan A', ids: [] }], activePlan: 'k1', howto: false, wishlist: [], notes: {} }));
  }, [DRAFT]);
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  const picks = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).board.picks.map((x) => x.e), DRAFT);
  const pickFirstOpen = async () => {
    const b = page.locator('.dr-pick').first();
    await b.click();
    await page.getByRole('menuitem', { name: /Vin \(you\)/ }).click();
    await page.waitForTimeout(300);
  };
  await pickFirstOpen();
  const [first] = await picks();
  await pickFirstOpen();
  const both = await picks();
  expect(both.length).toBe(2);
  const second = both[1];
  const toasts = page.locator('.toast').filter({ has: page.getByRole('button', { name: 'Undo' }) });
  await expect(toasts).toHaveCount(2);
  // the older toast's Undo: nothing changes, and it says why
  await toasts.nth(0).getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  expect(await picks()).toEqual([first, second]);
  await expect(page.locator('.toast--error').filter({ hasText: 'the board has changed since' })).toHaveCount(1);
  // the newest toast's Undo takes back the newest pick only
  await page.locator('.toast').filter({ has: page.getByRole('button', { name: 'Undo' }) }).last().getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(300);
  expect(await picks()).toEqual([first]);
  // the board's own Undo still steps back one change at a time
  await page.locator('.dr-strip__acts').getByRole('button', { name: 'Undo', exact: true }).click();
  await page.waitForTimeout(300);
  expect(await picks()).toEqual([]);
  expect(errors).toEqual([]);
});

