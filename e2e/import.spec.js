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
