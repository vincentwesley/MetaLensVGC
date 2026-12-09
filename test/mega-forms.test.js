// Mega Stones that map per forme (dex item `megaMap`: Tatsugirinite, Meowsticite, Magearnite) must key the Mega form
// everywhere a stone holder is resolved: sheet decode, pasted teams, in-game ranked. The old code only knew `megaOf`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, rankedMegaKey } from '../public/js/lib/aggregate.js';
import { parsePaste } from '../public/js/lib/paste.js';

const dex = JSON.parse(readFileSync(new URL('../public/data/dex.json', import.meta.url), 'utf8'));

test('decode keys per-forme Mega Stone holders as their Mega form (real M-D and M-C sheets)', () => {
  const read = (r) => decode(JSON.parse(readFileSync(new URL(`../public/data/teams-${r}.json`, import.meta.url), 'utf8')), dex).teams;
  for (const [reg, base, mega] of [['M-D', 'Tatsugiri', 'Tatsugiri-Curly-Mega'], ['M-C', 'Meowstic-F', 'Meowstic-F-Mega']]) {
    const holders = read(reg).flatMap((t) => t.mons).filter((m) => m.s === base && dex.items[m.item]?.megaMap?.[base]);
    assert.ok(holders.length > 0, `${reg} has ${base} holding its stone`);
    for (const m of holders) { assert.equal(m.k, mega); assert.equal(m.mega, true); }
  }
});

test('a pasted Tatsugiri-Droopy @ Tatsugirinite is Tatsugiri-Droopy-Mega; a single-species stone still works', () => {
  const mons = parsePaste('Tatsugiri-Droopy @ Tatsugirinite\nAbility: Commander\n- Draco Meteor\n\nCharizard @ Charizardite Y\nAbility: Blaze\n- Heat Wave', dex);
  assert.deepEqual(mons.map((m) => m.k), ['Tatsugiri-Droopy-Mega', 'Charizard-Mega-Y']);
});

test('rankedMegaKey resolves per-forme stones (top item >= 50%) and stays null below that', () => {
  assert.equal(rankedMegaKey('Tatsugiri', { items: { Tatsugirinite: 0.8 } }, dex), 'Tatsugiri-Curly-Mega');
  assert.equal(rankedMegaKey('Charizard', { items: { 'Charizardite Y': 0.6 } }, dex), 'Charizard-Mega-Y');
  assert.equal(rankedMegaKey('Tatsugiri', { items: { Tatsugirinite: 0.4, 'Choice Scarf': 0.3 } }, dex), null);
});

test('megaBase: the forme a Mega evolves from (per-forme stones name it exactly)', async () => {
  const { megaBase } = await import('../public/js/lib/names.js');
  assert.equal(megaBase('Tatsugiri-Droopy-Mega', dex), 'Tatsugiri-Droopy');
  assert.equal(megaBase('Tatsugiri-Curly-Mega', dex), 'Tatsugiri');
  assert.equal(megaBase('Meowstic-F-Mega', dex), 'Meowstic-F');
  assert.equal(megaBase('Meowstic-M-Mega', dex), 'Meowstic');
  assert.equal(megaBase('Charizard-Mega-Y', dex), 'Charizard');
  assert.equal(megaBase('Tatsugiri-Droopy', dex), null);
});

test('rankedMon and speciesDetail.megaPct use the exact forme (not the species line)', async () => {
  const { rankedMon, speciesDetail } = await import('../public/js/lib/aggregate.js');
  const season = { mons: { Meowstic: { rank: 1 }, 'Meowstic-F': { rank: 2 } } };
  assert.equal(rankedMon(season, 'Meowstic-F-Mega', dex).name, 'Meowstic-F');
  assert.equal(rankedMon(season, 'Meowstic-M-Mega', dex).name, 'Meowstic');
  const mon = (s, k) => ({ s, k, item: null, ability: '', moves: [], mega: s !== k });
  const team = (...mons) => ({ mons, keys: mons.map((m) => m.k), w: 1, l: 0 });
  const teams = [team(mon('Tatsugiri-Droopy', 'Tatsugiri-Droopy-Mega')), team(mon('Tatsugiri-Droopy', 'Tatsugiri-Droopy')),
    team(mon('Tatsugiri', 'Tatsugiri')), team(mon('Tatsugiri', 'Tatsugiri'))];
  assert.equal(speciesDetail(teams, 'Tatsugiri-Droopy-Mega', dex).megaPct, 0.5); // 1 of 2 Droopy, not 1 of 2 Curly
});

test('formeByAbility: an ability only the -F forme has makes a plain sheet name female', async () => {
  const { formeByAbility } = await import('../public/js/lib/names.js');
  assert.equal(formeByAbility('Meowstic', 'Competitive', dex), 'Meowstic-F');
  assert.equal(formeByAbility('Meowstic', 'Prankster', dex), 'Meowstic');
  assert.equal(formeByAbility('Meowstic', 'Keen Eye', dex), 'Meowstic'); // both formes: kept as listed
  assert.equal(formeByAbility('Indeedee', 'Own Tempo', dex), 'Indeedee-F');
  assert.equal(formeByAbility('Garchomp', 'Rough Skin', dex), 'Garchomp');
});
