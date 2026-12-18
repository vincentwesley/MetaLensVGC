import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  decode, filterTeams, previousPeriod, usage, kpis, typeUsage, attackingTypes,
  weaknesses, archetypeSplit, archetypeMatrix, coUsage, cores, speciesDetail,
  weekly, movers, atMinN, countrySplit, changeVsPrev, speedTiers, closestTeams, toCSV, toJSONRows,
} from '../public/js/lib/aggregate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const file = JSON.parse(readFileSync(join(__dirname, 'fixtures/teams-sample.json'), 'utf8'));
const dex = JSON.parse(readFileSync(join(__dirname, 'fixtures/dex-sample.json'), 'utf8'));
const { teams, events, matches } = decode(file, dex);

test('decode: shape, ids, keys, topCut', () => {
  assert.equal(teams.length, 143);
  assert.equal(events.length, 1);
  assert.ok(matches.length > 0);
  const t0 = teams[0];
  assert.equal(t0.id, `${events[0].id}:${t0.player.toLowerCase().replace(/[^a-z0-9]+/g, '')}`);
  assert.equal(new Set(teams.map((t) => t.id)).size, teams.length);
  assert.equal(t0.keys.length, 6);
  assert.ok(t0.species instanceof Set);
  assert.ok(Array.isArray(t0.arch) && t0.arch.length >= 1);
  // placing 1 -> definitely top cut
  const winner = teams.find((t) => t.placing === 1);
  assert.ok(winner.topCut);
});

test('decode: Mega form key derived from held stone matching megaOf', () => {
  const t0 = teams[0];
  assert.ok(t0.keys.includes('Swampert-Mega'));
  const swampert = t0.mons.find((m) => m.s === 'Swampert');
  assert.equal(swampert.k, 'Swampert-Mega');
  assert.equal(swampert.mega, true);
});

test('usage: pct sums are consistent with n/teams.length, sorted desc by n', () => {
  const rows = usage(teams);
  for (const r of rows) assert.ok(Math.abs(r.pct - r.n / teams.length) < 1e-9);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].n >= rows[i].n);
  // every row's win% games count matches w+l, CI bounds sane
  for (const r of rows) {
    if (r.winPct != null) {
      assert.ok(r.ci[0] <= r.winPct && r.winPct <= r.ci[1] + 1e-9);
    } else {
      assert.equal(r.w + r.l, 0);
    }
  }
});

test('filterTeams: species chip, then negated species chip flips the count', () => {
  const withGarchomp = filterTeams(teams, {}, [{ kind: 'species', value: 'Garchomp', neg: false }], dex);
  const withoutGarchomp = filterTeams(teams, {}, [{ kind: 'species', value: 'Garchomp', neg: true }], dex);
  assert.ok(withGarchomp.length > 0);
  assert.equal(withGarchomp.length + withoutGarchomp.length, teams.length);
  for (const t of withGarchomp) assert.ok(t.keys.includes('Garchomp'));
  for (const t of withoutGarchomp) assert.ok(!t.keys.includes('Garchomp'));
});

test('filterTeams: chips AND together (species + item)', () => {
  const rows = usage(teams);
  const commonKey = rows[0].key;
  const withSpecies = filterTeams(teams, {}, [{ kind: 'species', value: commonKey, neg: false }], dex);
  const item = withSpecies[0].mons.find((m) => m.k === commonKey).item;
  const combo = filterTeams(teams, {}, [
    { kind: 'species', value: commonKey, neg: false },
    { kind: 'item', value: item, neg: false },
  ], dex);
  assert.ok(combo.length <= withSpecies.length);
  for (const t of combo) {
    assert.ok(t.keys.includes(commonKey));
    assert.ok(t.mons.some((m) => m.item === item));
  }
});

test('filterTeams: place=topcut and tiers filter', () => {
  const topcut = filterTeams(teams, { place: 'topcut' }, [], dex);
  for (const t of topcut) assert.ok(t.topCut);
  const onlineOnly = filterTeams(teams, { tiers: ['online'] }, [], dex);
  assert.equal(onlineOnly.length, 0); // fixture event's tier is "regional"
  const regionalOnly = filterTeams(teams, { tiers: ['regional'] }, [], dex);
  assert.equal(regionalOnly.length, teams.length);
});

test('filterTeams: core chip requires all keys present', () => {
  const rows = usage(teams);
  const [a, b] = [rows[0].key, rows[1].key];
  const core = filterTeams(teams, {}, [{ kind: 'core', value: [a, b], neg: false }], dex);
  for (const t of core) {
    assert.ok(t.keys.includes(a));
    assert.ok(t.keys.includes(b));
  }
});

test('kpis: sane totals', () => {
  const k = kpis(teams);
  assert.equal(k.teams, teams.length);
  assert.ok(k.species > 0);
  assert.ok(k.diversity > 0);
  assert.ok(k.megaShare >= 0 && k.megaShare <= 1);
});

test('typeUsage: pct sums, all 18 types represented', () => {
  const rows = typeUsage(teams, dex);
  assert.equal(rows.length, 18);
  const totalSlots = teams.length * 6;
  for (const r of rows) assert.ok(Math.abs(r.pct - r.n / totalSlots) < 1e-9);
  const sumN = rows.reduce((s, r) => s + r.n, 0);
  assert.ok(sumN >= totalSlots); // dual types double-count
});

test('attackingTypes and weaknesses: bucket shares are between 0 and 1', () => {
  const atk = attackingTypes(teams, dex);
  for (const r of atk) assert.ok(r.score >= 0 && r.se >= 0 && r.se <= 1);
  const weak = weaknesses(teams, dex);
  for (const r of weak) {
    assert.ok(r.weak >= 0 && r.resist >= 0 && r.immune >= 0);
    assert.ok(r.weak + r.resist + r.immune <= 1 + 1e-9);
  }
});

test('archetypeSplit: n sums to teams.length, pct consistent', () => {
  const rows = archetypeSplit(teams);
  assert.equal(rows.reduce((s, r) => s + r.n, 0), teams.length);
  for (const r of rows) assert.ok(Math.abs(r.pct - r.n / teams.length) < 1e-9);
});

test('archetypeMatrix: null with no matches, populated otherwise', () => {
  assert.equal(archetypeMatrix(teams, []), null);
  assert.equal(archetypeMatrix(teams, null), null);
  const m = archetypeMatrix(teams, matches);
  assert.ok(m === null || (Array.isArray(m.ids) && Array.isArray(m.cells)));
  if (m) for (const c of m.cells) assert.ok(c.n >= c.w + c.l); // n also counts ties/unresolved
});

test('coUsage: n/pct/lift matrices, lift is symmetric', () => {
  const rows = usage(teams).slice(0, 5);
  const keys = rows.map((r) => r.key);
  const co = coUsage(teams, keys);
  assert.equal(co.n.length, keys.length);
  for (let i = 0; i < keys.length; i++) {
    // a species always co-occurs with itself in all of its own teams
    assert.equal(co.n[i][i], rows[i].n);
    for (let j = 0; j < keys.length; j++) {
      assert.ok(Math.abs(co.lift[i][j] - co.lift[j][i]) < 1e-9);
      assert.ok(Math.abs(co.n[i][j] - co.n[j][i]) < 1e-9);
    }
  }
});

test('cores: top-N most common k-subsets, respecting minN and size', () => {
  const c3 = cores(teams, 3, 10, 1);
  assert.ok(c3.length <= 10);
  for (const row of c3) {
    assert.equal(row.keys.length, 3);
    assert.ok(row.n >= 1);
    assert.ok(Math.abs(row.pct - row.n / teams.length) < 1e-9);
  }
  for (let i = 1; i < c3.length; i++) assert.ok(c3[i - 1].n >= c3[i].n);
});

test('speciesDetail: distributions sum sensibly, megaPct in range', () => {
  const key = usage(teams)[0].key;
  const detail = speciesDetail(teams, key, dex);
  assert.ok(detail.n > 0);
  assert.ok(Math.abs(detail.pct - detail.n / teams.length) < 1e-9);
  for (const list of [detail.items, detail.abilities, detail.moves, detail.natures, detail.sets, detail.teammates]) {
    assert.ok(list.length <= 12);
    for (const row of list) assert.ok(row.n > 0 && row.pct > 0);
  }
  assert.ok(detail.megaPct >= 0 && detail.megaPct <= 1);
});

test('weekly: totals length matches weeks, series pct in range', () => {
  const rows = usage(teams).slice(0, 3);
  const keys = rows.map((r) => r.key);
  const w = weekly(teams, keys);
  assert.equal(w.totals.length, w.weeks.length);
  for (const key of keys) {
    assert.equal(w.series[key].length, w.weeks.length);
    for (const p of w.series[key]) assert.ok(p >= 0 && p <= 1);
  }
});

test('movers: risers/fallers arrays, respects minN', () => {
  const m = movers(teams, 0);
  assert.ok(Array.isArray(m.risers) && Array.isArray(m.fallers));
  for (const r of m.risers) assert.ok(r.delta > 0);
  for (const r of m.fallers) assert.ok(r.delta < 0);
});

// Minimal synthetic Team-shape rows: usage()/weekly()/movers() only touch
// .date, .keys, .w, .l — no need for a full decode() here.
function fakeTeam(date, keys, w = 1, l = 0) {
  return { date, keys, w, l };
}

test('weekly: drops a partial/small week (< max(5, 25% of median week))', () => {
  const mkWeek = (date, n) => Array.from({ length: n }, () => fakeTeam(date, ['Y']));
  const wk1 = mkWeek('2026-01-05', 100);
  const wk2 = mkWeek('2026-01-12', 100);
  const wk3 = mkWeek('2026-01-19', 5); // partial: median of [100,100,5]=100, threshold=25, 5 fails
  const rows = weekly([...wk1, ...wk2, ...wk3], ['Y']);
  assert.deepEqual(rows.weeks, ['2026-01-05', '2026-01-12']);
  assert.deepEqual(rows.totals, [100, 100]);
});

test('movers: requires n >= minN in BOTH compared weeks (not just the max)', () => {
  const mkWeek = (date, nWithX) => Array.from({ length: 100 }, (_, i) => fakeTeam(date, i < nWithX ? ['X', 'Z'] : ['Z']));
  const prevWeek = mkWeek('2026-02-02', 0); // X: n=0 in the earlier qualifying week
  const lastWeek = mkWeek('2026-02-09', 25); // X: n=25 in the latest qualifying week
  const m = movers([...prevWeek, ...lastWeek], 20);
  assert.equal(m.weekPrev, '2026-02-02');
  assert.equal(m.weekLast, '2026-02-09');
  // 0 -> 25 looks like a huge riser by raw pct delta, but n=0 in the prior
  // week fails minN there, so it must not be reported as a mover at all.
  assert.ok(!m.risers.some((r) => r.key === 'X'));
  assert.ok(!m.fallers.some((r) => r.key === 'X'));
  // Z clears minN (n=100) in both weeks with zero delta: computable, not a mover.
  assert.ok(!m.risers.some((r) => r.key === 'Z'));
  assert.ok(!m.fallers.some((r) => r.key === 'Z'));
});

test('speedTiers: top species get a real speed stat or explicit nulls', () => {
  const rows = speedTiers(teams, dex, 20);
  assert.ok(rows.length <= 20);
  for (const r of rows) {
    if (r.spe == null) {
      assert.equal(r.nature, null);
      assert.equal(r.sp, null);
    } else {
      assert.ok(r.spe > 0);
      assert.ok(r.sp >= 0 && r.sp <= 32);
    }
  }
});

test('closestTeams: sorted by similarity desc, similarity in [0,1]', () => {
  const query = teams[0].keys;
  const closest = closestTeams(query, teams, 5);
  assert.equal(closest.length, 5);
  for (let i = 1; i < closest.length; i++) assert.ok(closest[i - 1].sim >= closest[i].sim);
  for (const c of closest) assert.ok(c.sim >= 0 && c.sim <= 1);
  // the team itself should be its own closest match
  assert.equal(closest[0].team.id, teams[0].id);
});

test('previousPeriod: falls back to prevRegTeams when window predates reg start', () => {
  const fallback = [teams[0]];
  const result = previousPeriod(teams, { from: '2020-01-01', to: '2020-01-02' }, fallback);
  assert.equal(result, fallback);
});

test('toCSV / toJSONRows: header row + one row per team, values escaped', () => {
  const rows = toJSONRows(teams);
  assert.equal(rows.length, teams.length);
  const csv = toCSV(teams);
  const lines = csv.split('\n');
  assert.equal(lines.length, teams.length + 1);
  assert.ok(lines[0].startsWith('id,player,country'));
});

test('toCSV: a player name that looks like a formula is written as plain text', () => {
  const t = { ...teams[0], player: '=HYPERLINK("http://x","hi")', placing: -1 };
  const row = toCSV([t]).split('\n')[1];
  assert.ok(row.includes(`"'=HYPERLINK(""http://x"",""hi"")"`));
  assert.ok(row.includes(',-1,'), 'numbers are left alone');
});

test('ladderMerge weights months by battles and filters by date', async () => {
  const { ladderMerge } = await import('../public/js/lib/aggregate.js');
  const ladder = { cutoff: 1760, months: [
    { month: '2026-07', battles: 100, url: 'a', mons: { A: { usage: 0.5, raw: 50, items: { X: 1 } } } },
    { month: '2026-08', battles: 300, url: 'b', mons: { A: { usage: 0.1, raw: 30, items: { Y: 1 } }, B: { usage: 0.2, raw: 60 } } },
  ] };
  const all = ladderMerge(ladder);
  assert.equal(all.battles, 400);
  const a = all.mons.find((m) => m.key === 'A');
  assert.ok(Math.abs(a.usage - (0.5 * 0.25 + 0.1 * 0.75)) < 1e-9);
  assert.ok(Math.abs(a.items.find((i) => i.name === 'X').pct - 0.125 / 0.2) < 1e-9);
  assert.equal(ladderMerge(ladder, '2026-08-01').mons[0].key, 'B');
  assert.deepEqual(a.tera, [], 'no teraTypes -> empty tera');
  const tl = { cutoff: 1760, months: [
    { month: '2026-07', battles: 100, url: 'a', mons: { A: { usage: 0.5, raw: 50, teraTypes: { Fire: 0.9, Water: 0.1 } } } },
    { month: '2026-08', battles: 300, url: 'b', mons: { A: { usage: 0.1, raw: 30, teraTypes: { Water: 1 } } } },
  ] };
  const tera = ladderMerge(tl).mons[0].tera;
  assert.equal(tera[0].name, 'Fire');
  assert.ok(Math.abs(tera[0].pct - 0.1125 / 0.2) < 1e-9);
  assert.ok(Math.abs(tera[1].pct - 0.0875 / 0.2) < 1e-9);
  assert.equal(ladderMerge(ladder, '2026-09-01'), null);
});

// --- ranked helpers ---
import { rankedSeason, rankedEntries, rankedMon, rankedMegaKey, rankedSpeed } from '../public/js/lib/aggregate.js';
import { calcStat } from '../public/js/lib/stats.js';

const RANKED = { seasons: [
  { season: 'M3', snapshot: '2026-07-08', ranking: null, mons: {} },
  { season: 'M5', snapshot: '2026-09-10', ranking: null, mons: {} },
  { season: 'M4', snapshot: '2026-08-05', ranking: null, mons: {} },
] };

test('rankedSeason: latest season, or latest whose snapshot is within from/to', () => {
  assert.equal(rankedSeason(RANKED).season, 'M5');
  assert.equal(rankedSeason(RANKED, '', '2026-09-09').season, 'M4');
  assert.equal(rankedSeason(RANKED, '2026-07-01', '2026-07-31').season, 'M3');
  assert.equal(rankedSeason(RANKED, '2026-07-09', '2026-08-04'), null);
  assert.equal(rankedSeason({ seasons: [] }), null);
  assert.equal(rankedSeason(null), null);
  // a season with a published ranking beats a later one without; with none ranked, the latest
  const S = (season, snapshot, ranking) => ({ season, snapshot, ranking, mons: {} });
  assert.equal(rankedSeason({ seasons: [S('M6', '2026-10-03', ['A']), S('M7', '2026-11-27', ['A']), S('M8', '2026-12-01', null)] }).season, 'M7');
  assert.equal(rankedSeason({ seasons: [S('M7', '2026-11-27', ['A']), S('M8', '2026-12-01', null)] }, '2026-11-28').season, 'M8');
  assert.equal(rankedSeason({ seasons: [S('M1', '2026-05-13', null), S('M2', '2026-06-17', null)] }).season, 'M2');
});

test('rankedMon / rankedMegaKey / rankedSpeed', () => {
  const dex = {
    species: { 'Salamence-Mega': { megaOf: 'Salamence' }, Salamence: {} },
    items: { Salamencite: { mega: 'Salamence-Mega', megaOf: 'Salamence' } },
  };
  const mon = {
    items: { 'Life Orb': 0.01, Salamencite: 0.977 },
    natures: { Modest: 0.3, Timid: 0.6 },
    spreads: { '2/0/0/32/0/32': 0.4, '32/0/0/32/2/0': 0.1 },
  };
  const season = { mons: { Salamence: mon } };
  assert.deepEqual(rankedEntries(mon.items).map((e) => e.name), ['Salamencite', 'Life Orb']);
  assert.equal(rankedMon(season, 'Salamence-Mega', dex).name, 'Salamence');
  assert.equal(rankedMon(season, 'Salamence', dex).mon, mon);
  assert.equal(rankedMon(season, 'Garchomp', dex), null);
  assert.equal(rankedMegaKey('Salamence', mon, dex), 'Salamence-Mega');
  assert.equal(rankedMegaKey('Salamence', { items: { Salamencite: 0.4, 'Life Orb': 0.35 } }, dex), null);
  const bs = [95, 145, 130, 120, 90, 120];
  const s = rankedSpeed(mon, bs);
  assert.equal(s.nature, 'Timid');
  assert.equal(s.sp, 32);
  assert.equal(s.spe, calcStat(120, 32, 5, 'Timid'));
  assert.equal(rankedSpeed({ spreads: {}, natures: {} }, bs), null);
});

// --- items ---
import { itemsBySpecies, itemUsage, ladderItemUsage, isMegaStone, ladderMerge } from '../public/js/lib/aggregate.js';
import { displayName } from '../public/js/lib/names.js';

test('itemsBySpecies: per-key slot counts and shares match a brute-force count', () => {
  const by = itemsBySpecies(teams);
  assert.equal(itemsBySpecies(teams), by, 'memoized per array');
  const key = usage(teams)[0].key;
  const slots = teams.flatMap((t) => t.mons.filter((m) => m.k === key));
  const row = by.get(key);
  assert.equal(row.n, slots.length);
  const top = row.items[0];
  assert.equal(top.n, slots.filter((m) => m.item === top.name).length);
  assert.ok(Math.abs(top.pct - top.n / row.n) < 1e-12);
  for (let i = 1; i < row.items.length; i++) assert.ok(row.items[i - 1].n >= row.items[i].n);
});

test('itemUsage: team counts, mega-stone toggle, holders', () => {
  const rows = itemUsage(teams, dex);
  const top = rows[0];
  assert.equal(top.n, teams.filter((t) => t.mons.some((m) => m.item === top.name)).length);
  assert.ok(Math.abs(top.pct - top.n / teams.length) < 1e-12);
  assert.ok(top.slots >= top.n);
  assert.equal(top.holders.reduce((a, h) => a + h.n, 0) <= top.slots, true);
  const stones = rows.filter((r) => isMegaStone(r.name, dex));
  assert.ok(stones.length > 0, 'fixture has a Mega Stone');
  const noStones = itemUsage(teams, dex, { megaStones: false });
  assert.ok(noStones.every((r) => !isMegaStone(r.name, dex)));
  assert.equal(noStones.length, rows.length - stones.length);
});

test('ladderMerge with dex maps Smogon ids to display names; ladderItemUsage weights by usage', () => {
  const d = { items: { 'Life Orb': {}, 'Sitrus Berry': {} }, moves: { 'Fake Out': {} }, species: { A: { abilities: ['Intimidate'] } } };
  const ladder = { cutoff: 1760, months: [{ month: '2026-08', battles: 10, url: 'u', mons: {
    A: { usage: 0.6, raw: 6, items: { lifeorb: 0.5, sitrusberry: 0.5 }, abilities: { intimidate: 1 }, moves: { fakeout: 1, '': 0.1 } },
    B: { usage: 0.2, raw: 2, items: { lifeorb: 1, nothing: 0 } },
  } }] };
  const m = ladderMerge(ladder, '', '', d);
  const a = m.mons.find((x) => x.key === 'A');
  assert.deepEqual(a.items.map((i) => i.name).sort(), ['Life Orb', 'Sitrus Berry']);
  assert.equal(a.abilities[0].name, 'Intimidate');
  assert.deepEqual(a.moves.map((x) => x.name), ['Fake Out']);
  const iu = ladderItemUsage(m, d);
  assert.equal(iu[0].name, 'Life Orb');
  assert.ok(Math.abs(iu[0].pct - (0.6 * 0.5 + 0.2 * 1) / 0.8) < 1e-9);
  assert.equal(displayName('nothing', d), 'No item');
  assert.equal(displayName('unknownthing', d), 'unknownthing');
});

// --- cross-filter semantics ---
import { projectTeams } from '../public/js/lib/aggregate.js';

test('archetype chip matches any archetype a team matches, not only the primary one', () => {
  const multi = teams.find((t) => t.arch.length > 1);
  assert.ok(multi, 'fixture has a team with more than one archetype');
  const secondary = multi.arch[1];
  const got = filterTeams(teams, {}, [{ kind: 'archetype', value: secondary, neg: false }], dex);
  assert.ok(got.every((t) => t.arch.includes(secondary)));
  assert.ok(got.includes(multi), 'a team whose secondary archetype is the chip is kept');
  assert.deepEqual(archetypeSplit(got, { mode: 'all' }).find((r) => r.id === secondary).pct, 1, 'the chosen archetype is 100% of the multi-mode split');
  const neg = filterTeams(teams, {}, [{ kind: 'archetype', value: secondary, neg: true }], dex);
  assert.equal(neg.length + got.length, teams.length);
});

test('archetypeSplit modes: primary sums to 100%; all counts every matched archetype', () => {
  const primary = archetypeSplit(teams);
  assert.equal(primary.reduce((a, r) => a + r.n, 0), teams.length);
  const all = archetypeSplit(teams, { mode: 'all' });
  assert.equal(all.reduce((a, r) => a + r.n, 0), teams.reduce((a, t) => a + t.arch.length, 0));
  for (const r of all) assert.equal(r.n, teams.filter((t) => t.arch.includes(r.id)).length, r.id);
  assert.ok(all.reduce((a, r) => a + r.pct, 0) > 1, 'multi-label shares sum past 100%');
});

test('archetypeMatrix mode all: a match counts once per pair of matched archetypes', () => {
  const byI = new Map(teams.map((t) => [t.i, t]));
  const linked = matches.filter((m) => byI.has(m.a) && byI.has(m.b));
  const all = archetypeMatrix(teams, matches, null, { mode: 'all' });
  const pairs = linked.reduce((a, m) => a + byI.get(m.a).arch.length * byI.get(m.b).arch.length, 0);
  assert.equal(all.cells.reduce((a, c) => a + c.n, 0), pairs);
  assert.equal(archetypeMatrix(teams, matches).cells.reduce((a, c) => a + c.n, 0), linked.length);
});

test('Mega Stones filter: 0 = none, 1 = exactly one, 2 = two or more; any = no filter', () => {
  const by = (stones) => filterTeams(teams, { stones }, [], dex);
  assert.equal(by('any').length, teams.length);
  assert.ok(by('0').every((t) => t.megas.length === 0));
  assert.ok(by('1').every((t) => t.megas.length === 1));
  assert.ok(by('2').every((t) => t.megas.length >= 2));
  assert.equal(by('0').length + by('1').length + by('2').length, teams.length);
  assert.ok(by('1').length > 0);
});

test('type chip: team kept if it has a Pokémon of that type; Pokémon views only count that type', () => {
  const type = dex.species[teams[0].keys[0]].types[0];
  const chips = [{ kind: 'type', value: type, neg: false }];
  const got = filterTeams(teams, {}, chips, dex);
  assert.ok(got.length > 0 && got.length <= teams.length);
  const proj = projectTeams(got, chips, dex);
  assert.equal(proj.length, got.length);
  for (const t of proj) for (const m of t.mons) assert.ok(dex.species[m.k].types.includes(type));
  for (const r of usage(proj)) assert.ok(dex.species[r.key].types.includes(type), `${r.key} is ${type}`);
  assert.equal(proj[0].full.keys.length, 6, 'full team kept for teammates');
  assert.equal(projectTeams(got, [], dex), got, 'no slot chips -> same array');
});

test('item + move chips apply to the same Pokémon, not to different teammates', () => {
  const mon = teams.flatMap((t) => t.mons).find((m) => m.item && m.moves.length);
  const chips = [{ kind: 'item', value: mon.item, neg: false }, { kind: 'move', value: mon.moves[0], neg: false }];
  const got = filterTeams(teams, {}, chips, dex);
  assert.ok(got.length > 0);
  for (const t of got) assert.ok(t.mons.some((m) => m.item === mon.item && m.moves.includes(mon.moves[0])));
  for (const t of projectTeams(got, chips, dex)) for (const m of t.mons) assert.ok(m.item === mon.item && m.moves.includes(mon.moves[0]));
  const neg = filterTeams(teams, {}, [{ kind: 'item', value: mon.item, neg: true }], dex);
  assert.ok(neg.every((t) => !t.mons.some((m) => m.item === mon.item)));
});

test('archetypeMatrix with opponents counts filtered teams against the whole field', () => {
  const id = teams[0].arch[0];
  const sel = filterTeams(teams, {}, [{ kind: 'archetype', value: id, neg: false }], dex);
  const inner = archetypeMatrix(sel, matches);
  const vsField = archetypeMatrix(sel, matches, teams);
  const n = (m) => (m ? m.cells.reduce((a, c) => a + c.n, 0) : 0);
  assert.ok(n(vsField) >= n(inner));
  assert.ok(sel.every((t) => t.arch.includes(id)));
  const vsAll = archetypeMatrix(sel, matches, teams, { mode: 'all' });
  assert.ok(vsAll.cells.some((c) => c.a === id), 'the selected archetype has a row in multi-mode');
  assert.deepEqual(archetypeMatrix(teams, matches, teams), archetypeMatrix(teams, matches));
});

import { speciesChipFilter } from '../public/js/lib/aggregate.js';
import { effectiveness } from '../public/js/lib/types.js';

test('species chip: teams with it; Pokémon views show only that Pokémon; + item = that Pokémon holding it', () => {
  const key = usage(teams)[0].key;
  const chips = [{ kind: 'species', value: key, neg: false }];
  const got = filterTeams(teams, {}, chips, dex);
  assert.ok(got.every((t) => t.keys.includes(key)));
  assert.deepEqual(usage(projectTeams(got, chips, dex)).map((r) => r.key), [key]);
  const item = teams.flatMap((t) => t.mons).find((m) => m.k === key && m.item).item;
  const both = [...chips, { kind: 'item', value: item, neg: false }];
  const got2 = filterTeams(teams, {}, both, dex);
  assert.ok(got2.length > 0);
  for (const t of got2) assert.ok(t.mons.some((m) => m.k === key && m.item === item), 'the Pokémon itself holds the item');
  for (const t of projectTeams(got2, both, dex)) assert.ok(t.mons.every((m) => m.k === key && m.item === item));
  // deep dive projection ignores species chips so teammates can still be inspected
  assert.equal(projectTeams(got, chips, dex, { keys: false }), got);
});

test('core chip: teams with all; Pokémon views show only those Pokémon', () => {
  const [a, b] = usage(teams).slice(0, 2).map((r) => r.key);
  const chips = [{ kind: 'core', value: [a, b], neg: false }];
  const got = filterTeams(teams, {}, chips, dex);
  assert.ok(got.every((t) => t.keys.includes(a) && t.keys.includes(b)));
  assert.deepEqual(new Set(usage(projectTeams(got, chips, dex)).map((r) => r.key)), new Set(got.length ? [a, b] : []));
});

test('weak and movetype chips test the Pokémon, not the team', () => {
  const weakTo = 'Ice';
  const w = [{ kind: 'weak', value: weakTo, neg: false }];
  for (const t of projectTeams(filterTeams(teams, {}, w, dex), w, dex)) {
    for (const m of t.mons) assert.ok(effectiveness(weakTo, dex.species[m.k].types) > 1, `${m.k} is weak to Ice`);
  }
  const mvType = dex.moves[teams[0].mons[0].moves[0]].type;
  const mt = [{ kind: 'movetype', value: mvType, neg: false }];
  const proj = projectTeams(filterTeams(teams, {}, mt, dex), mt, dex);
  assert.ok(proj.length > 0);
  for (const t of proj) for (const m of t.mons) assert.ok(m.moves.some((x) => dex.moves[x]?.type === mvType));
});

test('speciesChipFilter: per-species chips apply, sheet-only chips are reported', () => {
  const key = usage(teams)[0].key;
  const type = dex.species[key].types[0];
  const f = speciesChipFilter([{ kind: 'type', value: type, neg: false }, { kind: 'item', value: 'Life Orb', neg: false }], dex);
  assert.equal(f.unsupported.length, 1);
  assert.equal(f.test(key), true);
  const other = Object.keys(dex.species).find((k) => !dex.species[k].types.includes(type));
  assert.equal(f.test(other), false);
  assert.equal(speciesChipFilter([{ kind: 'species', value: key, neg: true }], dex).test(key), false);
  assert.equal(speciesChipFilter([], dex).test, null);
});

import { metaSpeed } from '../public/js/lib/aggregate.js';

test('metaSpeed: sheets -> in-game ranked -> ladder -> bounds (shared by Speed Tiers and the Scanner)', () => {
  const dex = { species: { Garchomp: { bs: [108, 130, 95, 80, 85, 102] } } };
  const sheetByKey = new Map([['Garchomp', { key: 'Garchomp', spe: 169, nature: 'Jolly', sp: 32, share: 0.5 }]]);
  const season = { season: 'M6', mons: { Garchomp: { spreads: { '0/32/0/0/2/32': 0.4 }, natures: { Jolly: 0.7 } } } };
  const merged = { mons: [{ key: 'Garchomp', spreads: [{ name: 'Adamant:0/32/0/0/2/32', pct: 0.3 }] }] };
  assert.equal(metaSpeed('Garchomp', { sheetByKey, season, merged }, dex).source, 'sheet');
  const ranked = metaSpeed('Garchomp', { season, merged }, dex);
  assert.equal(ranked.source, 'ranked');
  assert.equal(ranked.spe, 169); // floor((102 + 20 + 32) * 1.1)
  // No sheets and no Smogon months (M-C before October): the ranked spread is still used.
  assert.equal(metaSpeed('Garchomp', { season, merged: null }, dex).spe, 169);
  const ladder = metaSpeed('Garchomp', { merged }, dex);
  assert.equal(ladder.source, 'ladder');
  assert.equal(ladder.spe, 154); // Adamant: neutral Speed
  const bounds = metaSpeed('Garchomp', {}, dex);
  assert.equal(bounds.source, 'bounds');
  assert.equal(bounds.spe, null);
  assert.ok(bounds.min < bounds.max);
  assert.equal(metaSpeed('Nope', {}, dex), null);
});

test('changeVsPrev: NEW when prev row absent, n=0 or n < minN; else pt delta', () => {
  assert.deepEqual(changeVsPrev(0.5, undefined, 20), { isNew: true, pts: null });
  assert.deepEqual(changeVsPrev(0.5, { n: 0, pct: 0 }, 0), { isNew: true, pts: null });
  assert.deepEqual(changeVsPrev(0.5, { n: 1, pct: 0.00003 }, 20), { isNew: true, pts: null });
  assert.equal(changeVsPrev(0.5, { n: 20, pct: 0.3 }, 20).isNew, false);
  assert.ok(Math.abs(changeVsPrev(0.5, { n: 50, pct: 0.3 }, 20).pts - 20) < 1e-9);
  assert.ok(Math.abs(changeVsPrev(0.1, { n: 50, pct: 0.25 }, 20).pts + 15) < 1e-9);
});

test('atMinN: applies min n, but a filter that leaves nothing above it keeps the real rows (flagged)', () => {
  const rows = [{ key: 'A', n: 40 }, { key: 'B', n: 9 }, { key: 'C', n: 3 }];
  assert.deepEqual(atMinN(rows, 20), { rows: [rows[0]], relaxed: false });
  assert.deepEqual(atMinN(rows, 50), { rows, relaxed: 50 });
  // A grid that needs two Pokémon relaxes as soon as fewer than two clear it.
  assert.deepEqual(atMinN(rows, 20, 2), { rows, relaxed: 20 });
  assert.deepEqual(atMinN([], 20), { rows: [], relaxed: false });
  assert.deepEqual(atMinN(rows, 1), { rows, relaxed: false });
});

test('weekly: a narrowly filtered view (a few teams a week) still has weeks to plot', () => {
  const mk = (date, n) => Array.from({ length: n }, () => fakeTeam(date, ['Y']));
  const wk = weekly([...mk('2026-01-05', 12), ...mk('2026-01-12', 9), ...mk('2026-01-19', 2)], ['Y']);
  assert.deepEqual(wk.weeks, ['2026-01-05', '2026-01-12']); // the 2-team week is still dropped (< 5)
});

test('weekly with a membership test: primary-archetype shares per week sum to 1', () => {
  const mk = (date, arch, n) => Array.from({ length: n }, () => ({ ...fakeTeam(date, ['X']), arch: [arch] }));
  const teams = [...mk('2026-01-05', 'rain', 30), ...mk('2026-01-05', 'sun', 10), ...mk('2026-01-12', 'rain', 10), ...mk('2026-01-12', 'sun', 30)];
  const wk = weekly(teams, ['rain', 'sun'], (t, id) => t.arch[0] === id);
  assert.deepEqual(wk.weeks, ['2026-01-05', '2026-01-12']);
  assert.deepEqual(wk.series.rain, [0.75, 0.25]);
  assert.deepEqual(wk.series.sun, [0.25, 0.75]);
});

test('countrySplit: shares over teams that list a country, win rate, top and over-represented Pokémon', () => {
  const t = (country, keys, w = 1, l = 1) => ({ country, keys, w, l });
  const teams = [
    ...Array.from({ length: 6 }, () => t('BR', ['A', 'B'], 3, 1)),
    ...Array.from({ length: 12 }, () => t('US', ['A', 'C'])),
    ...Array.from({ length: 2 }, () => t('', ['C'])),
  ];
  const { rows, total, unknown } = countrySplit(teams);
  assert.equal(total, 18);
  assert.equal(unknown, 2);
  assert.deepEqual(rows.map((r) => r.code), ['US', 'BR']);
  const br = rows.find((r) => r.code === 'BR');
  assert.equal(br.pct, 6 / 18);
  assert.equal(br.winPct, 0.75);
  assert.ok(br.ci[0] < 0.75 && br.ci[1] > 0.75);
  // B: 6/6 in BR vs 6/20 in the view -> lift 3.33; A is everywhere (lift 1.11 < 1.25).
  assert.deepEqual(br.over.map((o) => o.key), ['B']);
  assert.ok(Math.abs(br.over[0].lift - 20 / 6) < 1e-9);
});

test('filterTeams: country chip keeps that country; NOT country drops it', () => {
  const teams = [{ country: 'BR', keys: ['A'], mons: [], arch: ['other'] }, { country: 'US', keys: ['A'], mons: [], arch: ['other'] }];
  assert.deepEqual(filterTeams(teams, {}, [{ kind: 'country', value: 'BR', neg: false }]).map((x) => x.country), ['BR']);
  assert.deepEqual(filterTeams(teams, {}, [{ kind: 'country', value: 'BR', neg: true }]).map((x) => x.country), ['US']);
});

test('ladderMerge counters never NaN, ranked by p-4d; realTera drops Nothing', async () => {
  const { ladderMerge, realTera } = await import('../public/js/lib/aggregate.js');
  const m = ladderMerge({ cutoff: 1695, months: [{ month: '2026-09', battles: 1, url: '', mons: { A: { usage: 1, raw: 1, counters: { X: [0.6, 0.2, 50], Y: [0.5, 0.0, 50], Legacy: [{ n: 1 }, 0], Bad: [NaN, 0] } } } }] });
  assert.deepEqual(m.mons[0].counters.map((c) => c.name), ['Y', 'X']);
  assert.ok(m.mons[0].counters.every((c) => Number.isFinite(c.score) && Number.isFinite(c.dev)));
  assert.deepEqual(realTera([{ name: 'Nothing' }, { name: 'Fire' }]), [{ name: 'Fire' }]);
  assert.deepEqual(realTera([{ name: 'nothing' }]), []);
});

import { decodeChunked } from '../public/js/lib/aggregate.js';
test('decodeChunked: same teams / events / matches as decode, yielding between slices', async () => {
  let yields = 0;
  const out = await decodeChunked(file, dex, async () => { yields++; }, 3);
  assert.ok(yields > 1);
  assert.deepEqual(out.events, events);
  assert.deepEqual(out.matches, matches);
  assert.equal(out.teams.length, teams.length);
  // Teams are compared field by field (ev is a shared event object, species a Set).
  out.teams.forEach((t, i) => {
    const { ev, species, ...rest } = t;
    const { ev: ev0, species: species0, ...rest0 } = teams[i];
    assert.equal(ev, out.events[events.indexOf(ev0)]);
    assert.deepEqual([...species], [...species0]);
    assert.deepEqual(rest, rest0);
  });
});
