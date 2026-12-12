import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plural } from '../public/js/lib/plural.js';
import { rosterText } from '../public/js/lib/draft.js';

test('plural picks the singular only for exactly 1', () => {
  assert.equal(plural(1, 'plan'), '1 plan');
  assert.equal(plural(0, 'plan'), '0 plans');
  assert.equal(plural(2, 'plan'), '2 plans');
  assert.equal(plural(1, 'unknown item was', 'unknown items were'), '1 unknown item was');
  assert.equal(plural(3, 'unknown item was', 'unknown items were'), '3 unknown items were');
});

test('rosterText says "1 pick" for a one-Pokémon roster', () => {
  const txt = rosterText('Me', [{ label: 'Incineroar', points: 20 }], 95);
  assert.match(txt, /^Me: 1 pick, /);
});
