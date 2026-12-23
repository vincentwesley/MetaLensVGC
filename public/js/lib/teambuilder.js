// Pure Teambuilder logic (no DOM, no fetch): legal pools per format, pool filters, set/team checks, Showdown text
// import/export. Data = public/data/teambuilder.json (scripts/build-teambuilder.js, from Pokémon Showdown's own data).
// Stat math goes through stats.js (Champions Stat Points: 0-32 per stat, 66 total, Level 50).
import { calcStats, NATURES, RULES } from './stats.js';
import { effectiveness, TYPES } from './types.js';

export const toID = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const STAT_LABELS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const STAT_INDEX = { hp: 0, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 };

/** Index the data file once: lookups by id, moves resolved per species. */
export function indexData(tb) {
  const byId = new Map();
  for (const s of tb.species) byId.set(toID(s.name), s);
  const moveById = new Map(tb.moves.map((m) => [m.id, m]));
  const itemById = new Map(tb.items.map((i) => [i.id, i]));
  const abilityById = new Map(Object.keys(tb.abilities).map((a) => [toID(a), a]));
  const formatById = new Map(tb.formats.map((f) => [f.id, f]));
  const movesOf = new Map(tb.species.map((s) => [s.name, new Set(s.moves.map((i) => tb.moves[i].id))]));
  return { tb, byId, moveById, itemById, abilityById, formatById, movesOf };
}

const isBannedSpecies = (s, f) => f.bans.species.includes(s.name) || (s.base && f.bans.species.includes(s.base))
  || (s.tags || []).some((t) => f.banTags.includes(t));

/** Legal species of a format (Showdown: banning a species name also bans its formes). */
export function legalPool(ix, formatId) {
  const f = ix.formatById.get(formatId);
  if (!f) return [];
  return ix.tb.species.filter((s) => !isBannedSpecies(s, f));
}

export function legalMoves(ix, species, f) {
  const set = ix.movesOf.get(species.name) || new Set();
  return [...set].map((id) => ix.moveById.get(id)).filter((m) => !f.bans.moves.includes(m.name));
}

/** Items a species can usefully hold in this format: every legal non-stone item, plus its own Mega stones. */
export function legalItems(ix, species, f) {
  return ix.tb.items.filter((it) => {
    if (f.bans.items.includes(it.name)) return false;
    if (species?.reqItem) return it.name === species.reqItem;
    if (it.mega) return species ? Boolean(it.mega[species.name]) : true;
    return true;
  });
}

export function legalAbilities(species, f) {
  return Object.values(species.abilities).filter((a) => !f.bans.abilities.includes(a));
}

/** The Mega a set turns into, if its item is one of the species' stones. */
export function megaOfSet(species, item) {
  return (species?.megas || []).find((m) => m.item === item) || null;
}

// ---- VGC staples, checked from each species' real movepool / abilities --------------------------------------------
const PROTECT = ['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'obstruct'];
const SPREAD_TARGETS = new Set(['allAdjacentFoes', 'allAdjacent']);
export const STAPLES = [
  { id: 'fakeout', label: 'Fake Out', moves: ['fakeout'] },
  { id: 'tailwind', label: 'Tailwind', moves: ['tailwind'] },
  { id: 'trickroom', label: 'Trick Room', moves: ['trickroom'] },
  { id: 'redirect', label: 'Follow Me / Rage Powder', moves: ['followme', 'ragepowder', 'spotlight'] },
  { id: 'protect', label: 'Protect (any)', moves: PROTECT },
  { id: 'wideguard', label: 'Wide Guard', moves: ['wideguard'] },
  { id: 'helpinghand', label: 'Helping Hand', moves: ['helpinghand'] },
  { id: 'speeddrop', label: 'Icy Wind / Electroweb', moves: ['icywind', 'electroweb', 'bulldoze', 'rocktomb', 'scaryface'] },
  { id: 'intimidate', label: 'Intimidate', ability: 'Intimidate' },
  { id: 'spread', label: 'Spread attack', test: (m) => m.bp > 0 && SPREAD_TARGETS.has(m.target) },
  { id: 'priority', label: 'Priority attack', test: (m) => m.bp > 0 && m.prio > 0 },
];

export function hasStaple(ix, species, staple, f) {
  if (staple.ability) return legalAbilities(species, f).includes(staple.ability);
  const moves = legalMoves(ix, species, f);
  if (staple.moves) return moves.some((m) => staple.moves.includes(m.id));
  return moves.some(staple.test);
}

export function weakTo(types, atk) { return effectiveness(atk, types) > 1; }
export function resists(types, atk) { return effectiveness(atk, types) < 1; }

/**
 * filters: { q, types: [] (must have all), moves: [moveId] (learns all), ability, staples: [id],
 *   min: {hp..spe, bst}, max: {...}, weak: [type] (weak to all), resist: [type] (resists all) }
 */
export function filterPool(ix, pool, filters = {}, f) {
  const q = toID(filters.q);
  const want = (filters.moves || []).map(toID).filter(Boolean);
  const staples = (filters.staples || []).map((id) => STAPLES.find((s) => s.id === id)).filter(Boolean);
  const ab = filters.ability ? toID(filters.ability) : '';
  return pool.filter((s) => {
    if (q && !toID(s.name).includes(q)) return false;
    for (const t of filters.types || []) if (!s.types.includes(t)) return false;
    if (ab && !legalAbilities(s, f).some((a) => toID(a) === ab)) return false;
    if (want.length) {
      const mv = ix.movesOf.get(s.name);
      for (const m of want) if (!mv.has(m) || f.bans.moves.includes(ix.moveById.get(m)?.name)) return false;
    }
    for (const st of staples) if (!hasStaple(ix, s, st, f)) return false;
    const bst = s.bs.reduce((a, b) => a + b, 0);
    for (const [k, v] of Object.entries(filters.min || {})) {
      if (v == null || v === '') continue;
      const val = k === 'bst' ? bst : s.bs[STAT_INDEX[k]];
      if (val < Number(v)) return false;
    }
    for (const [k, v] of Object.entries(filters.max || {})) {
      if (v == null || v === '') continue;
      const val = k === 'bst' ? bst : s.bs[STAT_INDEX[k]];
      if (val > Number(v)) return false;
    }
    for (const t of filters.weak || []) if (!weakTo(s.types, t)) return false;
    for (const t of filters.resist || []) if (!resists(s.types, t)) return false;
    return true;
  });
}

export const bstOf = (s) => s.bs.reduce((a, b) => a + b, 0);

// ---- sets ----------------------------------------------------------------------------------------------------------
export function blankSet(species, f, ix) {
  const items = species?.reqItem ? [species.reqItem] : [];
  return {
    species: species ? species.name : '',
    item: items[0] || '',
    ability: species ? (legalAbilities(species, f)[0] || '') : '',
    moves: [],
    nature: 'Hardy',
    sp: [0, 0, 0, 0, 0, 0],
  };
}

export function setStats(species, set) {
  const mega = megaOfSet(species, set.item);
  const bs = mega ? mega.bs : species.bs;
  return { stats: calcStats(bs, set.sp, set.nature, RULES.sp), mega };
}

/** Showdown's shortcut: "32+" / "10-" in a Stat Points box. Returns { sp, mark } where mark is '+', '-' or ''. */
export function parseSpInput(raw) {
  const m = String(raw ?? '').trim().match(/^(\d*)\s*([+\-−]?)$/);
  if (!m) return { sp: Number.NaN, mark: '' };
  return { sp: m[1] === '' ? Number.NaN : Number(m[1]), mark: m[2] === '−' ? '-' : m[2] };
}

/** The nature after marking stat `statIdx` (1-5; HP has no nature) as '+' or '-'. Marking the stat that already
 * has the other mark gives a neutral nature. When the other side was neutral it falls on the unused attacking stat
 * (SpA, or Atk when SpA is the one marked), as Showdown does. */
export function markNature(nature, statIdx, mark) {
  if (!(statIdx >= 1 && statIdx <= 5) || (mark !== '+' && mark !== '-')) return nature;
  const cur = NATURES[nature] || { plus: null, minus: null };
  let plus = cur.plus, minus = cur.minus;
  if (mark === '+') { plus = statIdx; if (minus === statIdx) minus = null; else if (minus == null) minus = statIdx === 3 ? 1 : 3; }
  else { minus = statIdx; if (plus === statIdx) plus = null; else if (plus == null) plus = statIdx === 3 ? 1 : 3; }
  if (plus == null || minus == null || plus === minus) return NATURES[nature] && NATURES[nature].plus == null ? nature : 'Hardy';
  return Object.keys(NATURES).find((n) => NATURES[n].plus === plus && NATURES[n].minus === minus) || nature;
}

/** Problems with one set in a format, in Showdown's words where it has them. Empty array = legal. */
export function checkSet(ix, set, f) {
  const out = [];
  const s = ix.byId.get(toID(set.species));
  if (!s) return [`${set.species || 'An empty slot'} is not in this format's Pokémon list.`];
  const name = s.name;
  if (isBannedSpecies(s, f)) out.push(`${name} is banned in ${f.label}.`);
  if (set.ability && !legalAbilities(s, f).includes(set.ability)) out.push(`${name} can't have ${set.ability}.`);
  if (!set.ability) out.push(`${name} needs an ability.`);
  if (set.item) {
    const it = ix.itemById.get(toID(set.item));
    if (!it) out.push(`${set.item} is not a legal item in ${f.label}.`);
    else if (f.bans.items.includes(it.name)) out.push(`${it.name} is banned in ${f.label}.`);
    else if (it.mega && !it.mega[name]) out.push(`${name} can't Mega Evolve with ${it.name}.`);
  }
  if (s.reqItem && set.item !== s.reqItem) out.push(`${name} must hold ${s.reqItem}.`);
  // Draft league rules (sets sent from the Draft tab): a drafted Mega holds its stone; a drafted base form can't.
  if (set.lock && set.item !== set.lock) out.push(`League rule: drafted as a Mega, ${name} must hold ${set.lock}.`);
  if (set.item && (set.ban || []).includes(set.item)) out.push(`League rule: ${name} was drafted without its Mega, so it can't hold ${set.item}.`);
  const mv = ix.movesOf.get(name);
  const seen = new Set();
  for (const m of set.moves) {
    if (!m) continue;
    const id = toID(m);
    const move = ix.moveById.get(id);
    if (!move || !mv.has(id)) out.push(`${name} can't learn ${m}.`);
    else if (f.bans.moves.includes(move.name)) out.push(`${move.name} is banned in ${f.label}.`);
    if (seen.has(id)) out.push(`${name} has ${m} more than once.`);
    seen.add(id);
  }
  if (set.moves.filter(Boolean).length > 4) out.push(`${name} has more than 4 moves.`);
  if (!set.moves.filter(Boolean).length) out.push(`${name} has no moves.`);
  if (!NATURES[set.nature]) out.push(`${set.nature} is not a nature.`);
  for (let i = 0; i < 6; i++) if (set.sp[i] > f.sp.max) out.push(`${name} has more than ${f.sp.max} Stat Points in ${STAT_LABELS[i]}.`);
  const total = set.sp.reduce((a, b) => a + b, 0);
  if (total > f.sp.total) out.push(`${name} has ${total} total Stat Points, more than the limit of ${f.sp.total}.`);
  return out;
}

/** Team-level checks: Species Clause, Item Clause, size. kind 'box' skips size and clauses (a pool, not a team). */
export function checkTeam(ix, sets, f, kind = 'team') {
  const out = [];
  if (kind !== 'team') return out;
  if (sets.length > 6) out.push('A team has at most 6 Pokémon.');
  const nums = new Map();
  for (const set of sets) {
    const s = ix.byId.get(toID(set.species));
    if (!s) continue;
    if (nums.has(s.num)) out.push(`Species Clause: ${nums.get(s.num)} and ${s.name} are the same species.`);
    else nums.set(s.num, s.name);
  }
  if (f.itemClause) {
    const items = new Map();
    for (const set of sets) {
      if (!set.item) continue;
      items.set(set.item, (items.get(set.item) || 0) + 1);
    }
    for (const [it, c] of items) if (c > f.itemClause) out.push(`Item Clause: ${c} Pokémon hold ${it} (limit ${f.itemClause}).`);
  }
  return out;
}

// ---- Showdown text ------------------------------------------------------------------------------------------------
/** Showdown export text. Champions formats keep Stat Points on the "EVs:" line, IVs are always 31 (omitted). */
export function exportSet(set, f) {
  if (!set.species) return '';
  const lines = [set.item ? `${set.species} @ ${set.item}` : set.species];
  if (set.ability) lines.push(`Ability: ${set.ability}`);
  lines.push(`Level: ${f?.level ?? 50}`);
  const ev = set.sp.map((v, i) => (v > 0 ? `${v} ${STAT_LABELS[i]}` : null)).filter(Boolean);
  if (ev.length) lines.push(`EVs: ${ev.join(' / ')}`);
  if (set.nature) lines.push(`${set.nature} Nature`);
  for (const m of set.moves) if (m) lines.push(`- ${m}`);
  return lines.join('\n');
}

export function exportTeam(sets, f) {
  return sets.filter((s) => s.species).map((s) => exportSet(s, f)).join('\n\n') + '\n';
}

const LABEL_INDEX = { hp: 0, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 };

/**
 * Parses Showdown text into sets, matched against the format's data. Never guesses: a name the data does not know
 * is reported in `warnings` and left out of the set. A Mega species name becomes its base species holding the stone.
 */
export function importText(ix, text, f) {
  const sets = [];
  const warnings = [];
  const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (/^===/.test(lines[0])) lines.shift(); // "=== [format] Team name ===" header
    if (!lines.length) continue;
    const head = lines[0];
    const at = head.lastIndexOf(' @ ');
    let left = (at === -1 ? head : head.slice(0, at)).trim();
    let item = at === -1 ? '' : head.slice(at + 3).trim();
    left = left.replace(/\s*\((M|F)\)\s*$/, '');
    const nick = left.match(/^(.*)\(([^()]+)\)\s*$/);
    let speciesName = nick ? nick[2].trim() : left.trim();
    let s = ix.byId.get(toID(speciesName));
    if (!s) {
      // a Mega written as its own species: base + its stone
      const owner = ix.tb.species.find((x) => (x.megas || []).some((m) => toID(m.name) === toID(speciesName)));
      if (owner) {
        const mg = owner.megas.find((m) => toID(m.name) === toID(speciesName));
        s = owner;
        if (!item) item = mg.item;
      }
    }
    if (!s) { warnings.push(`${speciesName}: not a legal Pokémon in ${f.label}, skipped.`); continue; }
    const set = blankSet(s, f, ix);
    set.ability = '';
    if (item) {
      const it = ix.itemById.get(toID(item));
      if (it) set.item = it.name; else { set.item = ''; warnings.push(`${s.name}: item "${item}" is not legal in ${f.label}, left empty.`); }
    }
    for (const line of lines.slice(1)) {
      let m;
      if ((m = line.match(/^Ability:\s*(.+)$/i))) {
        const a = ix.abilityById.get(toID(m[1]));
        if (a && Object.values(s.abilities).includes(a)) set.ability = a;
        else if (a && megaOfSet(s, set.item)?.ability === a) { /* the Mega's own ability (sheets often list it): base ability is set below */ }
        else warnings.push(`${s.name}: ability "${m[1].trim()}" is not legal for it, left empty.`);
      } else if ((m = line.match(/^(EVs|SPs):\s*(.+)$/i))) {
        const vals = [0, 0, 0, 0, 0, 0];
        for (const part of m[2].split('/')) {
          const pm = part.trim().match(/^(\d+)\s+(\w+)$/);
          const idx = pm ? LABEL_INDEX[pm[2].toLowerCase()] : null;
          if (idx != null) vals[idx] = Number(pm[1]);
        }
        const over = vals.map((v, i) => (v > f.sp.max ? `${v} ${STAT_LABELS[i]}` : null)).filter(Boolean);
        // One value above the cap means a classic EV spread (252 / 4 / 252): the whole line is dropped, never scaled.
        if (over.length) warnings.push(`${s.name}: ${over.join(', ')} is above ${f.sp.max} Stat Points (a classic EV spread?), so its spread was left at 0.`);
        else set.sp = vals;
      } else if ((m = line.match(/^(\w+)\s+Nature$/i))) {
        const n = Object.keys(NATURES).find((k) => k.toLowerCase() === m[1].toLowerCase());
        if (n) set.nature = n; else warnings.push(`${s.name}: "${m[1]}" is not a nature.`);
      } else if ((m = line.match(/^-\s*(.+)$/))) {
        const name = m[1].trim().replace(/\s*\[.*\]$/, '');
        const mv = ix.moveById.get(toID(name)) || (toID(name).startsWith('hiddenpower') ? null : null);
        if (mv && ix.movesOf.get(s.name).has(mv.id)) {
          if (set.moves.includes(mv.name)) warnings.push(`${s.name}: "${mv.name}" is listed twice, kept once.`);
          else if (set.moves.length < 4) set.moves.push(mv.name);
          else warnings.push(`${s.name}: more than 4 moves, "${mv.name}" left out.`);
        }
        else warnings.push(`${s.name}: can't learn "${name}" in ${f.label}, skipped.`);
      } else if (/^(Level|IVs|Tera Type|Shiny|Happiness|Gigantamax|Dynamax Level|Hidden Power):/i.test(line)) {
        if (/^Tera Type:/i.test(line)) warnings.push(`${s.name}: Tera is not in Champions, ignored.`);
      }
    }
    if (!set.ability) set.ability = legalAbilities(s, f)[0] || '';
    if (set.sp.reduce((a, b) => a + b, 0) > f.sp.total) warnings.push(`${s.name}: more than ${f.sp.total} Stat Points in total.`);
    sets.push(set);
  }
  return { sets, warnings };
}

// ---- usage (MetaLens tournament data) ------------------------------------------------------------------------------
/** Usage share per selectable species: the species plus its Mega forms (sheets count each Mega key separately). */
export function speciesUsage(ix, usageRows) {
  const byKey = new Map(usageRows.map((r) => [r.key, r]));
  const out = new Map();
  for (const s of ix.tb.species) {
    let pct = 0;
    let n = 0;
    for (const k of [s.name, ...(s.megas || []).map((m) => m.name)]) {
      const r = byKey.get(k);
      if (r) { pct += r.pct; n += r.n; }
    }
    if (n) out.set(s.name, { pct, n });
  }
  return out;
}

/** Type summary for a group of sets/species: per attacking type, how many are weak / resist / immune. */
export function typeSummary(speciesList) {
  return TYPES.map((t) => {
    let weak = 0, resist = 0, immune = 0;
    for (const s of speciesList) {
      const e = effectiveness(t, s.types);
      if (e === 0) immune++;
      else if (e > 1) weak++;
      else if (e < 1) resist++;
    }
    return { type: t, weak, resist, immune };
  });
}

/**
 * What real tournament sheets give one species (any of its Mega forms counts, sheets name the base forme in `s`):
 * share of its sheets with each item / ability / move. n = sheets. Sheets carry no Stat Points or natures.
 */
export function setUsage(teams, speciesName) {
  const items = new Map(), abilities = new Map(), moves = new Map();
  let n = 0;
  for (const t of teams) {
    for (const m of t.mons) {
      if (m.s !== speciesName) continue;
      n++;
      if (m.item) items.set(m.item, (items.get(m.item) || 0) + 1);
      if (m.ability) abilities.set(m.ability, (abilities.get(m.ability) || 0) + 1);
      for (const mv of new Set(m.moves || [])) moves.set(mv, (moves.get(mv) || 0) + 1);
    }
  }
  const share = (map) => new Map([...map].sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, c / n]));
  return { n, items: share(items), abilities: share(abilities), moves: share(moves) };
}

/** The most common legal item, ability and four moves from setUsage; null when no sheet has the species. */
export function popularSet(ix, su, species, f) {
  if (!su?.n) return null;
  const legalMv = new Set(legalMoves(ix, species, f).map((m) => m.name));
  const legalIt = new Set(legalItems(ix, species, f).map((i) => i.name));
  const legalAb = new Set(legalAbilities(species, f));
  const moves = [...su.moves.keys()].filter((m) => legalMv.has(m)).slice(0, 4);
  const item = [...su.items.keys()].find((i) => legalIt.has(i)) || '';
  const ability = [...su.abilities.keys()].find((a) => legalAb.has(a)) || '';
  return { item, ability, moves, shares: { item: su.items.get(item) || 0, ability: su.abilities.get(ability) || 0, moves: moves.map((m) => su.moves.get(m)) } };
}

/**
 * Split saved Teambuilder docs into the ones this version can open and the ones it parks in the save. A doc is
 * parked, never deleted, when its format isn't offered (it comes back with the format) or when it isn't shaped
 * like a saved team (sets not a list of sets), so a damaged save can't stop the Teambuilder from opening and is
 * still kept for a later version. Entries that aren't objects carry nothing and are dropped.
 */
export function sortDocs(docs, parked, hasFormat) {
  const arr = (x) => (Array.isArray(x) ? x : []);
  const all = [...arr(docs), ...arr(parked)].filter((d) => d && typeof d === 'object' && !Array.isArray(d));
  const usable = (d) => hasFormat(d.format) && Array.isArray(d.sets)
    && d.sets.every((x) => x && typeof x === 'object' && !Array.isArray(x) && Array.isArray(x.moves) && Array.isArray(x.sp));
  return { docs: all.filter(usable), parked: all.filter((d) => !usable(d)) };
}
