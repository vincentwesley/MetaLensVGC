import test from 'node:test';
import assert from 'node:assert/strict';
import { matchScore, rankMatches, suggestFilters } from '../public/js/lib/filter-suggest.js';

test('matchScore: exact, starts with, word start, anywhere, none', () => {
  assert.equal(matchScore('Fire', 'fire'), 0);
  assert.equal(matchScore('Fire Fang', 'fire'), 1);
  assert.equal(matchScore('Flare Blitz', 'bli'), 2);
  assert.equal(matchScore('Incineroar', 'nero'), 3);
  assert.equal(matchScore('Incineroar', 'zzz'), -1);
  assert.equal(matchScore('Incineroar', ''), -1);
});

test('rankMatches: best first, then A to Z, limited', () => {
  assert.deepEqual(rankMatches(['Fire Punch', 'Fire', 'Sunny Day', 'Wildfire', 'Fire Blast'], 'fire', 3), ['Fire', 'Fire Blast', 'Fire Punch']);
  assert.deepEqual(rankMatches([{ value: 'a', label: 'Tailwind' }], 'tail').map((x) => x.value), ['a']);
});

test('suggestFilters: groups with matches, exact group first, chosen chips left out', () => {
  const groups = [
    { kind: 'pokemon', title: 'Pokémon', items: ['Charizard', 'Arcanine'] },
    { kind: 'move', title: 'Moves', items: [{ value: 'firefang', label: 'Fire Fang' }] },
    { kind: 'type', title: 'Types', items: ['Fire', 'Water'] },
  ];
  const out = suggestFilters('fire', groups);
  assert.deepEqual(out.map((g) => g.kind), ['type', 'move']);
  assert.deepEqual(out[0].items, [{ kind: 'type', value: 'Fire', label: 'Fire' }]);
  assert.deepEqual(suggestFilters('fire', groups, { exclude: [{ kind: 'type', value: 'Fire' }] }).map((g) => g.kind), ['move']);
  assert.deepEqual(suggestFilters('', groups), []);
});
