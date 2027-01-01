// v1.23.15: the Teambuilder and the draft board on a 375 px phone: nothing sticks out, every button can be hit with a finger,
// and the saved team and board come back exactly after a reload.
import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
const TEAMS = 'metalens.teambuilder.v1', DRAFT = 'metalens.draft.v1';
const set = (species, item, ability, moves) => ({ species, item, ability, moves, nature: 'Adamant', sp: [2, 32, 0, 0, 0, 32] });
const SEED = {
  [TEAMS]: { v: 1, current: 't1', ui: {}, docs: [{ id: 't1', kind: 'team', format: 'M-D', name: 'A team with quite a long name for a phone', updated: 1,
    sets: [set('Incineroar', 'Sitrus Berry', 'Intimidate', ['Fake Out', 'Parting Shot']), set('Charizard', 'Charizardite Y', 'Blaze', ['Heat Wave'])] }] },
  [DRAFT]: { v: 1, enabled: true, league: { id: null, name: 'League draft' }, history: [], activePlan: 'k1', howto: true, wishlist: ['heatran'], notes: {},
    board: { players: [{ id: 'p1', name: 'Vin' }, { id: 'p2', name: 'Someone with a long name' }], me: 'p1', roster: 10, budget: 95,
      picks: [{ e: 'incineroar', p: 'p1' }, { e: 'rillaboom', p: 'p2' }, { e: 'kingambit', p: 'p1' }] },
    plans: [{ id: 'k1', name: 'Plan A', ids: ['garchomp'] }], order: { snake: true, offset: 0 } },
};
/** Controls that stick out sideways (outside a scroller) or whose tappable box is under 24 px (WCAG 2.5.8; ::after counts). */
const audit = (page) => page.evaluate(() => {
  const bad = [];
  const inScroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; };
  for (const e of document.querySelectorAll('.tool button, .tool input, .tool select, .tool a.tb-btn, dialog[open] button, [role=menuitem]')) {
    const r = e.getBoundingClientRect();
    if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
    const name = `${e.getAttribute('aria-label') || e.textContent.trim().slice(0, 30)} .${e.className}`;
    if ((r.right > innerWidth + 1 || r.left < -1) && !inScroller(e)) bad.push(`sticks out: ${name}`);
    const after = getComputedStyle(e, '::after');
    const h = after.content !== 'none' && after.position === 'absolute' ? Math.max(r.height, parseFloat(after.height) || 0) : r.height;
    if (h < 24) bad.push(`only ${Math.round(h)} px high: ${name}`);
  }
  for (const e of document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file]), select, textarea')) {
    const px = parseFloat(getComputedStyle(e).fontSize);
    if (px < 16) bad.push(`iPhones zoom in on it (${px}px): ${e.getAttribute('aria-label') || e.id || e.className}`);
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} px wide`);
  return [...new Set(bad)];
});

test('Teambuilder and draft board at 375 px: in reach, nothing cut off, saves intact after reloads', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, JSON.stringify(v));
  }, SEED);
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
  // the name button shows its arrow, not "You: Vin…"
  expect(await page.locator('.dr-strip__who').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  for (const tab of ['Pokémon', 'Team', 'My picks', 'All teams', 'Plans', 'Wishlist']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await page.waitForTimeout(300);
    expect(await audit(page), tab).toEqual([]);
  }
  await page.getByRole('tab', { name: 'Pokémon' }).click();
  await page.locator('.pl-row, .tool li, .tool tr').getByRole('button', { name: /^Pick/ }).first().click();
  await expect(page.locator('[role=menu], .menu').first()).toBeVisible();
  expect(await audit(page), 'pick menu').toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Team', exact: true }).click();
  await page.locator('.tool').getByText('Charizard').first().click();
  await page.waitForTimeout(300);
  expect(await audit(page), 'one set').toEqual([]);
  const read = () => page.evaluate(([t, d]) => {
    const a = JSON.parse(localStorage.getItem(t)), b = JSON.parse(localStorage.getItem(d));
    return { teams: a.docs.map((x) => [x.id, x.name, x.sets]), board: b.board, plans: b.plans, wishlist: b.wishlist };
  }, [TEAMS, DRAFT]);
  const before = await read();
  expect(before.teams).toEqual(SEED[TEAMS].docs.map((x) => [x.id, x.name, x.sets]));
  expect(before.board.picks.map((p) => `${p.e}:${p.p}`)).toEqual(['incineroar:p1', 'rillaboom:p2', 'kingambit:p1']);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await page.waitForSelector('.dr-strip__acts', { timeout: 30000 });
    await page.waitForTimeout(400);
    expect(await read()).toEqual(before);
  }
  expect(errors).toEqual([]);
});

test('sideways (844 x 390): the filters start folded and only the header stays over the dashboard', async ({ page }) => {
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await expect(page.locator('[data-section="snapshot"] .card').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#filterbar-toggle')).toHaveAttribute('aria-expanded', 'false');
  // The jump links still land with the section's top right under the header, also with the filters unfolded.
  for (const open of [false, true]) {
    if (open) { await page.evaluate(() => scrollTo(0, 0)); await page.locator('#filterbar-toggle').click(); }
    await page.evaluate(() => scrollTo(0, 1200));
    await expect.poll(() => page.locator('.stickybar').evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    expect((await page.locator('.site-header').boundingBox()).height).toBeLessThan(80);
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('#secnav a[data-jump="usage"]').click(); });
    await expect.poll(async () => {
      const [h, s] = await page.evaluate(() => [document.querySelector('.site-header'), document.querySelector('[data-section="usage"]')].map((e) => e.getBoundingClientRect()));
      return s.top - h.bottom >= 0 && s.top - h.bottom < 40;
    }).toBe(true);
  }
});
