import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGULATIONS, REG_IDS, VGC_IDS, SHOWDOWN_IDS, inWindow, regForDate, listedRegs, pickCurrent, previousVgcReg, MIN_CURRENT_TEAMS } from '../scripts/lib/regs.js';
import { MIN_RULES_SHARE } from '../scripts/sources/limitless.js';
import { rulesEvidence } from '../public/js/lib/newcomers.js';
import { trimMon, rollingMonths, keepNewest } from '../scripts/sources/ladder.js';

test('showdown regs have no window and never match a date', () => {
  assert.deepEqual(SHOWDOWN_IDS, ['ND', 'NDD']);
  assert.deepEqual(VGC_IDS, ['M-A', 'M-B', 'M-C', 'M-D']);
  assert.equal(REG_IDS.length, 6);
  for (const id of SHOWDOWN_IDS) {
    assert.equal(REGULATIONS[id].start, undefined);
    assert.equal(REGULATIONS[id].level, 100);
    assert.equal(inWindow('2026-10-01', id), false);
  }
  for (const d of ['2026-04-08', '2026-07-01', '2026-10-01', '2030-01-01']) assert.notEqual(regForDate(d), 'ND');
  assert.equal(regForDate('2026-10-01'), 'M-C');
});

test('M-D: 2026-12-02 (the day M-C ends) to 2027-03-03, exclusive', () => {
  assert.equal(regForDate('2026-12-01'), 'M-C');
  assert.equal(regForDate('2026-12-02'), 'M-D');
  assert.equal(regForDate('2027-03-02'), 'M-D');
  assert.equal(regForDate('2027-03-03'), null); // announced end; the next regulation gets its own entry
  assert.equal(inWindow('2026-12-01', 'M-D'), false);
  assert.equal(previousVgcReg('M-D'), 'M-C');
  assert.equal(previousVgcReg('M-A'), null);
  assert.equal(previousVgcReg('ND'), null);
});

test('M-D additions: 24 Pokémon and 12 items (Showdown M-C banlist), the four new Mega Stones among them', () => {
  const add = REGULATIONS['M-D'].additions;
  assert.equal(add.species.length, 24);
  assert.equal(add.items.length, 12);
  for (const stone of ['Heatranite', 'Latiasite', 'Latiosite', 'Tatsugirinite']) assert.ok(add.items.includes(stone));
});

test('rulesEvidence: share of lists carrying a species (any forme) or item only the new rules allow', () => {
  const add = REGULATIONS['M-D'].additions;
  const row = (...mons) => ({ mons: mons.map(([species, item]) => ({ species, item })) });
  const rows = [
    row(['Incineroar', 'Sitrus Berry'], ['Tatsugiri-Curly', 'Tatsugirinite']), // forme of an addition
    row(['Rillaboom', 'Assault Vest']), // item addition
    row(['Kingambit', 'Life Orb'], ['Porygon2', 'Eviolite']), // Porygon2 is not Porygon-Z
    row(['Sneasler', null]),
  ];
  assert.deepEqual(rulesEvidence(rows, add), { lists: 4, withNew: 2, share: 0.5 });
  assert.ok(rulesEvidence(rows, add).share >= MIN_RULES_SHARE);
  assert.deepEqual(rulesEvidence([], add), { lists: 0, withNew: 0, share: 0 });
  assert.equal(rulesEvidence(rows.slice(2), add).withNew, 0);
});

test('listedRegs: a VGC regulation is listed from its start date; Showdown regs always', () => {
  assert.deepEqual(listedRegs('2026-11-24'), ['M-A', 'M-B', 'M-C', 'ND', 'NDD']);
  assert.deepEqual(listedRegs('2026-12-02'), ['M-A', 'M-B', 'M-C', 'M-D', 'ND', 'NDD']);
});

test('pickCurrent: a new regulation becomes the default only once it has MIN_CURRENT_TEAMS teams', () => {
  const regs = (md) => [{ id: 'M-B', family: 'vgc', teams: 900 }, { id: 'M-C', family: 'vgc', teams: 15000 }, { id: 'ND', family: 'showdown', teams: 0 },
    ...(md == null ? [] : [{ id: 'M-D', family: 'vgc', teams: md }])];
  assert.equal(pickCurrent(regs(null)), 'M-C'); // before M-D starts
  assert.equal(pickCurrent(regs(0)), 'M-C'); // first days, no results yet
  assert.equal(pickCurrent(regs(MIN_CURRENT_TEAMS - 1)), 'M-C');
  assert.equal(pickCurrent(regs(MIN_CURRENT_TEAMS)), 'M-D');
  assert.equal(pickCurrent([{ id: 'M-A', family: 'vgc', teams: 0 }]), 'M-A');
  assert.equal(pickCurrent([]), null);
});

test('trimMon keeps top 12 Tera Types as fractions; empty for Champions', () => {
  const raw = { usage: 0.1, 'Raw count': 5, 'Tera Types': { Fire: 3, Water: 1 } };
  assert.deepEqual(trimMon(raw, null).teraTypes, { Fire: 0.75, Water: 0.25 });
  const many = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`T${i}`, i + 1]));
  assert.equal(Object.keys(trimMon({ usage: 1, 'Tera Types': many }, null).teraTypes).length, 12);
  assert.deepEqual(trimMon({ usage: 1 }, null).teraTypes, {});
});

test('rollingMonths probes the current month + 3 before (across a year boundary); keepNewest keeps the 3 newest published', () => {
  assert.deepEqual(rollingMonths(new Date('2027-01-15T00:00:00Z')), ['2026-10', '2026-11', '2026-12', '2027-01']);
  // Smogon has published up to 2026-10 on 2026-11-25: the window is Aug-Oct, not Sep-Nov.
  const published = ['2026-08', '2026-09', '2026-10'].map((month) => ({ month }));
  assert.deepEqual(keepNewest([{ month: '2026-07' }, ...published]).map((m) => m.month), ['2026-08', '2026-09', '2026-10']);
  assert.deepEqual(keepNewest(published.slice(1)).map((m) => m.month), ['2026-09', '2026-10']);
});

test('trimMon counters: object, array, empty shapes; n<30 dropped', () => {
  const c = (o) => trimMon({ 'Checks and Counters': o }, null).counters;
  assert.deepEqual(c({ Incineroar: { n: 100, p: 0.6, d: 0.05 }, Rare: { n: 5, p: 0.9, d: 0.1 } }), { Incineroar: [0.6, 0.05, 100] });
  assert.deepEqual(c({ Incineroar: [0.6, 0.05] }), { Incineroar: [0.6, 0.05, undefined] });
  assert.deepEqual(c({}), {});
});

test('trimMon (ladder v2): moves and teammates are shares of the Pokémon\'s sets, not of slots', () => {
  // 10 sets (abilities/items sum to 10), 4 move slots each ("" pads), up to 5 teammates each: Smogon's chaos shape.
  const raw = {
    usage: 0.5, 'Raw count': 10,
    Abilities: { grassysurge: 10 }, Items: { miracleseed: 6, '': 4 },
    Moves: { grassyglide: 10, fakeout: 9, woodhammer: 8, uturn: 7, protect: 4, '': 2 },
    Teammates: { Incineroar: 9, Sneasler: 5, Kingambit: 3 },
  };
  const t = trimMon(raw, null);
  assert.deepEqual(t.moves, { grassyglide: 1, fakeout: 0.9, woodhammer: 0.8, uturn: 0.7, protect: 0.4 });
  assert.deepEqual(t.teammates, { Incineroar: 0.9, Sneasler: 0.5, Kingambit: 0.3 });
  assert.deepEqual(t.items, { miracleseed: 0.6, '': 0.4 }); // one per set: unchanged
  // no ability / item table: 4 move slots per set
  assert.deepEqual(trimMon({ usage: 1, Moves: { protect: 2, '': 6 } }, null).moves, { protect: 1 });
});
