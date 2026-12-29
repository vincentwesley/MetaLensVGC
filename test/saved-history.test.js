// Saved progress survives every version (Vin's rule: a player's saved teams and draft board are never lost).
// Each fixture below is the shape a released version wrote to localStorage, taken from that version's own save code
// (git history of tools/draft.js, tools/tb-draft.js and tools/teambuilder.js). Today's loaders must open every one of
// them with nothing lost, and a damaged save must neither crash the loader nor be thrown away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indexData, sortDocs, blankSet } from '../public/js/lib/teambuilder.js';
import { resolveEntries, migrateDraft, draftReadable, putExtras } from '../public/js/lib/draft.js';

const tb = JSON.parse(readFileSync(new URL('../public/data/teambuilder.json', import.meta.url)));
const lg = JSON.parse(readFileSync(new URL('../public/data/draft-league.json', import.meta.url)));
const ix = indexData(tb);
const F = ix.formatById.get('M-D');
const E = new Map(resolveEntries(ix, lg.entries, F).entries.map((e) => [e.id, e]));
const ids = () => { let n = 0; return () => `id${++n}`; };
const roundTrip = (x) => JSON.parse(JSON.stringify(x)); // what localStorage does to every save

// v1.16.0 (12 Dec, the first Draft tab): defaultState() of tools/draft.js, with a used board.
const v116 = {
  v: 1,
  board: { players: [{ id: 'p1', name: 'Me' }, { id: 'p2', name: 'Ash' }], me: 'p1', roster: 10, budget: 95,
    picks: [{ e: 'incineroar', p: 'p1' }, { e: 'rillaboom', p: 'p2' }, { e: 'kingambit', p: 'p1' }] },
  history: [
    { op: 'take', e: 'incineroar', p: 'p1', t: 1 }, { op: 'take', e: 'rillaboom', p: 'p2', t: 2 },
    { op: 'release', e: 'whimsicott', p: 'p2', t: 3 }, { op: 'bulk', list: ['kingambit'], t: 4 },
  ],
  plans: [{ id: 'pa', name: 'Plan A', ids: ['incineroar', 'rillaboom'] }, { id: 'pb', name: 'Rain', ids: ['kingambit'] }],
  activePlan: 'pb', hideTaken: true, sort: 'cost', howto: false,
};
// v1.17.0: + wishlist, notes with tags, draft order.
const v117 = { ...roundTrip(v116), wishlist: ['whimsicott', 'kingambit'],
  notes: { whimsicott: { text: 'Tailwind + Encore', tags: ['support', 'redirect'] } }, order: { snake: false, offset: 1 } };
// v1.19.0 (draft mode inside the Teambuilder): + enabled, league {code, name} (the typed code), ui.
const v119 = { ...roundTrip(v117), enabled: true, league: { code: 'leaguea1', name: 'leaguea1' },
  ui: { tab: 'mine', sort: 'use', dir: -1, q: 'gar', chips: [{ kind: 'type', value: 'Fire' }], show: 'avail' } };
delete v119.hideTaken; delete v119.sort;
// v1.23.5: a restored backup keeps the board and the extras it replaced in history, for Undo.
const v1235 = { ...roundTrip(v119), league: { id: null, name: 'League draft' },
  history: [...v119.history, { op: 'board', prev: roundTrip(v119.board), label: 'Restored a backup', t: 5,
    extras: { plans: roundTrip(v119.plans), activePlan: 'pa', wishlist: ['whimsicott'], notes: {}, order: { snake: true, offset: 0 } } }] };

const picks = (st) => st.board.picks.map((p) => `${p.e}:${p.p}`);

for (const [name, save] of [['v1.16', v116], ['v1.17', v117], ['v1.19', v119], ['v1.23.5', v1235]]) {
  test(`draft board saved by ${name} opens with every pick, plan, wish and note`, () => {
    assert.equal(draftReadable(roundTrip(save)), true);
    const m = migrateDraft(roundTrip(save), lg, E, ids());
    assert.deepEqual(picks(m), picks(save));
    assert.deepEqual(m.board.players, save.board.players);
    assert.equal(m.board.me, 'p1');
    assert.deepEqual(m.plans.map((p) => [p.id, p.ids]), save.plans.map((p) => [p.id, p.ids]));
    assert.equal(m.activePlan, save.activePlan);
    assert.deepEqual(m.wishlist, save.wishlist || []);
    assert.deepEqual(m.notes, save.notes || {});
    if (save.order) assert.deepEqual(m.order, save.order);
    assert.deepEqual(m.history, save.history);
    assert.equal(m.enabled, true); // a used board opens in draft mode
    assert.equal(m.parked, undefined); // every entry is known: nothing parked
    // saving it and loading it again changes nothing
    assert.deepEqual(migrateDraft(roundTrip(m), lg, E, ids()), roundTrip(m));
  });
}

test('v1.16 list settings carry over: hidden taken entries and the cost sort', () => {
  const m = migrateDraft(roundTrip(v116), lg, E, ids());
  assert.equal(m.ui.show, 'avail');
  assert.equal(m.ui.sort, 'pts'); // 'cost' was the points sort
  assert.equal(m.howto, false);
});

test('undoing a v1.23.5 restore after loading brings the replaced plans and wishlist back', () => {
  const m = migrateDraft(roundTrip(v1235), lg, E, ids());
  const h = m.history.at(-1);
  m.board = h.prev;
  assert.equal(putExtras(m, h.extras), true);
  assert.deepEqual(m.wishlist, ['whimsicott']);
  assert.equal(m.activePlan, 'pa');
});

test('a damaged draft save never crashes the loader, and a board with no real player is kept aside, not used', () => {
  const lgP = { roster: 10, budget: 95 };
  const bad = roundTrip(v119);
  bad.plans = [null, ...bad.plans, 'x'];
  bad.board.players = [null, ...bad.board.players];
  const m = migrateDraft(bad, lgP, E, ids());
  assert.deepEqual(m.plans.map((p) => p.id), ['pa', 'pb']);
  assert.deepEqual(m.board.players.map((p) => p.id), ['p1', 'p2']);
  assert.deepEqual(picks(m), picks(v119));
  // only null players: unreadable, so the tool copies the save aside (keepUnreadable) before starting a new board
  assert.equal(draftReadable({ v: 1, board: { players: [null], picks: [{ e: 'incineroar', p: 'p1' }] } }), false);
});

// Teambuilder library (metalens.teambuilder.v1). v1.18.0 wrote { v, docs, current }; v1.19.0 added ui and parked.
const set = (name) => blankSet(ix.byId.get(name), F, ix);
const tbV118 = { v: 1, current: 'd2', docs: [
  { id: 'd1', kind: 'team', format: 'M-D', name: 'Rain', sets: [set('pelipper'), set('kingambit')], updated: 1 },
  { id: 'd2', kind: 'box', format: 'M-C', name: 'Old box', sets: [set('incineroar')], updated: 2 },
] };
const has = (f) => ix.formatById.has(f);

test('teambuilder library saved by v1.18 opens with every team and box', () => {
  const lib = roundTrip(tbV118);
  const { docs, parked } = sortDocs(lib.docs, lib.parked, has);
  assert.deepEqual(docs, tbV118.docs.filter((d) => has(d.format)));
  assert.deepEqual([...docs, ...parked].map((d) => d.id).sort(), ['d1', 'd2']);
});

test('a damaged team is parked in the save, never dropped, and the rest still open', () => {
  const lib = roundTrip(tbV118);
  lib.docs.push(
    { id: 'bad1', kind: 'team', format: 'M-D', name: 'No sets', sets: null },
    { id: 'bad2', kind: 'team', format: 'M-D', name: 'Odd set', sets: [null, set('pelipper')] },
    { id: 'gone', kind: 'team', format: 'Z-Z', name: 'Future format', sets: [] },
    null, 'junk',
  );
  const first = sortDocs(lib.docs, lib.parked, has);
  assert.ok(first.docs.every((d) => Array.isArray(d.sets)));
  assert.deepEqual(first.parked.map((d) => d.id).sort(), ['bad1', 'bad2', 'gone'].concat(has('M-C') ? [] : ['d2']).sort());
  // parked docs are written back with the library and come back on the next load
  const again = sortDocs(first.docs, roundTrip(first.parked), has);
  assert.deepEqual(again, roundTrip(first));
  // a version that offers the format opens the parked team again
  const later = sortDocs(again.docs, again.parked, (f) => has(f) || f === 'Z-Z');
  assert.ok(later.docs.some((d) => d.id === 'gone'));
});

test('a saved pick, wish or note for an entry this league no longer lists is parked in the save, not lost', () => {
  const s = roundTrip(v119);
  s.wishlist.push('amoonguss');
  s.notes.amoonguss = { text: 'Spore', tags: [] };
  const m = migrateDraft(s, lg, E, ids());
  assert.deepEqual(m.parked.wishlist, ['amoonguss']);
  assert.deepEqual(m.parked.notes.amoonguss, { text: 'Spore', tags: [] });
  // once the entry is back, it returns to the wishlist and notes
  const back = new Map([...E, ['amoonguss', { id: 'amoonguss', pts: 1 }]]);
  const m2 = migrateDraft(roundTrip(m), lg, back, ids());
  assert.ok(m2.wishlist.includes('amoonguss'));
  assert.equal(m2.notes.amoonguss.text, 'Spore');
});

test('a damaged part of a saved board falls back alone: the board opens, and Undo never puts a broken one in its place', () => {
  const s = roundTrip(v1235);
  const good = s.history.length;
  s.history.push(null, 'x', { op: 'release' }, { op: 'board', label: 'Cleared', prev: null, t: 1 }, { op: 'board', label: 'Cleared', prev: { players: [{ id: 'p1', name: 'Me' }], picks: 0 }, t: 1 },
    { op: 'board', label: 7, prev: roundTrip(v119.board), t: 1 }, { op: 'bulk', t: 1 }, { op: 'later', t: 1 });
  s.board.roster = 1e9;
  s.board.budget = '95';
  s.board.players.push({ id: 'p9', name: { a: 1 } });
  s.plans[0].name = null;
  const m = migrateDraft(s, lg, E, ids());
  assert.equal(m.history.length, good);
  assert.deepEqual([m.board.roster, m.board.budget], [lg.roster, lg.budget]);
  assert.deepEqual(m.board.players.map((p) => p.name), ['Me', 'Ash', 'Player 3']);
  assert.deepEqual(m.board.picks, v119.board.picks);
  assert.deepEqual(m.plans[0].ids, s.plans[0].ids);
});
