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
  await page.evaluate(() => { window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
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
  // v1.23.18: room comes back (say, freed in another tab) and the page is closed with no new change: that last save
  // is tried again, so the board on the page is what the next visit opens.
  await page.evaluate(() => { Storage.prototype.setItem = window.__realSet; window.dispatchEvent(new Event('pagehide')); });
  expect(JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY)).plans[0].name).toBe('Third file');
  expect(errors).toEqual([]);
});

// v1.23.11: the first save asks the browser to keep the site's data (navigator.storage.persist), once, with nothing shown.
test('first save asks the browser to keep saved data, once, and shows nothing', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript(() => {
    window.__persistCalls = 0;
    const fake = { persisted: async () => false, persist: async () => { window.__persistCalls++; return false; },
      estimate: async () => ({ usage: 0, quota: 1e9 }) };
    Object.defineProperty(navigator, 'storage', { value: fake, configurable: true });
  });
  await page.addInitScript(([KEY]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(KEY, JSON.stringify({ v: 1, enabled: true, league: { id: null, name: 'League draft' },
      board: { players: [{ id: 'p1', name: 'Vin' }, { id: 'p2', name: 'Sam' }], me: 'p1', picks: [], roster: 10, budget: 95 },
      history: [], plans: [], activePlan: null, howto: false, wishlist: [], notes: {}, order: { snake: false, offset: 1 } }));
  }, [KEY]);
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await page.getByRole('button', { name: 'More ⋯' }).click();
  await page.getByText('Back up or restore').click();
  const file = { kind: 'metalens-draft-backup', v: 1, saved: '2026-12-01T00:00:00Z',
    board: { players: [{ id: 'z1', name: 'Other' }], me: 'z1', picks: [], roster: 10, budget: 95 },
    plans: [], activePlan: null, wishlist: [], notes: {}, order: { snake: true, offset: 0 } };
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__persistCalls)).toBeGreaterThan(0);
  const calls = await page.evaluate(() => window.__persistCalls);
  expect(calls).toBeLessThanOrEqual(2); // at most one per saver (teams + board)
  const note = await page.evaluate(() => JSON.parse(localStorage.getItem('metalens.persist.v1')));
  expect(note.granted).toBe(false);
  expect(typeof note.asked).toBe('number');
  // saving itself still worked, and no message about it was shown
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved.board.players[0].name).toBe('Other');
  expect(before).not.toBe(JSON.stringify(saved));
  await expect(page.locator('.toast--error')).toHaveCount(0);
  // a reload within 30 days does not ask again
  await page.reload();
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__persistCalls)).toBe(0);
  expect(errors).toEqual([]);
});
