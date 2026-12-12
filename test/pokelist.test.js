import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indexData, legalPool, toID } from '../public/js/lib/teambuilder.js';
import { resolveEntries } from '../public/js/lib/draft.js';
import { speciesRows, entryRows, rowTest, sortRows, sectionsOf, chipGroups, STAT_SORTS } from '../public/js/lib/pokelist.js';

const tb = JSON.parse(readFileSync(new URL('../public/data/teambuilder.json', import.meta.url)));
const lg = JSON.parse(readFileSync(new URL('../public/data/draft-league.json', import.meta.url)));
const ix = indexData(tb);
const F = ix.formatById.get('M-D');
const rows = speciesRows(ix, F, legalPool(ix, 'M-D'));
const eRows = entryRows(ix, resolveEntries(ix, lg.entries, F).entries);
const row = (rs, n) => rs.find((r) => r.label === n);

test('species rows: legal abilities split into shown and hidden, Megas listed, BST summed', () => {
  const inc = row(rows, 'Incineroar');
  assert.ok(inc);
  assert.equal(inc.hidden, 'Intimidate');
  assert.ok(!inc.shown.includes('Intimidate'));
  assert.equal(inc.bst, inc.bs.reduce((a, b) => a + b, 0));
  assert.ok(row(rows, 'Charizard').megas.length >= 2);
  assert.equal(rows.length, legalPool(ix, 'M-D').length);
});

test('entry rows: Mega entries carry the Mega data and points, no hidden ability split', () => {
  const y = eRows.find((r) => r.key === 'megacharizardy');
  assert.equal(y.mega, true);
  assert.deepEqual(y.abilities, ['Drought']);
  assert.equal(y.hidden, '');
  assert.ok(y.points >= 1);
  assert.equal(eRows.length, 365);
});

test('rowTest: name search, type / weak / resist / ability / move chips are ANDed, extra kinds', () => {
  assert.ok(rowTest(ix, F, [], 'incin')(row(rows, 'Incineroar')));
  const fireFlying = rowTest(ix, F, [{ kind: 'type', value: 'Fire' }, { kind: 'type', value: 'Flying' }]);
  assert.ok(fireFlying(row(rows, 'Charizard')));
  assert.ok(!fireFlying(row(rows, 'Incineroar')));
  assert.ok(rowTest(ix, F, [{ kind: 'weak', value: 'Rock' }])(row(rows, 'Charizard')));
  assert.ok(rowTest(ix, F, [{ kind: 'resist', value: 'Grass' }])(row(rows, 'Charizard')));
  assert.ok(rowTest(ix, F, [{ kind: 'ability', value: 'Intimidate' }])(row(rows, 'Incineroar')));
  assert.ok(rowTest(ix, F, [{ kind: 'move', value: 'fakeout' }])(row(rows, 'Incineroar')));
  assert.ok(!rowTest(ix, F, [{ kind: 'move', value: 'fakeout' }])(row(rows, 'Charizard')));
  assert.ok(!rowTest(ix, F, [{ kind: 'tag', value: 'x' }], '', { tag: () => false })(row(rows, 'Charizard')));
});

test('sortRows: names A to Z, stats high first, dir flips, usage ties fall back to name', () => {
  const az = sortRows(rows, 'name');
  assert.ok(az[0].label.localeCompare(az[1].label) <= 0);
  assert.equal(sortRows(rows, 'name', -1)[0].label, az[az.length - 1].label);
  for (const k of [...STAT_SORTS, 'bst']) {
    const s = sortRows(rows, k);
    const v = (r) => (k === 'bst' ? r.bst : r.bs[STAT_SORTS.indexOf(k)]);
    assert.ok(v(s[0]) >= v(s[1]), k);
    assert.ok(v(sortRows(rows, k, -1)[0]) <= v(s[s.length - 1]), k);
  }
  const pts = sortRows(eRows, 'pts');
  assert.ok(pts[0].points >= pts[pts.length - 1].points);
});

test('sectionsOf: point tiers by points, usage tiers by usage, none otherwise', () => {
  const pts = sortRows(eRows, 'pts');
  const sec = sectionsOf(pts, 'pts');
  assert.match(sec[0], /^\d+ points?$/);
  assert.deepEqual(sectionsOf(rows.slice(0, 3), 'name'), [null, null, null]);
  const withUse = rows.slice(0, 20).map((r, i) => ({ ...r, use: 20 - i }));
  assert.equal(sectionsOf(withUse, 'use').length, 20);
  assert.deepEqual(sectionsOf(withUse, 'use', { hasUsage: false }), withUse.map(() => null));
});

test('chipGroups: suggestions only from what the rows can match', () => {
  const g = chipGroups(ix, F, [row(rows, 'Incineroar')]);
  const kinds = Object.fromEntries(g.map((x) => [x.kind, x]));
  assert.ok(kinds.ability.items.includes('Intimidate'));
  assert.ok(!kinds.ability.items.includes('Drought'));
  assert.ok(kinds.move.items.some((m) => m.value === toID('Fake Out')));
  assert.deepEqual(kinds.pokemon.items, ['Incineroar']);
});
