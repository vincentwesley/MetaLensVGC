import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  indexData, legalPool, legalMoves, legalItems, legalAbilities, filterPool, STAPLES, hasStaple, checkSet, checkTeam,
  exportTeam, importText, blankSet, setStats, speciesUsage, toID, typeSummary, setUsage, popularSet,
  parseSpInput, markNature, exportSet,
} from '../public/js/lib/teambuilder.js';
import { parseDataModule } from '../scripts/lib/ts-data.js';

const tb = JSON.parse(readFileSync(new URL('../public/data/teambuilder.json', import.meta.url)));
const ix = indexData(tb);
const F = ix.formatById.get('M-D');
const pool = legalPool(ix, 'M-D');
const sp = (name) => ix.byId.get(toID(name));

test('teambuilder.json: source recorded, M-D is the first format, no problems', () => {
  assert.equal(tb.source.repo, 'https://github.com/smogon/pokemon-showdown');
  assert.match(tb.source.commit, /^[0-9a-f]{40}$/);
  assert.equal(tb.formats[0].id, 'M-D');
  assert.equal(F.showdown, '[Gen 9 Champions] VGC 2026 Reg M-D');
  assert.deepEqual(F.sp, { total: 66, max: 32 });
  assert.equal(F.level, 50);
  assert.deepEqual(tb.problems, []);
});

test('M-D pool: no Mythical or Restricted Legendary, staples present', () => {
  for (const s of pool) assert.ok(!(s.tags || []).some((t) => t === 'Mythical' || t === 'Restricted Legendary'), s.name);
  for (const n of ['Incineroar', 'Rillaboom', 'Charizard', 'Kingambit', 'Floette-Eternal']) assert.ok(pool.some((s) => s.name === n), n);
  for (const n of ['Koraidon', 'Calyrex-Shadow', 'Mew', 'Aegislash-Blade']) assert.ok(!pool.some((s) => s.name === n), n);
});

test('every species on 5+ real M-D team sheets is in the M-D pool', () => {
  const file = JSON.parse(readFileSync(new URL('../public/data/teams-M-D.json', import.meta.url)));
  const counts = new Map();
  for (const t of file.teams) for (const m of t[7]) { const n = file.strings[m[0]]; counts.set(n, (counts.get(n) || 0) + 1); }
  const names = new Set(pool.map((s) => s.name));
  const missing = [...counts].filter(([n, c]) => c >= 5 && !names.has(n)).map(([n]) => n);
  // Plain "Floette" on 9 sheets is how some players wrote Floette-Eternal (only the Eternal forme is in Champions).
  assert.deepEqual(missing.filter((n) => n !== 'Floette'), []);
});

test('M-C bans come from formats.ts: banned species and items are out of the M-C pool', () => {
  const mc = ix.formatById.get('M-C');
  assert.ok(mc.bans.species.length > 0);
  const mcPool = legalPool(ix, 'M-C');
  for (const b of mc.bans.species) assert.ok(!mcPool.some((s) => s.name === b || s.base === b), b);
  assert.ok(mc.bans.items.includes('Choice Band'));
  assert.ok(!legalItems(ix, sp('Kingambit'), mc).some((i) => i.name === 'Choice Band'));
  assert.ok(legalItems(ix, sp('Kingambit'), F).some((i) => i.name === 'Choice Band'));
});

test('moves, items and abilities are the species own', () => {
  const inc = sp('Incineroar');
  const moves = legalMoves(ix, inc, F).map((m) => m.name);
  assert.ok(moves.includes('Fake Out') && moves.includes('Parting Shot'));
  assert.ok(!moves.includes('Spore'));
  assert.ok(legalAbilities(inc, F).includes('Intimidate'));
  const zard = sp('Charizard');
  const stones = legalItems(ix, zard, F).filter((i) => i.mega).map((i) => i.name);
  assert.deepEqual(stones.sort(), ['Charizardite X', 'Charizardite Y']);
  assert.ok(!legalItems(ix, inc, F).some((i) => i.mega));
});

test('filters: type, learns move (AND), ability, staples, stats, weak/resist', () => {
  const fire = filterPool(ix, pool, { types: ['Fire'] }, F);
  assert.ok(fire.length && fire.every((s) => s.types.includes('Fire')));
  const fo = filterPool(ix, pool, { moves: ['Fake Out', 'Parting Shot'] }, F);
  assert.ok(fo.some((s) => s.name === 'Incineroar'));
  assert.ok(fo.every((s) => ix.movesOf.get(s.name).has('fakeout') && ix.movesOf.get(s.name).has('partingshot')));
  const intim = filterPool(ix, pool, { staples: ['intimidate'] }, F);
  assert.ok(intim.every((s) => Object.values(s.abilities).includes('Intimidate')));
  const tr = filterPool(ix, pool, { staples: ['trickroom'] }, F);
  assert.ok(tr.every((s) => hasStaple(ix, s, STAPLES.find((x) => x.id === 'trickroom'), F)));
  const fast = filterPool(ix, pool, { min: { spe: 120 } }, F);
  assert.ok(fast.length && fast.every((s) => s.bs[5] >= 120));
  const weakGround = filterPool(ix, pool, { weak: ['Ground'] }, F);
  assert.ok(weakGround.some((s) => s.name === 'Incineroar') && !weakGround.some((s) => s.name === 'Rillaboom'));
  const resFire = filterPool(ix, pool, { resist: ['Fire'] }, F);
  assert.ok(resFire.some((s) => s.name === 'Incineroar') && !resFire.some((s) => s.name === 'Rillaboom'));
  assert.equal(filterPool(ix, pool, { q: 'incin' }, F)[0].name, 'Incineroar');
});

test('checkSet / checkTeam: legal set passes, Showdown-style problems otherwise', () => {
  const set = { species: 'Incineroar', item: 'Sitrus Berry', ability: 'Intimidate', moves: ['Fake Out', 'Parting Shot', 'Flare Blitz', 'Throat Chop'], nature: 'Careful', sp: [32, 0, 2, 0, 32, 0] };
  assert.deepEqual(checkSet(ix, set, F), []);
  const bad = { ...set, moves: ['Spore'], sp: [33, 32, 2, 0, 0, 0], ability: 'Levitate', item: 'Charizardite X' };
  const p = checkSet(ix, bad, F).join('\n');
  assert.match(p, /can't learn Spore/);
  assert.match(p, /more than 32 Stat Points in HP/);
  assert.match(p, /67 total Stat Points/);
  assert.match(p, /can't have Levitate/);
  assert.match(p, /can't Mega Evolve with Charizardite X/);
  const team = [set, { ...set }, { species: 'Rillaboom', item: 'Sitrus Berry', ability: 'Grassy Surge', moves: ['Fake Out'], nature: 'Adamant', sp: [0, 0, 0, 0, 0, 0] }];
  const tp = checkTeam(ix, team, F).join('\n');
  assert.match(tp, /Species Clause/);
  assert.match(tp, /Item Clause: 3 Pokémon hold Sitrus Berry/);
  assert.deepEqual(checkTeam(ix, team, F, 'box'), []);
});

test('Mega stats: holding the stone uses the Mega base stats', () => {
  const zard = sp('Charizard');
  const set = { ...blankSet(zard, F, ix), item: 'Charizardite Y', nature: 'Modest', sp: [0, 0, 0, 32, 0, 32] };
  const { stats, mega } = setStats(zard, set);
  assert.equal(mega.name, 'Charizard-Mega-Y');
  // Lv50 Champions: SpA = floor((159 + 20 + 32) * 1.1) = 232
  assert.equal(stats[3], Math.floor((mega.bs[3] + 20 + 32) * 1.1));
});

test('export -> import round trip, Showdown text with SP on the EVs line', () => {
  const sets = [
    { species: 'Incineroar', item: 'Sitrus Berry', ability: 'Intimidate', moves: ['Fake Out', 'Parting Shot', 'Flare Blitz', 'Throat Chop'], nature: 'Careful', sp: [32, 0, 2, 0, 32, 0] },
    { species: 'Charizard', item: 'Charizardite Y', ability: 'Blaze', moves: ['Heat Wave', 'Solar Beam', 'Protect', 'Weather Ball'], nature: 'Modest', sp: [2, 0, 0, 32, 0, 32] },
  ];
  const text = exportTeam(sets, F);
  assert.match(text, /^Incineroar @ Sitrus Berry\nAbility: Intimidate\nLevel: 50\nEVs: 32 HP \/ 2 Def \/ 32 SpD\nCareful Nature\n- Fake Out/);
  const back = importText(ix, text, F);
  assert.deepEqual(back.warnings, []);
  assert.deepEqual(back.sets, sets);
});

test('import never guesses: unknown names and EV spreads are reported, Megas map to base + stone', () => {
  const text = `Nick (Charizard-Mega-Y) (M)\nAbility: Drought\nEVs: 252 SpA / 4 SpD / 252 Spe\nTera Type: Fire\nTimid Nature\n- Heat Wave\n- Spore\n\nFakemon @ Leftovers\n- Tackle\n\nIncineroar @ Nonexistent Item\nAbility: Intimidate\n- Fake Out`;
  const { sets, warnings } = importText(ix, text, F);
  assert.equal(sets.length, 2);
  assert.equal(sets[0].species, 'Charizard');
  assert.equal(sets[0].item, 'Charizardite Y');
  assert.deepEqual(sets[0].moves, ['Heat Wave']);
  assert.deepEqual(sets[0].sp, [0, 0, 0, 0, 0, 0]);
  const w = warnings.join('\n');
  assert.match(w, /Fakemon: not a legal Pokémon/);
  assert.match(w, /Spore/);
  assert.match(w, /Tera/);
  assert.match(w, /252 SpA, 252 Spe is above 32/);
  assert.ok(!/Drought/.test(w)); // the held stone's Mega ability is accepted
  assert.equal(sets[0].ability, 'Blaze');
  assert.match(w, /Nonexistent Item/);
});

test('speciesUsage adds Mega keys to their species; setUsage / popularSet read real sheets only', () => {
  const u = speciesUsage(ix, [{ key: 'Charizard-Mega-Y', n: 10, pct: 5 }, { key: 'Charizard', n: 2, pct: 1 }, { key: 'Incineroar', n: 4, pct: 2 }]);
  assert.deepEqual(u.get('Charizard'), { pct: 6, n: 12 });
  const teams = [
    { mons: [{ s: 'Incineroar', k: 'Incineroar', item: 'Sitrus Berry', ability: 'Intimidate', moves: ['Fake Out', 'Throat Chop'], nature: null, sp: null }] },
    { mons: [{ s: 'Incineroar', k: 'Incineroar', item: 'Safety Goggles', ability: 'Intimidate', moves: ['Fake Out'], nature: null, sp: null }] },
    { mons: [{ s: 'Rillaboom', k: 'Rillaboom', item: 'Miracle Seed', ability: 'Grassy Surge', moves: ['Fake Out'] }] },
  ];
  const su = setUsage(teams, 'Incineroar');
  assert.equal(su.n, 2);
  assert.equal(su.moves.get('Fake Out'), 1);
  assert.equal(su.moves.get('Throat Chop'), 0.5);
  assert.equal(su.items.get('Sitrus Berry'), 0.5);
  assert.equal(setUsage(teams, 'Charizard').n, 0);
  const pop = popularSet(ix, su, sp('Incineroar'), F);
  assert.equal(pop.ability, 'Intimidate');
  assert.deepEqual(pop.moves, ['Fake Out', 'Throat Chop']);
});

test('typeSummary counts weak / resist / immune', () => {
  const rows = typeSummary([sp('Incineroar'), sp('Rillaboom')]);
  const ground = rows.find((r) => r.type === 'Ground');
  assert.equal(ground.weak, 1);
});

test('ts-data parser reads TS data literals and skips code', () => {
  const src = `export const X: {[k: string]: any} = {\n a: {num: 1, name: "A\\"b", list: ['x', 'y'], t: \`plain\`, n: null, f() { return 1; }},\n // c\n b: {inherit: true, x: -2.5},\n};`;
  const { data } = parseDataModule(src, 'X');
  assert.deepEqual(data.a, { num: 1, name: 'A"b', list: ['x', 'y'], t: 'plain', n: null });
  assert.deepEqual(data.b, { inherit: true, x: -2.5 });
  assert.ok(!('f' in data.a));
});

test('parseSpInput reads Showdown-style 32+ and 10- marks', () => {
  assert.deepEqual(parseSpInput('32+'), { sp: 32, mark: '+' });
  assert.deepEqual(parseSpInput(' 10 - '), { sp: 10, mark: '-' });
  assert.deepEqual(parseSpInput('4−'), { sp: 4, mark: '-' });
  assert.deepEqual(parseSpInput('7'), { sp: 7, mark: '' });
  assert.equal(parseSpInput('+').mark, '+');
  assert.ok(Number.isNaN(parseSpInput('+').sp));
  assert.ok(Number.isNaN(parseSpInput('abc').sp));
});

test('markNature sets the boosted and lowered stat like Showdown', () => {
  assert.equal(markNature('Hardy', 5, '+'), 'Jolly'); // +Spe, -SpA
  assert.equal(markNature('Hardy', 3, '+'), 'Modest'); // +SpA, -Atk
  assert.equal(markNature('Hardy', 1, '-'), 'Modest'); // -Atk, +SpA
  assert.equal(markNature('Jolly', 1, '-'), 'Timid');
  assert.equal(markNature('Adamant', 5, '+'), 'Jolly');
  assert.equal(markNature('Jolly', 3, '+'), 'Hardy'); // + on the lowered stat: neutral
  assert.equal(markNature('Serious', 4, '-').length > 0, true);
  assert.equal(markNature('Jolly', 0, '+'), 'Jolly'); // HP has no nature
  assert.equal(markNature('Jolly', 5, ''), 'Jolly');
});

test('import: a move listed twice is kept once and a fifth move is reported, not dropped silently (v1.23.13)', () => {
  const text = 'Incineroar @ Sitrus Berry\nAbility: Intimidate\n- Fake Out\n- Fake Out\n- Parting Shot\n- Flare Blitz\n- Protect\n- Will-O-Wisp';
  const { sets, warnings } = importText(ix, text, F);
  assert.deepEqual(sets[0].moves, ['Fake Out', 'Parting Shot', 'Flare Blitz', 'Protect']);
  assert.deepEqual(checkSet(ix, sets[0], F), []);
  assert.ok(warnings.some((w) => /"Fake Out" is listed twice/.test(w)), warnings.join('|'));
  assert.ok(warnings.some((w) => /more than 4 moves, "Will-O-Wisp" left out/.test(w)), warnings.join('|'));
});

test('import: sets run together (no blank lines) all arrive, and a line it cannot read is reported', () => {
  const text = 'Incineroar @ Sitrus Berry\nAbility: Intimidate\n- Fake Out\nCharizard-Mega-Y\n- Heat Wave\nZard (Charizard) @ Charizardite Y\n- Protect\nSolar Beam\nFakemon @ Leftovers\n- Tackle';
  const { sets, warnings } = importText(ix, text, F);
  assert.deepEqual(sets.map((s) => [s.species, s.item, s.moves]), [
    ['Incineroar', 'Sitrus Berry', ['Fake Out']], ['Charizard', 'Charizardite Y', ['Heat Wave']], ['Charizard', 'Charizardite Y', ['Protect']],
  ]);
  assert.match(warnings.join('\n'), /Charizard: the line "Solar Beam" was not understood/);
  assert.match(warnings.join('\n'), /Fakemon: not a legal Pokémon/);
  assert.equal(warnings.length, 2);
});

test('import: looks (Florges-Blue), battle-only formes and double-spaced or web text arrive as the Pokémon they are (v1.23.20)', () => {
  const read = (t) => { const r = importText(ix, t, F); return [r.sets.map((s) => [s.species, s.item, s.ability, s.moves, s.nature, s.sp[0]]), r.warnings]; };
  assert.deepEqual(read('Florges-Blue @ Leftovers\nAbility: Flower Veil\n- Moonblast\n\nVivillon-High Plains\n- Protect\n\nVivillon-Pokeball\n- Protect\n\nPalafin-Hero\nAbility: Zero to Hero\n- Jet Punch')[0]
    .map((s) => [s[0], s[3].length]), [['Florges', 1], ['Vivillon', 1], ['Vivillon-Pokeball', 1], ['Palafin', 1]]);
  const plain = 'Incineroar @ Sitrus Berry\nAbility: Intimidate\nLevel: 50\nEVs: 32 HP\nAdamant Nature\n- Fake Out\n- Protect\n\nGarchomp @ Life Orb\nAbility: Rough Skin\nJolly Nature\n- Earthquake';
  const want = [[['Incineroar', 'Sitrus Berry', 'Intimidate', ['Fake Out', 'Protect'], 'Adamant', 32], ['Garchomp', 'Life Orb', 'Rough Skin', ['Earthquake'], 'Jolly', 0]], []];
  for (const t of [plain, plain.replace(/\n+/g, '\n\n'), plain.replace(/ /g, '\u00a0'), plain.replace(/^- /gm, '• ')]) assert.deepEqual(read(t), want, JSON.stringify(t.slice(0, 60)));
});

test('every legal set survives export and import, whatever the nickname', () => {
  const nick = ['', 'Bob', 'me @ home', '#1', '===', '- dash -', '(o) (o)', 'Ability', 'Pikachu', 'Adamant Nature', 'EVs: lol', '😀'];
  legalPool(ix, F.id).forEach((s, i) => {
    const items = legalItems(ix, s, F);
    const set = { ...blankSet(s, F, ix), item: s.reqItem || items[i % items.length].name, nature: 'Modest', sp: [2, 0, 0, 32, 0, 32] };
    set.moves = legalMoves(ix, s, F).slice(i % 5, (i % 5) + 4).map((m) => m.name);
    const text = exportSet(set, F);
    const n = nick[i % nick.length];
    const named = n ? text.replace(/^(.*) @ /, (_, sp) => `${n} (${sp})${i % 2 ? ' (F)' : ''} @ `) : text;
    const { sets, warnings } = importText(ix, `${named}\n\n${text}`, F);
    assert.deepEqual([sets, warnings], [[set, set], []], named);
  });
});
