import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indexData } from '../public/js/lib/teambuilder.js';
import {
  resolveEntries, budgetOf, statusOf, blockReason, matchPasted, encodeBoard, decodeBoard, typeChart, gapCheck,
  speedOf, entryUsage, partnersOf, synergy, SYNERGY_RULES, LEAGUE_ALIASES,
} from '../public/js/lib/draft.js';

const tb = JSON.parse(readFileSync(new URL('../public/data/teambuilder.json', import.meta.url)));
const lg = JSON.parse(readFileSync(new URL('../public/data/draft-league.json', import.meta.url)));
const ix = indexData(tb);
const F = ix.formatById.get('M-D');
const R = resolveEntries(ix, lg.entries, F);
const E = new Map(R.entries.map((e) => [e.id, e]));
const g = (id) => E.get(id);

test('league preset: 365 entries, all resolved and legal in Reg M-D', () => {
  assert.equal(lg.entries.length, 365);
  assert.equal(lg.budget, 95);
  assert.equal(lg.roster, 10);
  assert.equal(R.entries.length, 365);
  assert.deepEqual(R.unmatched, []);
  assert.deepEqual(R.illegal.map((e) => e.label), []);
  for (const [, p] of lg.entries) assert.ok(p >= 1 && p <= 20);
});

test('league names: Megas use the Mega data, aliases and forme Megas are recorded', () => {
  const y = g('megacharizardy');
  assert.equal(y.mega, true);
  assert.deepEqual(y.megaNames, ['Charizard-Mega-Y']);
  assert.equal(y.stone, 'Charizardite Y');
  assert.deepEqual(y.types, ['Fire', 'Flying']);
  assert.deepEqual(y.abilities, ['Drought']);
  assert.equal(y.group, 'Charizard');
  const base = g('charizard');
  assert.equal(base.mega, false);
  assert.ok(base.forbidStones.includes('Charizardite Y') && base.forbidStones.includes('Charizardite X'));
  assert.equal(g('taurosaqua').species[0], LEAGUE_ALIASES['tauros-aqua']);
  assert.equal(g('taurosaqua').group, 'Tauros');
  assert.equal(g('megatatsugiri').megaNames.length, 3);
  assert.equal(g('megameowstic').group, 'Meowstic');
  assert.equal(g('megafloette').group, 'Floette');
  // unknown names are reported, never guessed
  const r = resolveEntries(ix, [['Charizzard', 5], ['Mega Pikachu', 3]], F);
  assert.deepEqual(r.unmatched.map((u) => u.label), ['Charizzard', 'Mega Pikachu']);
});

const board = (picks = [], roster = 10) => ({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], me: 'a', picks, roster, budget: 95 });

test('budget planner: most for the next pick leaves 1 point per remaining slot', () => {
  const b = board([{ e: 'incineroar', p: 'a' }, { e: 'rillaboom', p: 'a' }]);
  const x = budgetOf(b, 'a', E);
  assert.equal(x.spent, 40);
  assert.equal(x.left, 55);
  assert.equal(x.slotsLeft, 8);
  assert.equal(x.maxNext, 55 - 7);
  assert.equal(budgetOf(board([], 9), 'a', E).maxNext, 87);
});

test('league rules: one variant per species, other players unaffected, taken and over budget', () => {
  const b = board([{ e: 'megacharizardy', p: 'a' }]);
  assert.equal(statusOf(b, g('charizard'), 'a', E).state, 'blocked');
  assert.match(statusOf(b, g('megacharizardx'), 'a', E).reason, /Mega Charizard Y/);
  assert.equal(statusOf(b, g('charizard'), 'b', E).state, 'open'); // other forms stay open to others
  assert.equal(statusOf(b, g('megacharizardy'), 'b', E).state, 'taken');
  assert.equal(statusOf(b, g('megacharizardy'), 'a', E).state, 'mine');
  assert.equal(blockReason([g('indeedeef')], g('indeedee')) !== null, true);
  const rich = board(['incineroar', 'rillaboom', 'sneasler', 'megagengar'].map((e) => ({ e, p: 'a' })));
  // 80 spent, 15 left, 6 slots: the next pick can cost at most 10
  assert.equal(statusOf(rich, g('basculegion'), 'a', E).state, 'over');
});

test('paste list: exact matches only, unknown names listed back', () => {
  const r = matchPasted('1. Incineroar\nMega Charizard Y (20)\nCharizard-Mega-Y\nrilaboom, Tauros-Aqua 10 pts', R.entries);
  assert.deepEqual(r.matched.map((e) => e.label), ['Incineroar', 'Mega Charizard Y', 'Tauros-Aqua']);
  assert.deepEqual(r.unknown, ['rilaboom']);
});

test('share link round-trips and rejects junk', () => {
  const b = board([{ e: 'incineroar', p: 'a' }, { e: 'rillaboom', p: 'b' }], 9);
  const d = decodeBoard(encodeBoard(b), E);
  assert.deepEqual(d.players.map((p) => p.name), ['A', 'B']);
  assert.deepEqual(d.picks.map((p) => [p.e, d.players.findIndex((x) => x.id === p.p)]), [['incineroar', 0], ['rillaboom', 1]]);
  assert.equal(d.roster, 9);
  assert.equal(decodeBoard('not-base64!!', E), null);
  assert.equal(decodeBoard('', E), null);
});

test('analysis: type chart, gaps, speed', () => {
  const t = typeChart([g('megacharizardy'), g('rillaboom')]);
  assert.equal(t.find((r) => r.type === 'Rock').weak, 1);
  assert.equal(t.find((r) => r.type === 'Ground').cells[0].x, 0); // Flying type
  const lev = typeChart([g('gengar')]);
  assert.equal(lev.find((r) => r.type === 'Ground').cells[0].x, 2); // Gengar has Cursed Body, no Levitate here
  const gaps = gapCheck(ix, [g('incineroar')], F);
  assert.deepEqual(gaps.find((x) => x.id === 'fakeout').by, ['Incineroar']);
  assert.deepEqual(gaps.find((x) => x.id === 'intimidate').by, ['Incineroar']);
  assert.deepEqual(speedOf(g('rillaboom')), { base: 85, neutral: 105, max: 150 });
});

test('usage and partners count teams by display key', () => {
  const teams = [
    { mons: [{ k: 'Incineroar' }, { k: 'Rillaboom' }] },
    { mons: [{ k: 'Incineroar' }, { k: 'Charizard-Mega-Y' }] },
    { mons: [{ k: 'Charizard' }] },
  ];
  const u = entryUsage(teams, R.entries);
  assert.equal(u.get('incineroar').n, 2);
  assert.equal(u.get('megacharizardy').n, 1);
  assert.equal(u.get('charizard').n, 1);
  const p = partnersOf(teams, g('incineroar'), R.entries);
  assert.equal(p.n, 2);
  assert.deepEqual(p.rows.map((r) => [r.entry.label, r.pct]).sort(), [['Mega Charizard Y', 50], ['Rillaboom', 50]]);
});

test('synergy: weather setter to abuser both ways, with reasons from the data', () => {
  const s = synergy(ix, [g('megacharizardy')], [g('venusaur'), g('incineroar')], F);
  const v = s.find((x) => x.entry.label === 'Venusaur');
  assert.ok(v);
  assert.equal(v.reasons[0].rule.id, 'sun');
  assert.equal(v.reasons[0].match.name, 'Chlorophyll');
  assert.ok(v.reasons[0].match.text.length > 0);
  const back = synergy(ix, [g('venusaur')], [g('megacharizardy')], F);
  assert.equal(back[0].reasons.find((r) => r.rule.id === 'sun').role, 'setter');
  assert.ok(SYNERGY_RULES.length >= 10);
});
