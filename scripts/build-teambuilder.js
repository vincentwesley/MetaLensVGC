#!/usr/bin/env node
// Builds public/data/teambuilder.json: the legal Pokémon, moves, abilities and items of each Champions format the
// Teambuilder offers, taken from Pokémon Showdown's own data files (github.com/smogon/pokemon-showdown, MIT).
//
// Usage: node scripts/build-teambuilder.js <path to a pokemon-showdown checkout> [commit sha] [commit date]
//   e.g. git clone --depth 1 https://github.com/smogon/pokemon-showdown /tmp/psd
//        node scripts/build-teambuilder.js /tmp/psd "$(git -C /tmp/psd rev-parse HEAD)" "$(git -C /tmp/psd log -1 --format=%cs)"
//
// The checkout is only READ (scripts/lib/ts-data.js parses its data files as data; no Showdown code runs). The rules
// below mirror Showdown's own code at that commit, so the result is what Showdown's teambuilder/validator allows:
//  - Data: the `champions` mod over base (gen9) data, merged like sim/dex.ts (missing = inherited, {inherit: true} =
//    shallow merge, null = removed). The mod's scripts cap move PP at 20.
//  - Species (sim/dex-species.ts): {tags of the base species, ...pokedex, ...formats-data}; formes with no formats
//    data take their base/battle-only species' tier. Selectable = exists, no isNonstandard, tier not Illegal, and not a
//    battle-only forme (Megas are reached by holding their stone).
//  - Movepool (dex-species getMovePool + learnsetParent): own learnset, then the base forme for formes without one;
//    the champions mod never goes to the pre-evolution. Only sources starting with "9". Moves with isNonstandard are
//    dropped (Obtainable).
//  - Abilities: the species' abilities, minus isNonstandard ones (Obtainable Abilities) and the Hidden one when
//    unreleasedHidden (Obtainable bans Unreleased).
//  - Items: no isNonstandard. Formats' own bans (config/formats.ts + data/mods/champions/rulesets.ts) are listed per format.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseDataModule } from './lib/ts-data.js';

const toID = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// The formats the Teambuilder offers, with their rules as written in config/formats.ts and the champions rulesets
// (checked by hand at the commit recorded in the output; `test/teambuilder-data.test.js` re-reads formats.ts for the
// banlists when a checkout is present). Flat Rules: Obtainable, Species Clause, Item Clause = 1, Adjust Level = 50,
// bans Mythical + Restricted Legendary.
export const FORMATS = [
  { id: 'M-D', showdown: '[Gen 9 Champions] VGC 2026 Reg M-D', label: 'VGC 2026 Reg M-D', game: 'doubles', reg: 'M-D', ruleset: 'Flat Rules', banlist: [] },
  { id: 'M-D-BSS', showdown: '[Gen 9 Champions] BSS Reg M-D', label: 'BSS Reg M-D (Singles)', game: 'singles', reg: 'M-D', ruleset: 'Flat Rules', banlist: [] },
  { id: 'M-C', showdown: '[Gen 9 Champions] VGC 2026 Reg M-C', label: 'VGC 2026 Reg M-C', game: 'doubles', reg: 'M-C', ruleset: 'Flat Rules', banlist: null /* read from formats.ts */ },
];
const RULESETS = {
  'Flat Rules': { itemClause: 1, banTags: ['Mythical', 'Restricted Legendary'] },
};

async function load(dir, file, name) {
  const src = await readFile(path.join(dir, file), 'utf8');
  const { data, skipped } = parseDataModule(src, name);
  return { data, skipped };
}

/** sim/dex.ts loadData: child mod table over the parent table. */
export function mergeMod(parent, child) {
  const out = { ...child };
  for (const id in parent) {
    if (out[id] === null) delete out[id];
    else if (!(id in out)) out[id] = parent[id];
    else if (out[id]?.inherit) {
      const c = { ...out[id] };
      delete c.inherit;
      out[id] = { ...parent[id], ...c };
    }
  }
  for (const id in out) if (out[id]?.inherit) { const c = { ...out[id] }; delete c.inherit; out[id] = c; }
  return out;
}

/** Banlist of a format, read from config/formats.ts source (the format object's `banlist: [...]`). */
export function formatBanlist(formatsSrc, name) {
  const at = formatsSrc.indexOf(`name: ${JSON.stringify(name)}`);
  if (at < 0) throw new Error(`format not found in formats.ts: ${name}`);
  const end = formatsSrc.indexOf('\n\t},', at);
  const block = formatsSrc.slice(at, end);
  const m = block.match(/banlist:\s*\[([\s\S]*?)\]/);
  if (!m) return [];
  return [...m[1].matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)].map((x) => x[2].replace(/\\'/g, "'"));
}

export function makeSpecies(dexData) {
  const { Pokedex, FormatsData } = dexData;
  const cache = new Map();
  const get = (nameOrId) => {
    const id = toID(nameOrId);
    if (cache.has(id)) return cache.get(id);
    const pd = Pokedex[id];
    if (!pd) { cache.set(id, null); return null; }
    const baseTags = pd.baseSpecies && Pokedex[toID(pd.baseSpecies)]?.tags;
    const s = { tags: baseTags, ...pd, ...(FormatsData[id] || {}) };
    s.id = id;
    s.tags = s.tags || [];
    s.baseSpecies = s.baseSpecies || s.name;
    s.forme = s.forme || '';
    s.isMega = s.forme.includes('Mega') || undefined;
    s.isPrimal = s.forme === 'Primal' || undefined;
    s.battleOnly = s.battleOnly || (s.isMega || s.isPrimal ? s.baseSpecies : undefined);
    s.changesFrom = s.changesFrom || (s.battleOnly !== s.baseSpecies ? s.battleOnly : s.baseSpecies);
    if (Array.isArray(s.changesFrom)) s.changesFrom = s.changesFrom[0];
    if (Array.isArray(s.battleOnly)) s.battleOnly = s.battleOnly[0];
    if (!s.tier && !s.doublesTier && !s.natDexTier && s.baseSpecies !== s.name) {
      const from = s.battleOnly ? FormatsData[toID(s.battleOnly)] : FormatsData[toID(s.baseSpecies)];
      s.tier = from?.tier || 'Illegal';
      s.doublesTier = from?.doublesTier || s.tier;
    }
    if (!s.tier) s.tier = 'Illegal';
    if (!s.doublesTier) s.doublesTier = s.tier;
    cache.set(id, s);
    return s;
  };
  return get;
}

/** dex-species getMovePool(id) for a champions dex (non-natdex). */
export function movePool(getSpecies, Learnsets, id) {
  const pool = new Set();
  const seen = new Set();
  let sp = getSpecies(id);
  let eggOnly = false;
  const learnsetParent = (s) => {
    if (!Learnsets[s.id]?.learnset && s.forme) return getSpecies(s.changesFrom || s.baseSpecies);
    if (s.prevo) return null; // champions mod: never the pre-evolution
    if (s.changesFrom && s.baseSpecies !== 'Kyurem') return getSpecies(s.changesFrom);
    if (s.baseSpecies && getSpecies(s.baseSpecies)?.prevo) {
      let b = getSpecies(s.baseSpecies);
      while (b.prevo) b = getSpecies(b.prevo);
      return b;
    }
    return null;
  };
  while (sp && !seen.has(sp.id)) {
    seen.add(sp.id);
    const ls = Learnsets[sp.id]?.learnset;
    if (!ls) {
      if ((sp.changesFrom || sp.baseSpecies) !== sp.name) { sp = getSpecies(sp.changesFrom || sp.baseSpecies); continue; }
      break;
    }
    for (const mid in ls) {
      const src = ls[mid] || [];
      if (eggOnly ? src.some((x) => x.startsWith('9E')) : src.some((x) => x.startsWith('9'))) pool.add(mid);
    }
    if (sp.evoRegion) eggOnly = true;
    sp = learnsetParent(sp);
  }
  return pool;
}

const spriteId = (s) => s.id;

export async function buildTeambuilder(psd, { commit = null, date = null } = {}) {
  const D = (f) => path.join('data', f);
  const base = {
    Pokedex: (await load(psd, D('pokedex.ts'), 'Pokedex')).data,
    FormatsData: (await load(psd, D('formats-data.ts'), 'FormatsData')).data,
    Learnsets: (await load(psd, D('learnsets.ts'), 'Learnsets')).data,
    Items: (await load(psd, D('items.ts'), 'Items')).data,
    Moves: (await load(psd, D('moves.ts'), 'Moves')).data,
    Abilities: (await load(psd, D('abilities.ts'), 'Abilities')).data,
  };
  const mod = {
    FormatsData: (await load(psd, D('mods/champions/formats-data.ts'), 'FormatsData')).data,
    Learnsets: (await load(psd, D('mods/champions/learnsets.ts'), 'Learnsets')).data,
    Items: (await load(psd, D('mods/champions/items.ts'), 'Items')).data,
    Moves: (await load(psd, D('mods/champions/moves.ts'), 'Moves')).data,
    Abilities: (await load(psd, D('mods/champions/abilities.ts'), 'Abilities')).data,
  };
  const text = {
    moves: (await load(psd, D('text/moves.ts'), 'MovesText')).data,
    items: (await load(psd, D('text/items.ts'), 'ItemsText')).data,
    abilities: (await load(psd, D('text/abilities.ts'), 'AbilitiesText')).data,
  };
  const natures = (await load(psd, D('natures.ts'), 'Natures')).data;
  const formatsSrc = await readFile(path.join(psd, 'config/formats.ts'), 'utf8');

  const dex = {
    Pokedex: base.Pokedex, // the champions mod has no pokedex.ts
    FormatsData: mergeMod(base.FormatsData, mod.FormatsData),
    Learnsets: mergeMod(base.Learnsets, mod.Learnsets),
    Items: mergeMod(base.Items, mod.Items),
    Moves: mergeMod(base.Moves, mod.Moves),
    Abilities: mergeMod(base.Abilities, mod.Abilities),
  };
  for (const id in dex.Moves) if (dex.Moves[id].pp > 20) dex.Moves[id] = { ...dex.Moves[id], pp: 20 }; // champions scripts.ts init
  const getSpecies = makeSpecies(dex);
  const desc = (t, k) => {
    const e = t[k];
    if (!e) return '';
    return e.champions?.shortDesc || e.champions?.desc || e.shortDesc || e.desc || '';
  };

  const moveOk = (id) => dex.Moves[id] && !dex.Moves[id].isNonstandard && dex.Moves[id].name;
  const itemOk = (id) => dex.Items[id] && !dex.Items[id].isNonstandard && dex.Items[id].name;
  const abilityOk = (name) => { const a = dex.Abilities[toID(name)]; return a && !a.isNonstandard; };

  // legal items
  const items = [];
  const itemIndex = new Map();
  for (const id of Object.keys(dex.Items).sort()) {
    if (!itemOk(id)) continue;
    const it = dex.Items[id];
    const e = { id, name: it.name, desc: desc(text.items, id) };
    if (it.megaStone) e.mega = it.megaStone;
    if (it.itemUser) e.users = it.itemUser;
    itemIndex.set(id, items.length);
    items.push(e);
  }

  // species
  const moveUse = new Map();
  const species = [];
  const problems = [];
  for (const id of Object.keys(dex.Pokedex)) {
    const s = getSpecies(id);
    if (!s || s.isNonstandard || s.tier === 'Illegal' || s.battleOnly || !s.baseStats) continue;
    if (s.num <= 0) continue;
    const ab = {};
    const dropped = [];
    for (const [k, v] of Object.entries(s.abilities || {})) {
      if (!v) continue;
      if (k === 'H' && s.unreleasedHidden) { dropped.push(`${v} (unreleased Hidden Ability)`); continue; }
      if (!abilityOk(v)) { dropped.push(`${v} (${dex.Abilities[toID(v)]?.isNonstandard || 'unknown'})`); continue; }
      ab[k] = v;
    }
    const pool = [...movePool(getSpecies, dex.Learnsets, id)].filter(moveOk).sort();
    if (!pool.length) problems.push(`${s.name}: no legal moves`);
    for (const m of pool) moveUse.set(m, (moveUse.get(m) || 0) + 1);
    const b = s.baseStats;
    const megas = [];
    for (const it of items) {
      const target = it.mega?.[s.name];
      if (!target) continue;
      const m = getSpecies(target);
      if (!m || m.isNonstandard || m.tier === 'Illegal') continue; // a stone whose Mega is not in the game
      const mb = m.baseStats;
      megas.push({ item: it.name, name: m.name, types: m.types, bs: [mb.hp, mb.atk, mb.def, mb.spa, mb.spd, mb.spe], ability: m.abilities?.[0] || null });
    }
    const e = {
      name: s.name, id: spriteId(s), num: s.num, types: s.types,
      bs: [b.hp, b.atk, b.def, b.spa, b.spd, b.spe],
      abilities: ab,
      tier: s.tier, dtier: s.doublesTier,
      weightkg: s.weightkg,
      moves: pool,
    };
    if (s.tags?.length) e.tags = s.tags;
    if (s.gender) e.gender = s.gender;
    if (s.requiredItem && !s.battleOnly) e.reqItem = s.requiredItem;
    if (megas.length) e.megas = megas;
    if (dropped.length) e.droppedAbilities = dropped;
    if (s.baseSpecies !== s.name) e.base = s.baseSpecies;
    species.push(e);
  }
  species.sort((a, b) => a.num - b.num || a.name.localeCompare(b.name));

  // moves used by any species, as an indexed table
  const moveIds = [...moveUse.keys()].sort();
  const moveIdx = new Map(moveIds.map((m, i) => [m, i]));
  const moves = moveIds.map((id) => {
    const m = dex.Moves[id];
    const o = { id, name: m.name, type: m.type, cat: m.category, bp: m.basePower || 0, acc: m.accuracy === true ? null : m.accuracy, pp: m.pp, prio: m.priority || 0, target: m.target, desc: desc(text.moves, id) };
    const fl = Object.keys(m.flags || {}).filter((f) => ['contact', 'sound', 'punch', 'bite', 'slicing', 'pulse', 'bullet', 'wind'].includes(f));
    if (fl.length) o.flags = fl;
    return o;
  });
  for (const sp of species) sp.moves = sp.moves.map((m) => moveIdx.get(m));

  const abilityNames = new Set();
  for (const sp of species) for (const a of Object.values(sp.abilities)) abilityNames.add(a);
  for (const sp of species) for (const m of sp.megas || []) if (m.ability) abilityNames.add(m.ability);
  const abilities = Object.fromEntries([...abilityNames].sort().map((a) => [a, desc(text.abilities, toID(a))]));

  const formats = FORMATS.map((f) => {
    const rs = RULESETS[f.ruleset];
    const banlist = f.banlist ?? formatBanlist(formatsSrc, f.showdown);
    const bans = { species: [], items: [], moves: [], abilities: [] };
    const unknown = [];
    for (const name of banlist) {
      const id = toID(name);
      if (dex.Pokedex[id]) bans.species.push(dex.Pokedex[id].name);
      else if (dex.Items[id]) bans.items.push(dex.Items[id].name);
      else if (dex.Moves[id]) bans.moves.push(dex.Moves[id].name);
      else if (dex.Abilities[id]) bans.abilities.push(dex.Abilities[id].name);
      else unknown.push(name);
    }
    if (unknown.length) throw new Error(`${f.id}: banlist entries not understood: ${unknown.join(', ')}`);
    // Species Clause, Adjust Level = 50, Stat Points 66 / 32 (sim/dex-formats.ts evLimit for champions; team-validator.ts)
    return { id: f.id, label: f.label, showdown: f.showdown, formatid: toID(f.showdown), game: f.game, reg: f.reg, ruleset: f.ruleset,
      level: 50, sp: { total: 66, max: 32 }, itemClause: rs.itemClause, banTags: rs.banTags, bans, ...(f.draft ? { draft: true } : {}) };
  });

  return {
    version: 1,
    generated: new Date().toISOString(),
    source: {
      name: 'Pokémon Showdown',
      repo: 'https://github.com/smogon/pokemon-showdown',
      licence: 'MIT',
      commit, date,
      files: ['data/pokedex.ts', 'data/formats-data.ts', 'data/learnsets.ts', 'data/items.ts', 'data/moves.ts', 'data/abilities.ts',
        'data/natures.ts', 'data/text/{moves,items,abilities}.ts', 'data/mods/champions/{formats-data,learnsets,items,moves,abilities}.ts', 'config/formats.ts'],
    },
    formats,
    natures: Object.fromEntries(Object.values(natures).map((n) => [n.name, { plus: n.plus || null, minus: n.minus || null }])),
    species, moves, items, abilities,
    problems,
  };
}

if (process.argv[1]?.endsWith('build-teambuilder.js')) {
  const [psd, commit = null, date = null] = process.argv.slice(2);
  if (!psd) { console.error('usage: node scripts/build-teambuilder.js <pokemon-showdown checkout> [commit] [date]'); process.exit(1); }
  const out = await buildTeambuilder(psd, { commit, date });
  const file = path.join(process.cwd(), 'public', 'data', 'teambuilder.json');
  await writeFile(file, JSON.stringify(out));
  console.log(JSON.stringify({ species: out.species.length, moves: out.moves.length, items: out.items.length, abilities: Object.keys(out.abilities).length, problems: out.problems, bytes: JSON.stringify(out).length }));
}
