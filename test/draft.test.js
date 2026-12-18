import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indexData } from '../public/js/lib/teambuilder.js';
import {
  resolveEntries, budgetOf, statusOf, picksOf, blockReason, matchPasted, encodeBoard, decodeBoard, typeChart, gapCheck,
  speedOf, entryUsage, partnersOf, synergy, SYNERGY_RULES, LEAGUE_ALIASES, draftSet, entrySetUsage, showdownText,
  rosterText, bestAvailable, wishNext, moveItem, parseTags, allTags, noteMatches, compareRows, draftOrder,
  fixUsageKeys, backupOf, readBackup, BACKUP_KIND, extrasOf, putExtras, superEffective, hitsType, answers, teamCardData,
  findTemplate, templateById, checkLeagueCode, normCode, LEAGUE_CODE_URL, boardFromTemplate, removePlayer, migrateDraft, draftDefaults, draftReadable, pickProblem, HISTORY_MAX,
} from '../public/js/lib/draft.js';
import { decode } from '../public/js/lib/aggregate.js';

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

test('pickProblem: the same rules for Pick, a pasted list and moving a pick', () => {
  const rich = board(['incineroar', 'rillaboom', 'sneasler', 'megagengar'].map((e) => ({ e, p: 'a' })));
  // 80 spent, 15 left, 6 slots: at most 10 for the next pick, so a pasted 20-pointer is refused
  assert.equal(pickProblem(rich, g('basculegion'), 'a', E), 'can spend up to 10');
  assert.equal(pickProblem(rich, g('basculegion'), 'b', E), null);
  assert.equal(pickProblem(board([{ e: 'megacharizardy', p: 'a' }]), g('charizard'), 'a', E), 'has Mega Charizard Y');
  const full = board([{ e: 'incineroar', p: 'a' }, { e: 'rillaboom', p: 'a' }], 2);
  assert.equal(pickProblem(full, g('sneasler'), 'a', E), 'roster is full');
  assert.equal(pickProblem(board(), { ...g('incineroar'), legal: false }, 'a', E), 'not legal in Reg M-D');
  assert.equal(pickProblem(board(), g('incineroar'), 'a', E), null);
});

test('league rules: one variant per species, other players unaffected, taken and over budget', () => {
  const b = board([{ e: 'megacharizardy', p: 'a' }]);
  assert.equal(statusOf(b, g('charizard'), 'a', E).state, 'blocked');
  assert.match(statusOf(b, g('megacharizardx'), 'a', E).reason, /Mega Charizard Y/);
  assert.equal(statusOf(b, g('charizard'), 'b', E).state, 'open'); // other forms stay open to others
  assert.equal(statusOf(b, g('megacharizardy'), 'b', E).state, 'taken');
  assert.equal(statusOf(b, g('megacharizardy'), 'a', E).state, 'mine');
  assert.equal(blockReason([g('indeedeef')], g('indeedee')) !== null, true);
  // Vin, 2026-12-12: "No u cant own 2 tauros": every Tauros breed shares one group
  for (const t of ['taurosaqua', 'taurosblaze', 'taurospaldea']) assert.notEqual(blockReason([g('tauros')], g(t)), null);
  assert.notEqual(blockReason([g('taurosaqua')], g('taurosblaze')), null);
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

test('drafted sets: Mega stone locked, base stones banned, sheet sets by display key', () => {
  const T = [
    { mons: [{ s: 'Charizard', k: 'Charizard-Mega-Y', item: 'Charizardite Y', ability: 'Solar Power', moves: ['Heat Wave', 'Solar Beam', 'Protect', 'Weather Ball'] }] },
    { mons: [{ s: 'Charizard', k: 'Charizard-Mega-Y', item: 'Charizardite Y', ability: 'Solar Power', moves: ['Heat Wave', 'Protect', 'Overheat', 'Solar Beam'] }] },
    { mons: [{ s: 'Charizard', k: 'Charizard', item: 'Charizardite Y', ability: 'Blaze', moves: ['Heat Wave'] }] },
  ];
  const su = entrySetUsage(T, g('megacharizardy'));
  assert.equal(su.n, 2);
  assert.equal(su.abilities.get('Solar Power'), 1);
  const y = draftSet(ix, g('megacharizardy'), F, T);
  assert.equal(y.set.species, 'Charizard');
  assert.equal(y.set.item, 'Charizardite Y');
  assert.equal(y.set.lock, 'Charizardite Y');
  assert.equal(y.set.ability, 'Solar Power');
  assert.equal(y.set.moves.length, 4);
  assert.ok(y.set.moves.includes('Heat Wave') && y.set.moves.includes('Protect'));
  assert.equal(y.filled, true);
  // the base entry's sheet holds a stone it can't hold in this league: never filled in
  const base = draftSet(ix, g('charizard'), F, T);
  assert.notEqual(base.set.item, 'Charizardite Y');
  assert.ok(base.set.ban.includes('Charizardite Y'));
  // no sheets: blank set, still with the league item rule
  const none = draftSet(ix, g('megacharizardy'), F, []);
  assert.equal(none.filled, false);
  assert.equal(none.set.lock, 'Charizardite Y');
  assert.deepEqual(none.set.moves, []);
  const txt = showdownText(ix, [g('megacharizardy')], F, T);
  assert.match(txt, /^Charizard @ Charizardite Y\nAbility: Solar Power\nLevel: 50\n/);
});

test('roster text and best available', () => {
  assert.equal(rosterText('Vin', [g('megacharizardy'), g('incineroar')], 95), `Vin: 2 picks, ${g('megacharizardy').points + g('incineroar').points} of 95 points\nMega Charizard Y (${g('megacharizardy').points})\nIncineroar (${g('incineroar').points})\n`);
  const byId = E;
  const board = { players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], me: 'a', picks: [{ e: 'megacharizardy', p: 'a' }, { e: 'incineroar', p: 'b' }], roster: 10, budget: 95 };
  const usage = new Map([['incineroar', { pct: 50 }], ['charizard', { pct: 40 }], ['rillaboom', { pct: 30 }], ['megacharizardx', { pct: 20 }]]);
  const best = bestAvailable(R.entries, board, 'a', byId, usage, 3).map((e) => e.id);
  assert.equal(best[0], 'rillaboom'); // Incineroar taken, both Charizard forms blocked for A
  assert.ok(!best.includes('charizard') && !best.includes('megacharizardx') && !best.includes('incineroar'));
});

test('wishlist: next = first entry still open to you, in order', () => {
  const board = { players: [{ id: 'a' }, { id: 'b' }], picks: [{ e: 'megacharizardy', p: 'b' }], roster: 10, budget: 95 };
  const wl = ['megacharizardy', 'charizard', 'rillaboom'];
  assert.equal(wishNext(wl, board, 'a', E)?.id, 'charizard'); // taken by b is skipped
  board.picks.push({ e: 'megacharizardx', p: 'a' }); // a now owns a Charizard: the base one is blocked for a
  assert.equal(wishNext(wl, board, 'a', E)?.id, 'rillaboom');
  assert.equal(wishNext([], board, 'a', E), null);
  assert.equal(wishNext(['nope'], board, 'a', E), null);
  assert.deepEqual(moveItem(['x', 'y', 'z'], 2, -1), ['x', 'z', 'y']);
  assert.deepEqual(moveItem(['x', 'y'], 0, -1), ['x', 'y']);
});

test('notes and tags: parsed, collected, searchable', () => {
  assert.deepEqual(parseTags(' Fast, trick  room,fast,, ' + 'x'.repeat(30)), ['fast', 'trick room', 'x'.repeat(20)]);
  assert.equal(parseTags('a,b,c,d,e,f,g,h,i,j').length, 8);
  const notes = { rillaboom: { text: 'Fake Out user', tags: ['support', 'fast'] }, heatran: { text: '', tags: ['backup'] } };
  assert.deepEqual(allTags(notes), ['backup', 'fast', 'support']);
  const id = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  assert.equal(noteMatches(notes.rillaboom, 'fakeout', id), true);
  assert.equal(noteMatches(notes.heatran, 'back', id), true);
  assert.equal(noteMatches(notes.heatran, 'fast', id), false);
  assert.equal(noteMatches(undefined, 'x', id), false);
});

test('compare rows: real stats, single best marked, usage only when loaded', () => {
  const list = [g('megacharizardy'), g('rillaboom')];
  const rows = compareRows(list, new Map());
  const row = (l) => rows.find((r) => r.label === l);
  assert.deepEqual(row('Spe').cells, [String(g('megacharizardy').bs[5]), String(g('rillaboom').bs[5])]);
  assert.equal(row('SpA').best, 0);
  assert.equal(row('Types').cells[0], 'Fire / Flying');
  assert.equal(rows.some((r) => r.label === 'Reg M-D teams'), false);
  assert.match(row('Weak to').cells[0], /Rock ×4/);
  const u = new Map([[list[1].id, { pct: 40 }]]);
  const ur = compareRows(list, u).find((r) => r.label === 'Reg M-D teams');
  assert.deepEqual(ur.cells, ['—', '40.0%']);
  assert.equal(ur.best, 1);
});

test('draft order: snake reverses each round, straight repeats', () => {
  const snake = draftOrder(['a', 'b', 'c'], 2).map((x) => x.pid).join('');
  assert.equal(snake, 'abccba');
  assert.equal(draftOrder(['a', 'b', 'c'], 2, false).map((x) => x.pid).join(''), 'abcabc');
  const o = draftOrder(['a', 'b'], 10);
  assert.equal(o.length, 20);
  assert.deepEqual(o[2], { n: 3, round: 2, pickInRound: 1, pid: 'b' });
});

// ---- v1.18.0: draft-day QA ---------------------------------------------------------------------------------------

test('mock draft: 8 players, 10 picks, 95 points, snake order, nobody breaks a rule', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `P${i + 1}` }));
  const b = { players, me: 'p0', picks: [], roster: 10, budget: 95 };
  const order = draftOrder(players.map((p) => p.id), 10, true);
  assert.equal(order.length, 80);
  // each player takes the priciest entry still open to them, up to 1.5x their average per slot
  const pool = [...R.entries].sort((x, y) => y.points - x.points || x.id.localeCompare(y.id));
  for (const { pid } of order) {
    const cap = Math.ceil(budgetOf(b, pid, E).avg * 1.5);
    const e = pool.find((x) => { const s = statusOf(b, x, pid, E); return x.points <= cap && s.state === 'open' && !s.warn; });
    assert.ok(e, `${pid} found an open pick`);
    b.picks.push({ e: e.id, p: pid, t: 0 });
  }
  for (const p of players) {
    const bud = budgetOf(b, p.id, E);
    assert.equal(bud.count, 10);
    assert.ok(bud.left >= 0, `${p.id} stays within 95`);
    assert.equal(bud.over, 0);
    const groups = picksOf(b, p.id, E).map((e) => e.group);
    assert.equal(new Set(groups).size, groups.length, `${p.id} has one variant per species`);
    assert.equal(statusOf(b, g('banette'), p.id, E).state === 'open', false);
  }
  assert.equal(new Set(b.picks.map((x) => x.e)).size, 80);
});

test('budget hits exactly 0 on the last pick, then the roster is full', () => {
  // 9 picks for 86 points (4 x 20 + 6), the 10th costs exactly the 9 left
  const ids = ['incineroar', 'rillaboom', 'megacharizardy', 'megagengar', 'banette', 'bastiodon', 'beedrill', 'castform', 'chimecho'];
  const picks = ids.map((e) => ({ e, p: 'a' }));
  const b = board(picks);
  assert.ok(ids.every((id) => g(id)), 'test entries exist');
  const before = budgetOf(b, 'a', E);
  const spent = ids.reduce((a, id) => a + g(id).points, 0);
  assert.equal(before.left, 95 - spent);
  assert.equal(before.slotsLeft, 1);
  assert.equal(before.maxNext, before.left);
  const exact = R.entries.find((e) => e.points === before.left && statusOf(b, e, 'a', E).state === 'open');
  const pricier = R.entries.find((e) => e.points === before.left + 1);
  assert.ok(exact && pricier);
  assert.equal(statusOf(b, pricier, 'a', E).state, 'over');
  b.picks.push({ e: exact.id, p: 'a' });
  const after = budgetOf(b, 'a', E);
  assert.deepEqual([after.left, after.slotsLeft, after.maxNext, after.over], [0, 0, 0, 0]);
  assert.equal(statusOf(b, g('farfetchd') || g('audino'), 'a', E).reason, 'Roster is full');
});

test('switching 10 to 9 picks mid-draft flags the extra pick instead of hiding it', () => {
  const ten = ['banette', 'bastiodon', 'beedrill', 'castform', 'chimecho', 'absol', 'arbok', 'ariados', 'audino', 'barbaracle'];
  const b = board(ten.map((e) => ({ e, p: 'a' })), 9);
  const x = budgetOf(b, 'a', E);
  assert.equal(x.count, 10);
  assert.equal(x.slotsLeft, 0);
  assert.equal(x.over, 1);
  assert.equal(statusOf(b, g('incineroar'), 'a', E).state, 'over');
  assert.equal(budgetOf({ ...b, roster: 10 }, 'a', E).over, 0);
});

test('share link round-trip keeps players, picks, roster 9 and budget', () => {
  const b = { ...board([{ e: 'incineroar', p: 'a' }, { e: 'megacharizardy', p: 'b' }], 9), budget: 90 };
  const d = decodeBoard(encodeBoard(b), E);
  assert.deepEqual(d.players.map((p) => p.name), ['A', 'B']);
  assert.deepEqual(d.picks.map((x) => [x.e, x.p]), [['incineroar', 's0'], ['megacharizardy', 's1']]);
  assert.equal(d.roster, 9);
  assert.equal(d.budget, 90);
  assert.equal(d.dropped, 0);
  assert.equal(decodeBoard('not-a-board', E), null);
});

test('backup file: full round-trip, then unknown entries and players are dropped and counted', () => {
  const st = {
    board: { ...board([{ e: 'incineroar', p: 'a', t: 5 }, { e: 'rillaboom', p: 'b', t: 6 }], 9), budget: 95 },
    plans: [{ id: 'x1', name: 'Plan A', ids: ['incineroar', 'megagengar'] }, { id: 'x2', name: 'Rain', ids: [] }],
    activePlan: 'x2', wishlist: ['megagengar', 'rillaboom'], notes: { megagengar: { text: 'lead', tags: ['trick room'] } },
    order: { snake: false, offset: 2 },
  };
  const file = backupOf(st, new Date('2026-12-13T01:00:00Z'));
  assert.equal(file.kind, BACKUP_KIND);
  const r = readBackup(JSON.stringify(file), E);
  assert.deepEqual(r.board, st.board);
  assert.deepEqual(r.plans, st.plans);
  assert.equal(r.activePlan, 'x2');
  assert.deepEqual(r.wishlist, st.wishlist);
  assert.deepEqual(r.notes, st.notes);
  assert.deepEqual(r.order, st.order);
  assert.equal(r.saved, '2026-12-13T01:00:00.000Z');
  assert.equal(r.dropped, 0);
  const bad = JSON.parse(JSON.stringify(file));
  bad.board.picks.push({ e: 'pikachuworld', p: 'a' }, { e: 'gengar', p: 'zz' }, { e: 'incineroar', p: 'b' });
  bad.board.me = 'zz';
  bad.wishlist.push('notamon', 'rillaboom');
  bad.notes.notamon = { text: 'x' };
  const r2 = readBackup(JSON.stringify(bad), E);
  assert.equal(r2.board.picks.length, 2);
  assert.equal(r2.board.me, 'a');
  assert.deepEqual(r2.wishlist, ['megagengar', 'rillaboom']);
  assert.equal(r2.dropped, 6);
  assert.equal(readBackup('{"kind":"something else"}', E), null);
  assert.equal(readBackup('not json', E), null);
  assert.equal(readBackup(JSON.stringify({ kind: BACKUP_KIND, v: 1, board: { players: [] } }), E), null);
});

test('restoring a backup can be undone in full: plans, wishlist, notes and order come back too', () => {
  const st = {
    plans: [{ id: 'x1', name: 'Plan A', ids: ['incineroar'] }, { id: 'x2', name: 'Rain', ids: ['rillaboom'] }],
    activePlan: 'x2', wishlist: ['megagengar'], notes: { incineroar: { text: 'lead', tags: ['fake out'] } },
    order: { snake: false, offset: 3 },
  };
  const before = extrasOf(st);
  // the copy is deep: the restore below can't change it
  Object.assign(st, { plans: [{ id: 'r0', name: 'From file', ids: [] }], activePlan: 'r0', wishlist: [], notes: {}, order: { snake: true, offset: 0 } });
  st.plans[0].ids.push('rillaboom');
  assert.equal(before.plans.length, 2);
  // the history entry goes through a save and a reload as JSON
  const saved = JSON.parse(JSON.stringify(before));
  assert.equal(putExtras(st, saved), true);
  assert.deepEqual(st.plans, [{ id: 'x1', name: 'Plan A', ids: ['incineroar'] }, { id: 'x2', name: 'Rain', ids: ['rillaboom'] }]);
  assert.equal(st.activePlan, 'x2');
  assert.deepEqual(st.wishlist, ['megagengar']);
  assert.deepEqual(st.notes, { incineroar: { text: 'lead', tags: ['fake out'] } });
  assert.deepEqual(st.order, { snake: false, offset: 3 });
  // a damaged entry changes nothing it can't read, and never leaves the board without a plan
  const st2 = { plans: [{ id: 'k', name: 'Keep', ids: [] }], activePlan: 'k', wishlist: ['a'], notes: { a: { text: 'n', tags: [] } }, order: { snake: true, offset: 1 } };
  assert.equal(putExtras(st2, null), false);
  assert.equal(putExtras(st2, { plans: [], wishlist: 'x', notes: [], activePlan: 'gone' }), true);
  assert.deepEqual(st2.plans, [{ id: 'k', name: 'Keep', ids: [] }]);
  assert.equal(st2.activePlan, 'k');
  assert.deepEqual(st2.wishlist, ['a']);
  assert.deepEqual(st2.order, { snake: true, offset: 1 });
  // a saved board whose history holds a restore still loads, with the entry kept for Undo
  const raw = { v: 1, board: { players: [{ id: 'a', name: 'Me' }], me: 'a', picks: [] }, history: [{ op: 'board', prev: { players: [{ id: 'a', name: 'Me' }], picks: [] }, label: 'Restored a backup', t: 1, extras: saved }] };
  const m = migrateDraft(raw, { roster: 9, budget: 90 }, E, () => 'id1');
  assert.deepEqual(m.history[0].extras, saved);
});

test('coverage: super effective moves come from the real movepool, answers explain why', () => {
  const inc = g('incineroar');
  // Incineroar learns Fire moves: super effective on Grass, never on Water
  assert.ok(hitsType(ix, inc, F, 'Grass').moves.every((m) => ['Fire', 'Bug', 'Flying', 'Ice', 'Poison'].includes(m.type)));
  assert.match(hitsType(ix, inc, F, 'Grass').reason, /hit Grass 2×/);
  for (const m of superEffective(ix, inc, F, ['Water'])) assert.ok(['Grass', 'Electric'].includes(m.type));
  // Status moves and fixed-damage moves never count
  for (const e of R.entries.slice(0, 40)) {
    for (const m of superEffective(ix, e, F, ['Normal'])) assert.ok(m.bp > 0);
  }
  // Mega Charizard Y vs Rillaboom: resists Grass and hits it 2× with a Fire move
  const a = answers(ix, g('megacharizardy'), g('rillaboom'), F);
  assert.equal(a.resists, true);
  assert.equal(a.hit.x, 2);
  assert.match(a.reason, /Takes ¼× from Grass/);
  // sheet moves are named first
  const used = new Set(['Heat Wave']);
  assert.equal(answers(ix, g('megacharizardy'), g('rillaboom'), F, used).hit.move, 'Heat Wave');
  assert.equal(answers(ix, inc, inc, F), null);
});

test('usage keys: sheets that write "Floette" with Floettite count as Mega Floette', () => {
  const dex = JSON.parse(readFileSync(new URL('../public/data/dex.json', import.meta.url)));
  const { teams } = decode(JSON.parse(readFileSync(new URL('../public/data/teams-M-D.json', import.meta.url))), dex);
  const plain = teams.filter((t) => t.mons.some((m) => m.k === 'Floette' && m.item === 'Floettite')).length;
  const fixed = fixUsageKeys(ix, F, teams);
  assert.equal(fixed.filter((t) => t.mons.some((m) => m.k === 'Floette')).length, 0);
  const before = entryUsage(teams, R.entries).get('megafloette').n;
  assert.ok(plain > 0, 'the data still has "Floette" sheets');
  assert.ok(entryUsage(fixed, R.entries).get('megafloette').n > before);
  assert.equal(entryUsage(fixed, R.entries).get('floetteeternal').n, 0);
  assert.equal(fixUsageKeys(ix, F, []).length, 0);
  // decoded teams are shared: the originals keep their keys
  assert.ok(teams.some((t) => t.mons.some((m) => m.k === 'Floette')));
});

test('team card: priciest first, total and budget', () => {
  const d = teamCardData('Vin', [g('banette'), g('incineroar'), g('megacharizardy')], 95);
  assert.deepEqual(d.rows.map((r) => r.label), ['Incineroar', 'Mega Charizard Y', 'Banette']);
  assert.equal(d.spent, 41);
  assert.equal(d.rows[1].stone, 'Charizardite Y');
  assert.equal(d.count, 3);
});

test('next-pick limit keeps 1 point a slot; the cheapest entries still open only warn', () => {
  const ones = R.entries.filter((e) => e.points === 1);
  // another player has every 1-pointer: filling the other 5 slots now costs 2 points each
  const mine = ['incineroar', 'rillaboom', 'megacharizardy', 'megagengar'].map((e) => ({ e, p: 'a' }));
  const b = board([...mine, ...ones.map((e) => ({ e: e.id, p: 'b' }))]);
  const x = budgetOf(b, 'a', E);
  assert.equal(x.left, 15);
  assert.equal(x.slotsLeft, 6);
  assert.equal(x.maxNext, 15 - 5); // the league's rule: keep 1 point for each other slot
  assert.equal(x.safeNext, 15 - 5 * 2); // what still fills the roster from what is open right now
  const open = (pts) => R.entries.find((e) => e.points === pts && ['open', 'over'].includes(statusOf(b, e, 'a', E).state));
  assert.deepEqual(statusOf(b, open(5), 'a', E), { state: 'open' });
  const tight = statusOf(b, open(10), 'a', E);
  assert.equal(tight.state, 'open');
  assert.match(tight.warn, /cost 10 for your other 5 slots, and this would leave 5/);
  const over = statusOf(b, open(11), 'a', E);
  assert.equal(over.state, 'over');
  assert.match(over.reason, /Costs 11; you have 15 points left and must keep 1 for each of your other 5 slots, so you can spend up to 10/);
  // a tight pick is never suggested
  assert.equal(bestAvailable([open(10)], b, 'a', E, new Map()).length, 0);
  assert.equal(wishNext([open(10).id, open(5).id], b, 'a', E)?.points, 5);
});

/** A late-draft board: player a has `ids`, player b holds every entry cheaper than `floor` (except a's). */
function lateBoard(ids, floor) {
  const picks = ids.map((e) => ({ e, p: 'a' }));
  const own = new Set(ids);
  for (const e of R.entries) if (e.points < floor && !own.has(e.id)) picks.push({ e: e.id, p: 'b' });
  return board(picks);
}

test('last picks: 6 points left with 2 slots can take up to 5, and the 10th pick can spend all 6', () => {
  // 8 picks for 89 points: 4 x 20, three 1-pointers and a 6-pointer
  const seven = ['incineroar', 'megacharizardy', 'megagengar', 'megafloette', 'banette', 'castform', 'chimecho'];
  const filler = R.entries.find((e) => e.points === 6 && !seven.some((id) => g(id).group === e.group));
  assert.ok(seven.every((id) => g(id)) && filler, 'test entries exist');
  const ids = [...seven, filler.id];
  assert.equal(ids.reduce((a, id) => a + g(id).points, 0), 89);
  // every 1- and 2-pointer is gone, so the cheapest entry still open costs 3
  const b = lateBoard(ids, 3);
  const x = budgetOf(b, 'a', E);
  assert.deepEqual([x.left, x.slotsLeft, x.maxNext, x.safeNext], [6, 2, 5, 3]);
  const open = (pts) => R.entries.find((e) => e.points === pts && ['open', 'over'].includes(statusOf(b, e, 'a', E).state));
  const five = open(5);
  const s5 = statusOf(b, five, 'a', E);
  assert.equal(s5.state, 'open', 'the reported bug: a 5-pointer was refused with "can spend up to 3"');
  assert.ok(s5.warn);
  assert.deepEqual(statusOf(b, open(3), 'a', E), { state: 'open' });
  assert.equal(statusOf(b, open(6), 'a', E).state, 'over');
  // take a 3: the 10th pick may spend every point left
  b.picks.push({ e: open(3).id, p: 'a' });
  const y = budgetOf(b, 'a', E);
  assert.deepEqual([y.count, y.left, y.slotsLeft, y.maxNext, y.safeNext], [9, 3, 1, 3, 3]);
  assert.deepEqual(statusOf(b, open(3), 'a', E), { state: 'open' });
  assert.equal(statusOf(b, open(4), 'a', E).state, 'over');
  assert.match(statusOf(b, open(4), 'a', E).reason, /^Costs 4; you have 3 points left$/);
});

test('10th pick: 6 points left takes a 6-pointer with no warning, even with every cheap entry gone', () => {
  const nine = ['incineroar', 'megacharizardy', 'megagengar', 'megafloette', 'banette', 'castform', 'chimecho', 'beedrill'];
  const spent = nine.reduce((a, id) => a + g(id).points, 0);
  const ninth = R.entries.find((e) => e.points === 89 - spent && !nine.some((id) => g(id).group === e.group));
  assert.ok(ninth);
  const b = lateBoard([...nine, ninth.id], 6);
  const x = budgetOf(b, 'a', E);
  assert.deepEqual([x.count, x.left, x.slotsLeft, x.maxNext], [9, 6, 1, 6]);
  const six = R.entries.find((e) => e.points === 6 && statusOf(b, e, 'a', E).state === 'open');
  assert.deepEqual(statusOf(b, six, 'a', E), { state: 'open' });
});

const tpl = JSON.parse(readFileSync(new URL('../public/data/league-templates.json', import.meta.url)));
const LEAGUE = ['Karyl', 'Woody', 'Nanda', 'Jasper', 'Joshua', 'Chester', 'Xin Liang', 'Reuben', 'Jeron', 'Wai Chun', 'Darren', 'Russell', 'Vincent', 'Jordan'];

test('league templates hold no code and nothing to check a code against', () => {
  assert.equal(tpl.version, 3);
  for (const t of tpl.templates) {
    assert.equal('code' in t, false);
    assert.equal('hash' in t, false);
    assert.ok(t.id);
  }
  // No 64-hex string (an old-style hash) anywhere in the file.
  assert.doesNotMatch(JSON.stringify(tpl), /[0-9a-f]{64}/);
});

/** A stand-in for the server: answers like functions/api/league-code.js for one made-up code. */
function fakeServer(secret, id, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    const { code } = JSON.parse(init.body);
    const ok = code === secret;
    return { ok, status: ok ? 200 : 404, json: async () => (ok ? { id } : { error: 'no_match' }) };
  };
}

test('checkLeagueCode: posts the code with spaces dropped and capitals, gives the id or null', async () => {
  const secret = `T${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const calls = [];
  const f = fakeServer(secret, 'x', calls);
  assert.equal(await checkLeagueCode(` ${secret.toLowerCase().slice(0, 3)} ${secret.slice(3)} `, f), 'x');
  assert.equal(calls[0].url, LEAGUE_CODE_URL);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), { code: secret });
  assert.equal(await checkLeagueCode(`${secret}9`, f), null);
  const before = calls.length;
  for (const c of ['', '   ', null, undefined]) assert.equal(await checkLeagueCode(c, f), null);
  assert.equal(calls.length, before, 'an empty code never reaches the server');
});

test('checkLeagueCode: a failed check throws instead of saying the code is wrong', async () => {
  const down = async () => ({ ok: false, status: 503, json: async () => ({ error: 'not_set_up' }) });
  await assert.rejects(checkLeagueCode('ABC', down), /503/);
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(checkLeagueCode('ABC', offline), /Failed to fetch/);
  const odd = async () => ({ ok: true, status: 200, json: async () => ({ id: 7 }) });
  assert.equal(await checkLeagueCode('ABC', odd), null);
});

test('findTemplate: the server answer picks the template by id; unknown ids and empty lists give null', async () => {
  const file = { templates: [{ id: 'x', name: 'T', players: ['A'] }] };
  assert.equal((await findTemplate(file, 'anything', async () => 'x'))?.name, 'T');
  assert.equal(await findTemplate(file, 'anything', async () => 'gone'), null);
  assert.equal(await findTemplate(file, 'anything', async () => null), null);
  let asked = false;
  assert.equal(await findTemplate(null, 'anything', async () => { asked = true; return 'x'; }), null);
  assert.equal(asked, false, 'no templates: nothing to unlock, so the server is not asked');
  await assert.rejects(findTemplate(file, 'anything', async () => { throw new Error('down'); }), /down/);
  assert.equal(templateById(file, 'x').name, 'T');
  assert.equal(templateById(file, 'nope'), null);
});

test('normCode: spaces dropped, capitals', () => {
  assert.equal(normCode(' ab c\t1 '), 'ABC1');
  assert.equal(normCode(null), '');
});

test('the league template: Reg M-D, the league budget and roster', () => {
  const t = templateById(tpl, 'league-1');
  assert.equal(t.format, 'M-D');
  assert.equal(t.budget, lg.budget);
  assert.equal(t.roster, lg.roster);
});

test('boardFromTemplate: the 14 league players in roster order, no picks, nobody chosen as me', () => {
  const b = boardFromTemplate(templateById(tpl, 'league-1'), (i) => `p${i + 1}`);
  assert.deepEqual(b.players.map((p) => p.name), LEAGUE);
  assert.equal(new Set(b.players.map((p) => p.id)).size, 14);
  assert.deepEqual(b.picks, []);
  assert.equal(b.me, '');
  assert.equal(b.budget, 95);
  assert.equal(b.roster, 10);
});

test('migrateDraft never loses saved progress: unknown entries are parked and come back with their entry', () => {
  const ids = (() => { let n = 0; return () => `id${++n}`; })();
  const save = {
    v: 1, enabled: true, league: { id: 'league-1', name: 'League draft' },
    board: { players: [{ id: 'p1', name: 'Me' }, { id: 'p2', name: 'Sam' }], me: 'p1', roster: 10, budget: 95,
      picks: [{ e: 'incineroar', p: 'p1' }, { e: 'gone', p: 'p2' }] },
    plans: [{ id: 'x', name: 'Plan A', ids: ['rillaboom', 'gone'] }], activePlan: 'x',
    wishlist: ['kingambit', 'gone'], notes: { kingambit: { text: 'hi' }, gone: { text: 'x' } },
  };
  const m = migrateDraft(save, lg, E, ids);
  assert.deepEqual(m.board.picks, [{ e: 'incineroar', p: 'p1' }]);
  assert.deepEqual(m.parked, { picks: [{ e: 'gone', p: 'p2' }], plans: { x: ['gone'] }, wishlist: ['gone'], notes: { gone: { text: 'x' } } });
  assert.deepEqual(m.league, save.league);
  // saved again and read by a version that knows the entry: everything is back where it was
  const back = migrateDraft(JSON.parse(JSON.stringify(m)), lg, new Map([...E, ['gone', { id: 'gone' }]]), ids);
  assert.deepEqual(back.board.picks, save.board.picks);
  assert.deepEqual(back.plans[0].ids, ['rillaboom', 'gone']);
  assert.deepEqual(back.wishlist, ['kingambit', 'gone']);
  assert.deepEqual(Object.keys(back.notes).sort(), ['gone', 'kingambit']);
  assert.equal('parked' in back, false);
});

test('saved progress keeps its storage keys (changing one would look like lost progress)', () => {
  const src = (f) => readFileSync(new URL(`../public/js/${f}`, import.meta.url), 'utf8');
  assert.match(src('tools/tb-draft.js'), /DRAFT_KEY = 'metalens\.draft\.v1'/);
  assert.match(src('tools/teambuilder.js'), /STORE_KEY = 'metalens\.teambuilder\.v1'/);
});

test('removePlayer: their picks go back to the pool, me is cleared when it was them', () => {
  const board = { players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], me: 'b', roster: 10, budget: 95,
    picks: [{ e: 'incineroar', p: 'a' }, { e: 'rillaboom', p: 'b' }, { e: 'kingambit', p: 'b' }] };
  const { board: nb, released } = removePlayer(board, 'b');
  assert.equal(released, 2);
  assert.deepEqual(nb.players.map((p) => p.id), ['a']);
  assert.deepEqual(nb.picks, [{ e: 'incineroar', p: 'a' }]);
  assert.equal(nb.me, '');
  assert.equal(board.picks.length, 3); // the old board is untouched (undo keeps it)
  assert.equal(removePlayer(board, 'a').board.me, 'b');
});

test('migrateDraft: v1.18 saves keep every pick, plan, wish and note; draft mode turns on; unknown entries are parked', () => {
  const ids = (() => { let n = 0; return () => `id${++n}`; })();
  const fresh = migrateDraft(null, lg, E, ids);
  assert.equal(fresh.enabled, false);
  assert.equal(fresh.ui.sort, 'pts');
  const old = {
    v: 1, board: { players: [{ id: 'p1', name: 'Me' }, { id: 'p2', name: 'Sam' }], me: 'p1', roster: 10, budget: 95,
      picks: [{ e: 'incineroar', p: 'p1' }, { e: 'nope', p: 'p2' }] },
    history: Array.from({ length: HISTORY_MAX + 20 }, (_, i) => ({ op: 'take', i })),
    plans: [{ id: 'x', name: 'Plan A', ids: ['rillaboom', 'gone'] }], activePlan: 'x',
    wishlist: ['kingambit', 'gone'], notes: { kingambit: { text: 'hi', tags: ['a'] }, gone: { text: 'x' } },
    order: { snake: false, offset: 2 }, hideTaken: true, sort: 'az',
  };
  const m = migrateDraft(old, lg, E, ids);
  assert.equal(m.enabled, true);
  assert.deepEqual(m.board.picks, [{ e: 'incineroar', p: 'p1' }]);
  assert.deepEqual(m.plans[0].ids, ['rillaboom']);
  assert.equal(m.activePlan, 'x');
  assert.deepEqual(m.wishlist, ['kingambit']);
  assert.deepEqual(Object.keys(m.notes), ['kingambit']);
  assert.deepEqual(m.order, { snake: false, offset: 2 });
  assert.equal(m.history.length, HISTORY_MAX);
  assert.equal(m.ui.show, 'avail');
  assert.equal(m.ui.sort, 'name');
  assert.equal('hideTaken' in m, false);
  // a v1.19 save keeps its own enabled flag and UI
  const again = migrateDraft({ ...m, enabled: false, ui: { ...m.ui, chips: [{ kind: 'type', value: 'Fire' }, 'junk'] } }, lg, E, ids);
  assert.equal(again.enabled, false);
  assert.deepEqual(again.ui.chips, [{ kind: 'type', value: 'Fire' }]);
  // a one-player board with no picks (never used) stays off
  assert.equal(migrateDraft({ v: 1, board: { players: [{ id: 'p1', name: 'Me' }], picks: [] } }, lg, E, ids).enabled, false);
  assert.deepEqual(Object.keys(draftDefaults(lg, ids)).sort(), Object.keys(m).filter((k) => k !== 'parked').sort());
});

test('draftReadable: only a v1 save with players is used; anything else is kept aside by the tool', () => {
  assert.equal(draftReadable(null), false);
  assert.equal(draftReadable({ v: 2, board: { players: [{ id: 'p1' }] } }), false);
  assert.equal(draftReadable({ v: 1, board: { players: [] } }), false);
  assert.equal(draftReadable({ v: 1, board: { players: [{ id: 'p1', name: 'Me' }] } }), true);
});
