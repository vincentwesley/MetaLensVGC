// normalizeTerm typo correction (v1.13.3): only terms the dex does not know are corrected, and only to one clear name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeTerm } from '../public/js/lib/names.js';

const dex = JSON.parse(readFileSync(new URL('../public/data/dex.json', import.meta.url), 'utf8'));
const n = (s, kind) => normalizeTerm(s, dex, kind);

test('Mega Stones named after the species become the real stone (same X/Y), a lone species name too', () => {
  assert.equal(n('Staraptorite', 'item'), 'Staraptite');
  assert.equal(n('Dragonitite', 'item'), 'Dragoninite');
  assert.equal(n('raichuite Y', 'item'), 'Raichunite Y');
  assert.equal(n('Dragonite', 'item'), 'Dragoninite'); // one stone
  assert.equal(n('Charizard', 'item'), 'Charizard'); // two stones: ambiguous, kept
});

test('truncations with one completion, and near misses with one closest name', () => {
  assert.equal(n('King', 'item'), "King's Rock");
  assert.equal(n('King', 'move'), "King's Shield");
  assert.equal(n('Last Respect', 'move'), 'Last Respects');
  assert.equal(n('Sword Dance', 'move'), 'Swords Dance');
  assert.equal(n('Lighting Rod', 'ability'), 'Lightning Rod');
  assert.equal(n('Focus Slash', 'item'), 'Focus Sash');
});

test('known names, placeholders, Pokémon names and ambiguous stubs are never "corrected"', () => {
  assert.equal(n('Leftovers', 'item'), 'Leftovers');
  assert.equal(n('u-turn', 'move'), 'U-turn');
  assert.equal(n('None', 'item'), null);
  assert.equal(n('None', 'ability'), null);
  assert.equal(n('ragingbolt', 'move'), 'ragingbolt'); // a Pokémon, not Raging Bull
  assert.equal(n('mega', 'item'), 'mega'); // not Meganiumite
  assert.equal(n('Mega Stone', 'item'), 'Mega Stone');
  assert.equal(n('As One', 'ability'), 'As One'); // Glastrier or Spectrier
  assert.equal(n('Restos', 'item'), 'Restos'); // nothing close enough
});
