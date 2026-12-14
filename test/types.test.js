import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, TYPE_COLORS, effectiveness } from '../public/js/lib/types.js';

test('TYPES: 18 standard Gen 9 types incl. Fairy', () => {
  assert.equal(TYPES.length, 18);
  assert.ok(TYPES.includes('Fairy'));
});

test('TYPE_COLORS: hex color for every type', () => {
  for (const t of TYPES) assert.match(TYPE_COLORS[t], /^#[0-9A-Fa-f]{6}$/);
});

test('Ground vs Charizard (Fire/Flying) = 0 (immune)', () => {
  assert.equal(effectiveness('Ground', ['Fire', 'Flying']), 0);
});

test('Ice vs Garchomp (Dragon/Ground) = 4 (double weak)', () => {
  assert.equal(effectiveness('Ice', ['Dragon', 'Ground']), 4);
});

test('Fighting vs Kingambit (Dark/Steel) = 4 (double weak)', () => {
  assert.equal(effectiveness('Fighting', ['Dark', 'Steel']), 4);
});

test('Electric vs Ground-type = 0 (immune)', () => {
  assert.equal(effectiveness('Electric', ['Ground']), 0);
});

test('Normal vs Ghost = 0, vs Rock = 0.5', () => {
  assert.equal(effectiveness('Normal', ['Ghost']), 0);
  assert.equal(effectiveness('Normal', ['Rock']), 0.5);
});

test('Fire vs Fairy = 1 (neutral, no interaction)', () => {
  assert.equal(effectiveness('Fire', ['Fairy']), 1);
});

test('Water vs Fire/Rock = 4', () => {
  assert.equal(effectiveness('Water', ['Fire', 'Rock']), 4);
});

// The official Gen 6+ chart (no Tera). Rows attack, columns defend, in TYPES order. 2 = super effective,
// h = not very effective (0.5), 0 = no effect.
const OFFICIAL = [
  ['Normal',   '1 1 1 1 1 1 1 1 1 1 1 1 h 0 1 1 h 1'],
  ['Fire',     '1 h h 1 2 2 1 1 1 1 1 2 h 1 h 1 2 1'],
  ['Water',    '1 2 h 1 h 1 1 1 2 1 1 1 2 1 h 1 1 1'],
  ['Electric', '1 1 2 h h 1 1 1 0 2 1 1 1 1 h 1 1 1'],
  ['Grass',    '1 h 2 1 h 1 1 h 2 h 1 h 2 1 h 1 h 1'],
  ['Ice',      '1 h h 1 2 h 1 1 2 2 1 1 1 1 2 1 h 1'],
  ['Fighting', '2 1 1 1 1 2 1 h 1 h h h 2 0 1 2 2 h'],
  ['Poison',   '1 1 1 1 2 1 1 h h 1 1 1 h h 1 1 0 2'],
  ['Ground',   '1 2 1 2 h 1 1 2 1 0 1 h 2 1 1 1 2 1'],
  ['Flying',   '1 1 1 h 2 1 2 1 1 1 1 2 h 1 1 1 h 1'],
  ['Psychic',  '1 1 1 1 1 1 2 2 1 1 h 1 1 1 1 0 h 1'],
  ['Bug',      '1 h 1 1 2 1 h h 1 h 2 1 1 h 1 2 h h'],
  ['Rock',     '1 2 1 1 1 2 h 1 h 2 1 2 1 1 1 1 h 1'],
  ['Ghost',    '0 1 1 1 1 1 1 1 1 1 2 1 1 2 1 h 1 1'],
  ['Dragon',   '1 1 1 1 1 1 1 1 1 1 1 1 1 1 2 1 h 0'],
  ['Dark',     '1 1 1 1 1 1 h 1 1 1 2 1 1 2 1 h 1 h'],
  ['Steel',    '1 h h h 1 2 1 1 1 1 1 1 2 1 1 1 h 2'],
  ['Fairy',    '1 h 1 1 1 1 2 h 1 1 1 1 1 1 2 2 h 1'],
];
const CELL = { 1: 1, 2: 2, h: 0.5, 0: 0 };

test('every one of the 324 single-type matchups matches the official chart', () => {
  assert.deepEqual(OFFICIAL.map((r) => r[0]), TYPES);
  for (const [atk, row] of OFFICIAL) {
    row.split(' ').forEach((c, i) => assert.equal(effectiveness(atk, [TYPES[i]]), CELL[c], `${atk} vs ${TYPES[i]}`));
  }
});

test('dual types multiply both cells, for every attacking type and every pair', () => {
  for (const [atk, row] of OFFICIAL) {
    const cells = row.split(' ').map((c) => CELL[c]);
    for (let i = 0; i < TYPES.length; i++) for (let j = i + 1; j < TYPES.length; j++) {
      assert.equal(effectiveness(atk, [TYPES[i], TYPES[j]]), cells[i] * cells[j], `${atk} vs ${TYPES[i]}/${TYPES[j]}`);
    }
  }
});

test('reported cases: Fighting is neutral on Metagross (Steel/Psychic), super effective on Normal', () => {
  assert.equal(effectiveness('Fighting', ['Steel', 'Psychic']), 1);
  assert.equal(effectiveness('Fighting', ['Psychic']), 0.5);
  assert.equal(effectiveness('Fighting', ['Normal']), 2);
  assert.equal(effectiveness('Fighting', ['Normal', 'Flying']), 1); // e.g. Staraptor
  assert.equal(effectiveness('Fighting', ['Psychic', 'Fairy']), 0.25); // e.g. Gardevoir
  assert.equal(effectiveness('Ground', ['Steel', 'Psychic']), 2);
});
