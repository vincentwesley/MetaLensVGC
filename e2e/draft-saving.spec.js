// v1.23.5: undoing a restored backup brings everything back; a full or nearly full browser storage warns, keeps the
// old save and offers the board as a file. Run: npx playwright test e2e/draft-saving.spec.js (cloud: -c playwright.cloud.config.js).
import { test, expect } from '@playwright/test';
const KEY = 'metalens.draft.v1';
test('draft board: undoing a restore brings plans and order back; full storage warns and offers a backup file', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript(([KEY]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(KEY, JSON.stringify({ v: 1, enabled: true, league: { id: null, name: 'League draft' },
      board: { players: [{ id: 'p1', name: 'Vin' }, { id: 'p2', name: 'Sam' }], me: 'p1', picks: [], roster: 10, budget: 95 },
      history: [], plans: [{ id: 'k1', name: 'Keep me', ids: [] }, { id: 'k2', name: 'Second', ids: [] }], activePlan: 'k2',
      howto: false, wishlist: [], notes: {}, order: { snake: false, offset: 1 } }));
  }, [KEY]);
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  await page.getByRole('button', { name: 'More ⋯' }).click();
  await page.getByText('Back up or restore').click();
  const file = { kind: 'metalens-draft-backup', v: 1, saved: '2026-12-01T00:00:00Z',
    board: { players: [{ id: 'z1', name: 'Other' }], me: 'z1', picks: [], roster: 10, budget: 95 },
    plans: [{ id: 'f1', name: 'From file', ids: [] }], activePlan: 'f1', wishlist: [], notes: {}, order: { snake: true, offset: 0 } };
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByText(/Undo brings back this board with its plans, wishlist and notes/)).toBeVisible();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.waitForTimeout(400);
  let saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved.plans.map((p) => p.name)).toEqual(['From file']);
  expect(saved.board.players[0].name).toBe('Other');
  await page.locator('.toast').filter({ hasText: 'Restored a backup' }).getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(400);
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved.plans.map((p) => p.name)).toEqual(['Keep me', 'Second']);
  expect(saved.activePlan).toBe('k2');
  expect(saved.order).toEqual({ snake: false, offset: 1 });
  expect(saved.board.players.map((p) => p.name)).toEqual(['Vin', 'Sam']);
  // reload: the undone state is what loads
  await page.reload();
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved.plans.map((p) => p.name)).toEqual(['Keep me', 'Second']);
  // almost full: a big unrelated key, then a save -> one lasting warning with Download backup
  await page.evaluate(() => localStorage.setItem('zz-filler', 'x'.repeat(3_600_000)));
  const doRestore = async (name) => {
    await page.getByRole('button', { name: 'More ⋯' }).click();
    await page.getByText('Back up or restore').click();
    const f2 = { ...file, plans: [{ id: 'f9', name, ids: [] }] };
    await page.locator('dialog input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(f2)) });
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.waitForTimeout(400);
  };
  await doRestore('Second file');
  const near = page.locator('.toast--error').filter({ hasText: 'almost full' });
  await expect(near).toHaveCount(1);
  await expect(near.getByRole('button', { name: 'Download backup' })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('zz-filler'));
  // full: saves fail -> a lasting error, nothing saved before is lost, Download backup gives the board as a file
  const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await page.evaluate(() => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
  await doRestore('Third file');
  const err = page.locator('.toast--error').filter({ hasText: 'Could not save the draft board' });
  await expect(err).toHaveCount(1);
  await page.waitForTimeout(5000);
  await expect(err).toHaveCount(1); // still up after the old 4 s
  const dl = page.waitForEvent('download');
  await err.getByRole('button', { name: 'Download backup' }).click();
  const d = await dl;
  const text = await (await d.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(JSON.parse(text).plans[0].name).toBe('Third file');
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(before);
  expect(errors).toEqual([]);
});
