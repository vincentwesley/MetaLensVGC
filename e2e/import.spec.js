// v1.23.15: importing Showdown text into the Teambuilder loses no Pokémon without saying so.
import { test, expect } from '@playwright/test';

test('a chat paste without blank lines, with Pokémon above the first header, arrives whole', async ({ page }) => {
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.tb-docsel option', { state: 'attached', timeout: 30000 });
  await page.getByRole('button', { name: /^Teams/ }).first().click();
  await page.getByRole('menuitem', { name: /Import/ }).click();
  await page.getByLabel('Showdown text to import').fill('Incineroar @ Sitrus Berry\nAbility: Intimidate\n- Fake Out\n\n=== [gen9championsvgc2026regmd] Pair ===\nCharizard @ Charizardite Y\n- Heat Wave\nGarchomp @ Choice Scarf\n- Earthquake');
  await page.getByRole('button', { name: 'Import as new team' }).click();
  // Firefox writes the save a moment after the import closes: wait for it instead of failing on an empty key.
  const saved = () => page.evaluate(() => (JSON.parse(localStorage.getItem('metalens.teambuilder.v1'))?.docs ?? []).map((d) => [d.name, d.sets.map((s) => s.species)]));
  await expect.poll(saved).toContainEqual(['Pair', ['Charizard', 'Garchomp']]);
  expect(await saved()).toContainEqual(['Imported', ['Incineroar']]);
});

// v1.24.0: Safari (and every iPhone browser) deletes a site's saved data after 7 days without a tap on it.
test('Safari only: a warning with a one-tap copy once there is a team to lose, and not again on the next visit', async ({ page }) => {
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.addInitScript(() => {
    const was = CSS.supports.bind(CSS);
    CSS.supports = (...a) => a[0] === 'hanging-punctuation' || was(...a);
    navigator.clipboard.writeText = async (t) => { window.__copied = t; };
    if (!localStorage.getItem('metalens.teambuilder.v1')) localStorage.setItem('metalens.teambuilder.v1', JSON.stringify({ v: 1, docs: [{ id: 'a', kind: 'team', name: 'Mine', format: 'M-D', sets: [{ species: 'Incineroar', item: '', ability: 'Intimidate', moves: ['Fake Out'], nature: 'Serious', sp: [0, 0, 0, 0, 0, 0] }], updated: 1 }] }));
  });
  const note = page.locator('.toast', { hasText: 'after 7 days without a visit' });
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.tb-docsel option', { state: 'attached', timeout: 30000 });
  await expect(note).toHaveCount(0); // nothing changed yet
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mine too');
  await page.keyboard.press('Tab');
  await expect(note).toBeVisible();
  await note.getByRole('button', { name: 'Copy all teams' }).click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toContain('Incineroar');
  await page.reload();
  await page.waitForSelector('.tb-docsel option', { state: 'attached', timeout: 30000 });
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mine three');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(600);
  await expect(note).toHaveCount(0);
});

test('a Showdown backup keeps each team\'s format, and a small box stays a box', async ({ page }) => {
  await page.route(/pokemonshowdown|smogon|fonts\.g/, (r) => r.abort());
  await page.goto('/#tool=teambuilder');
  await page.waitForSelector('.tb-docsel option', { state: 'attached', timeout: 30000 });
  await page.getByRole('button', { name: /^Teams/ }).first().click();
  await page.getByRole('menuitem', { name: /Import/ }).click();
  await page.getByLabel('Showdown text to import').fill('=== [gen9championsvgc2026regmc-box] Pool ===\n\nFlorges-Blue @ Leftovers\n- Moonblast\n\n=== [gen9championsvgc2026regmcbo3] Finals ===\n\nIncineroar @ Sitrus Berry\n\n- Fake Out');
  await page.getByRole('button', { name: 'Import as new team' }).click();
  const saved = () => page.evaluate(() => (JSON.parse(localStorage.getItem('metalens.teambuilder.v1'))?.docs ?? []).map((d) => [d.name, d.kind, d.format, d.sets.map((s) => [s.species, s.moves.length])]));
  await expect.poll(saved).toContainEqual(['Finals', 'team', 'M-C', [['Incineroar', 1]]]);
  expect(await saved()).toContainEqual(['Pool', 'box', 'M-C', [['Florges', 1]]]);
});
