import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAdditionTest, makeItemTest, newcomerRows, newItemRows } from '../public/js/lib/newcomers.js';
import { REGULATIONS } from '../scripts/lib/regs.js';

const ADD = REGULATIONS['M-D'].additions;

test('makeAdditionTest: base names cover formes and Mega forms; near names do not match', () => {
  const isNew = makeAdditionTest(ADD);
  for (const k of ['Heatran', 'Heatran-Mega', 'Tatsugiri-Curly-Mega', 'Tatsugiri-Droopy', 'Latias-Mega', 'Porygon-Z', 'Greninja-Bond', 'Regidrago'])
    assert.ok(isNew(k), k);
  for (const k of ['Porygon2', 'Greninja', 'Incineroar', '', null, undefined]) assert.equal(isNew(k), false, String(k));
  assert.equal(makeAdditionTest(null)('Heatran'), false);
});

test('makeItemTest: exact item ids, any spelling case', () => {
  const isNew = makeItemTest(ADD);
  assert.ok(isNew('Assault Vest'));
  assert.ok(isNew('assaultvest'));
  assert.ok(isNew('Tatsugirinite'));
  assert.equal(isNew('Choice Scarf'), false);
  assert.equal(isNew(null), false);
});

test('newcomerRows: keeps added rows in order, lists added species with no row', () => {
  const rows = [{ key: 'Incineroar', n: 50 }, { key: 'Heatran', n: 30 }, { key: 'Heatran-Mega', n: 10 }, { key: 'Tatsugiri-Curly', n: 4 }];
  const out = newcomerRows(rows, ADD);
  assert.deepEqual(out.rows.map((r) => r.key), ['Heatran', 'Heatran-Mega', 'Tatsugiri-Curly']);
  assert.equal(out.unused.length, ADD.species.length - 2);
  assert.ok(out.unused.includes('Kecleon'));
  assert.ok(!out.unused.includes('Heatran') && !out.unused.includes('Tatsugiri'));
  assert.deepEqual(newcomerRows([], { species: ['Heatran'] }), { rows: [], unused: ['Heatran'] });
});

test('newItemRows: added items with rows, and the ones nobody holds', () => {
  const out = newItemRows([{ name: 'Sitrus Berry' }, { name: 'Assault Vest' }, { name: 'Heatranite' }], ADD);
  assert.deepEqual(out.rows.map((r) => r.name), ['Assault Vest', 'Heatranite']);
  assert.equal(out.unused.length, ADD.items.length - 2);
  assert.ok(out.unused.includes('Mirror Herb'));
});
