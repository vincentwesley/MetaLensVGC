// v1.23.14: a tab that missed another tab's save (a page brought back by the Back button, a paused phone tab) never wipes
// what the other one saved. Run: npx playwright test e2e/two-tabs.spec.js (cloud: -c playwright.cloud.config.js).
import { test, expect } from '@playwright/test';
const TEAMS = 'metalens.teambuilder.v1', DRAFT = 'metalens.draft.v1';
const team = (id, name, updated = 1) => ({ id, kind: 'team', format: 'M-D', name, sets: [], updated });
/** Opens the Teambuilder in a tab that hears nothing of other tabs' saves. */
async function open(context, seed) {
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript((entries) => {
    addEventListener('storage', (e) => e.stopImmediatePropagation(), true);
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, JSON.stringify(v));
  }, seed);
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.tb-docsel option', { state: 'attached', timeout: 30000 });
  return page;
}
const names = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).docs.map((d) => d.name).sort(), TEAMS);
const elsewhere = (page, key, change) => page.evaluate(([k, fn]) => {
  const v = JSON.parse(localStorage.getItem(k));
  localStorage.setItem(k, JSON.stringify(new Function('v', `${fn}; return v;`)(v)));
}, [key, change]);
const back = (page) => page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

test('teams: a tab that missed another tab\'s save keeps both sides when it saves', async ({ context }) => {
  const page = await open(context, { [TEAMS]: { v: 1, docs: [team('one', 'First team')], current: 'one' } });
  const format = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).docs[0].format, TEAMS);
  await elsewhere(page, TEAMS, `v.docs.push({ id: 'two', kind: 'team', format: '${format}', name: 'Made in the other tab', sets: [], updated: 5 })`);
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Renamed here');
  await page.keyboard.press('Tab');
  await expect.poll(() => names(page)).toEqual(['Made in the other tab', 'Renamed here']);
  await expect(page.locator('.tb-docsel option')).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Renamed here');
  // leaving the page writes nothing older over it either
  await elsewhere(page, TEAMS, `v.docs.push({ id: 'three', kind: 'team', format: '${format}', name: 'Third', sets: [], updated: 6 })`);
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  expect(await names(page)).toEqual(['Made in the other tab', 'Renamed here', 'Third']);
  expect(page.errors).toEqual([]);
});

test('Back brings the page up to date: teams, and the draft board\'s picks', async ({ context }) => {
  const page = await open(context, {
    [TEAMS]: { v: 1, docs: [team('one', 'First team')], current: 'one' },
    [DRAFT]: { v: 1, enabled: true, league: { id: null, name: 'League draft' },
      board: { players: [{ id: 'p1', name: 'Vin' }, { id: 'p2', name: 'Sam' }], me: 'p1', picks: [], roster: 10, budget: 95 },
      history: [], plans: [{ id: 'k1', name: 'Plan A', ids: [] }], activePlan: 'k1', howto: false, wishlist: [], notes: {} },
  });
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  const picks = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).board.picks.map((x) => `${x.p}:${x.e}`), DRAFT);
  const pickFirst = async (who) => {
    await page.locator('.dr-pick').first().click();
    await page.getByRole('menuitem', { name: who }).click();
    await page.waitForTimeout(300);
  };
  await pickFirst(/Vin \(you\)/);
  const [mine] = await picks();
  await elsewhere(page, DRAFT, "v.board.players.push({ id: 'p3', name: 'Added elsewhere' })");
  await elsewhere(page, TEAMS, "v.docs.push({ ...v.docs[0], id: 'two', name: 'Made in the other tab' })");
  await back(page);
  await expect(page.locator('.tb-docsel option')).toHaveCount(2);
  await pickFirst(/Sam/);
  const after = await picks();
  expect(after).toHaveLength(2);
  expect(after).toContain(mine);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).board.players.map((p) => p.name), DRAFT)).toEqual(['Vin', 'Sam', 'Added elsewhere']);
  expect(await names(page)).toEqual(['First team', 'Made in the other tab']);
  expect(page.errors).toEqual([]);
});
