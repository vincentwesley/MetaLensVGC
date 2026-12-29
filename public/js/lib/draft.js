// Draft board logic (pure: no DOM, no fetch). Used by js/tools/draft.js and the unit tests.
// A league list names draft entries ("Incineroar", "Mega Charizard Y", "Tauros-Aqua"); each entry is resolved
// to Pokémon Showdown data (teambuilder.json) by fixed rules, never by fuzzy matching: what does not resolve is
// reported as unmatched, never guessed.
import { toID, legalPool, legalAbilities, STAPLES, blankSet, popularSet, exportTeam } from './teambuilder.js';
import { TYPES, effectiveness } from './types.js';
import { calcStat } from './stats.js';
import { plural } from './plural.js';

// League spellings that differ from Showdown names. Each is a known Showdown rename, listed so it can be checked.
export const LEAGUE_ALIASES = {
  'tauros-aqua': 'Tauros-Paldea-Aqua',
  'tauros-blaze': 'Tauros-Paldea-Blaze',
  'tauros-paldea': 'Tauros-Paldea-Combat',
};

const MEGA_RX = /^mega\s+(.+?)(?:\s+([xyz]))?$/i;

/**
 * Resolve league entries [[label, points], ...] against the data.
 * Returns { entries, unmatched: [{label, points}], illegal: [entry] }.
 * entry = { id, label, points, mega: bool, species: [names], megaNames: [names], stone, group, types, bs, abilities,
 *   keys: [usage keys], legal, note }
 */
export function resolveEntries(ix, list, f) {
  const legal = new Set(legalPool(ix, f.id).map((s) => s.name));
  const megaIndex = new Map(); // id(mega name) -> { s, m }
  for (const s of ix.tb.species) for (const m of s.megas || []) megaIndex.set(toID(m.name), { s, m });
  const entries = [], unmatched = [], illegal = [];
  const seen = new Set();
  for (const [rawLabel, rawPoints] of list) {
    const label = String(rawLabel ?? '').trim();
    const points = Number(rawPoints);
    if (!label || !Number.isFinite(points)) continue;
    const id = toID(label);
    if (seen.has(id)) continue;
    seen.add(id);
    const e = resolveOne(ix, label, megaIndex);
    if (!e) { unmatched.push({ label, points }); continue; }
    e.id = id; e.label = label; e.points = points;
    e.legal = e.species.every((n) => legal.has(n));
    if (!e.mega) e.abilities = [...new Set(e.species.flatMap((n) => legalAbilities(ix.byId.get(toID(n)), f)))];
    entries.push(e);
    if (!e.legal) illegal.push(e);
  }
  return { entries, unmatched, illegal };
}

function resolveOne(ix, label, megaIndex) {
  const alias = LEAGUE_ALIASES[label.toLowerCase().replace(/\s+/g, '-')];
  const mm = !alias && label.match(MEGA_RX);
  if (mm) {
    const base = mm[1].trim(), letter = mm[2] ? mm[2].toUpperCase() : '';
    const exact = megaIndex.get(toID(`${base}-Mega${letter ? `-${letter}` : ''}`));
    if (exact) return megaEntry([exact]);
    if (letter) return null;
    // Per-forme Megas (Tatsugirinite, Meowsticite): "Mega Tatsugiri" = the Mega of any of its formes.
    const fam = [...megaIndex.values()].filter(({ s, m }) => (s.base || s.name) === ix.byId.get(toID(base))?.name && /-Mega$/.test(m.name));
    if (fam.length > 1) {
      const e = megaEntry(fam);
      e.note = `Any forme: ${fam.map((x) => x.m.name).join(', ')}`;
      return e;
    }
    return null;
  }
  const s = ix.byId.get(toID(alias || label));
  if (!s) return null;
  return {
    mega: false, species: [s.name], megaNames: [], stone: '', group: s.base || s.name,
    types: s.types, bs: s.bs, keys: [s.name],
    forbidStones: (s.megas || []).map((m) => m.item), note: alias ? `Read as ${alias}` : '',
  };
}

function megaEntry(list) {
  const { s, m } = list[0];
  return {
    mega: true, species: list.map((x) => x.s.name), megaNames: list.map((x) => x.m.name), stone: m.item,
    group: s.base || s.name, types: m.types, bs: m.bs, abilities: [...new Set(list.map((x) => x.m.ability))],
    keys: list.map((x) => x.m.name), forbidStones: [], note: '',
  };
}

// ---------- board ----------
// board = { players: [{id, name}], me: id, picks: [{e: entryId, p: playerId, t}], roster, budget }
export const ownerOf = (board, entryId) => board.picks.find((x) => x.e === entryId)?.p ?? null;
export const picksOf = (board, pid, byId) => board.picks.filter((x) => x.p === pid).map((x) => byId.get(x.e)).filter(Boolean);

const sortedCache = new WeakMap(); // byId -> entries cheapest first
/**
 * Cheapest way to fill `n` more slots with entries still open to `pid` (not taken, legal, one per species, not a
 * species the player already has), leaving out `skip` and its species. Infinity when not enough are left.
 */
export function fillCost(board, pid, byId, n, skip = null) {
  if (n <= 0) return 0;
  let sorted = sortedCache.get(byId);
  if (!sorted) { sorted = [...byId.values()].sort((a, b) => a.points - b.points); sortedCache.set(byId, sorted); }
  const taken = new Set(board.picks.map((x) => x.e));
  const groups = new Set(picksOf(board, pid, byId).map((e) => e.group));
  if (skip) groups.add(skip.group);
  let sum = 0, k = 0;
  for (const e of sorted) {
    if (k === n) break;
    if (e === skip || taken.has(e.id) || !e.legal || groups.has(e.group)) continue;
    groups.add(e.group);
    sum += e.points;
    k++;
  }
  return k < n ? Infinity : sum;
}

export function budgetOf(board, pid, byId) {
  const mine = picksOf(board, pid, byId);
  const spent = mine.reduce((a, e) => a + e.points, 0);
  const left = board.budget - spent;
  const slotsLeft = Math.max(0, board.roster - mine.length);
  // Most for the next pick: what is left after keeping 1 point for each other slot (nothing costs less than 1).
  // This is the only hard limit. The cheapest entries still open (1-pointers run out late in a big league) are a
  // forecast, not a rule: other players haven't picked yet and the league allows the pick, so `safeNext` (what is left
  // after filling the other slots with the cheapest entries open to this player right now) only feeds a warning.
  const maxNext = slotsLeft ? left - (slotsLeft - 1) : 0;
  const rest = slotsLeft ? fillCost(board, pid, byId, slotsLeft - 1) : 0;
  const safeNext = slotsLeft ? left - (Number.isFinite(rest) ? rest : slotsLeft - 1) : 0;
  // over = picks past the roster size (the size can drop from 10 to 9 mid-draft)
  return { spent, left, count: mine.length, slotsLeft, avg: slotsLeft ? left / slotsLeft : 0, maxNext, safeNext, over: Math.max(0, mine.length - board.roster) };
}

/** Why a player can't add an entry (league rules), or null. Used for picks, plans and best available. */
export function blockReason(owned, entry) {
  const same = owned.find((o) => o.group === entry.group && o.id !== entry.id);
  return same ? `You have ${same.label}: one variant of ${entry.group} per player` : null;
}

/**
 * Why `pid` can't add `entry` to `board` right now, in a few words, or null when the pick is allowed. Same rules as a
 * single Pick: legal in the regulation, one variant per species, room on the roster and within what the player can
 * spend. Used by Pick, by the pasted list and by moving a pick to another player, so none of them can go past a rule.
 */
export function pickProblem(board, entry, pid, byId) {
  if (!entry.legal) return 'not legal in Reg M-D';
  const why = blockReason(picksOf(board, pid, byId), entry);
  if (why) return `has ${why.match(/^You have (.+?):/)?.[1] || 'a form of it'}`;
  if (statusOf(board, entry, pid, byId).state === 'over') {
    const b = budgetOf(board, pid, byId);
    return b.slotsLeft ? `can spend up to ${Math.max(0, b.maxNext)}` : 'roster is full';
  }
  return null;
}

/**
 * Status of an entry for a player: mine | taken | blocked | over | illegal | open, with by / reason. An open entry
 * that would leave too few points to fill the other slots from what is still open right now carries `warn` (the pick
 * is allowed; the league only needs 1 point kept for each other slot).
 */
export function statusOf(board, entry, pid, byId) {
  const owner = ownerOf(board, entry.id);
  if (owner != null) return owner === pid ? { state: 'mine' } : { state: 'taken', by: owner };
  if (!entry.legal) return { state: 'illegal', reason: 'Not legal in Reg M-D' };
  const owned = picksOf(board, pid, byId);
  const why = blockReason(owned, entry);
  if (why) return { state: 'blocked', reason: why };
  const b = budgetOf(board, pid, byId);
  if (!b.slotsLeft) return { state: 'over', reason: 'Roster is full' };
  if (entry.points > b.maxNext) {
    const others = b.slotsLeft - 1;
    return { state: 'over', reason: `Costs ${entry.points}; you have ${b.left} ${b.left === 1 ? 'point' : 'points'} left${others ? ` and must keep 1 for each of your other ${others} ${others === 1 ? 'slot' : 'slots'}, so you can spend up to ${Math.max(0, b.maxNext)}` : ''}` };
  }
  const others = b.slotsLeft - 1;
  if (!others) return { state: 'open' };
  const rest = fillCost(board, pid, byId, others, entry);
  if (!Number.isFinite(rest)) return { state: 'open', warn: `Not enough Pok\u00e9mon are still open to you to fill your other ${others} ${others === 1 ? 'slot' : 'slots'}` };
  if (entry.points + rest > b.left) {
    return { state: 'open', warn: `The cheapest Pok\u00e9mon still open to you cost ${rest} for your other ${others} ${others === 1 ? 'slot' : 'slots'}, and this would leave ${b.left - entry.points}` };
  }
  return { state: 'open' };
}

// ---------- paste a list ----------
/** Match pasted names (one per line or comma separated) to entries, exactly (case and punctuation ignored). */
export function matchPasted(text, entries) {
  const index = new Map();
  for (const e of entries) {
    index.set(e.id, e);
    if (!e.mega && e.species.length === 1) index.set(toID(e.species[0]), index.get(toID(e.species[0])) || e);
    if (e.mega && e.megaNames.length === 1) index.set(toID(e.megaNames[0]), e);
  }
  const matched = [], unknown = [];
  for (const raw of String(text).split(/[\n,;]+/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\(\s*\d+\s*(?:pts?|points?)?\s*\)\s*$/i, '').replace(/\s+\d+\s*(?:pts?|points?)?\s*$/i, '').trim();
    if (!line) continue;
    const e = index.get(toID(line));
    if (e) { if (!matched.includes(e)) matched.push(e); } else unknown.push(line);
  }
  return { matched, unknown };
}

// ---------- share link ----------
const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function encodeBoard(board) {
  const players = board.players.map((p) => p.name);
  const idx = new Map(board.players.map((p, i) => [p.id, i]));
  return b64e(JSON.stringify({ v: 1, n: players, r: board.roster, b: board.budget, p: board.picks.map((x) => [x.e, idx.get(x.p)]) }));
}

/** Decode a shared board; anything malformed returns null. Unknown entry ids are dropped (and counted). */
export function decodeBoard(str, byId) {
  try {
    if (!str || str.length > 20000) return null;
    const d = JSON.parse(b64d(str));
    if (d?.v !== 1 || !Array.isArray(d.n) || !Array.isArray(d.p)) return null;
    const players = d.n.slice(0, 24).map((n, i) => ({ id: `s${i}`, name: String(n).slice(0, 40) || `Player ${i + 1}` }));
    let dropped = 0;
    const picks = [];
    for (const x of d.p) {
      // x[1] must be a player's index: a string such as 'length' would find an array property, not a player.
      if (!Array.isArray(x) || !byId.has(x[0]) || !Number.isInteger(x[1]) || !players[x[1]] || picks.some((y) => y.e === x[0])) { dropped++; continue; }
      picks.push({ e: x[0], p: players[x[1]].id, t: 0 });
    }
    const num = (v, lo, hi, dflt) => (Number.isInteger(v) && v >= lo && v <= hi ? v : dflt);
    return { players, picks, roster: num(d.r, 1, 20, 10), budget: num(d.b, 1, 1000, 95), dropped };
  } catch { return null; }
}

// ---------- analysis ----------
const ABILITY_IMMUNE = {
  Levitate: 'Ground', 'Earth Eater': 'Ground', 'Flash Fire': 'Fire', 'Well-Baked Body': 'Fire', 'Water Absorb': 'Water',
  'Storm Drain': 'Water', 'Dry Skin': 'Water', 'Volt Absorb': 'Electric', 'Lightning Rod': 'Electric', 'Motor Drive': 'Electric',
  'Sap Sipper': 'Grass',
};

/** Per attacking type: multiplier for each entry. An immunity ability counts only when it is the entry's only ability. */
export function typeChart(entries) {
  return TYPES.map((t) => {
    const cells = entries.map((e) => {
      const only = e.abilities?.length === 1 ? e.abilities[0] : null;
      if (only && ABILITY_IMMUNE[only] === t) return { x: 0, ability: only };
      return { x: effectiveness(t, e.types) };
    });
    return { type: t, cells, weak: cells.filter((c) => c.x > 1).length, resist: cells.filter((c) => c.x < 1).length };
  });
}

const GAP_IDS = ['fakeout', 'tailwind', 'trickroom', 'speeddrop', 'redirect', 'intimidate', 'wideguard', 'helpinghand', 'spread', 'priority'];

/** Which picks bring each VGC staple (learnset / ability from the data). */
export function gapCheck(ix, entries, f) {
  return GAP_IDS.map((id) => STAPLES.find((s) => s.id === id)).filter(Boolean).map((st) => ({
    id: st.id, label: st.label,
    by: entries.filter((e) => entryHas(ix, e, st, f)).map((e) => e.label),
  }));
}

const moveCache = new WeakMap(); // entry -> {f, set}: the pool, synergy and coverage ask for the same sets every render
export function movesOfEntry(ix, e, f) {
  const hit = moveCache.get(e);
  if (hit && hit.f === f && hit.ix === ix) return hit.set;
  const out = new Set();
  for (const n of e.species) for (const m of ix.movesOf.get(n) || []) out.add(m);
  for (const b of f.bans.moves) out.delete(toID(b));
  moveCache.set(e, { f, ix, set: out });
  return out;
}
export function entryHas(ix, e, st, f) {
  if (st.ability) return (e.abilities || []).includes(st.ability);
  const mv = movesOfEntry(ix, e, f);
  if (st.moves) return st.moves.some((m) => mv.has(m));
  for (const m of mv) { const md = ix.moveById.get(m); if (md && st.test(md)) return true; }
  return false;
}

/** Lv50 Speed: neutral with 0 SP, and the fastest (32 SP, +Spe nature). */
export function speedOf(e) {
  return { base: e.bs[5], neutral: calcStat(e.bs[5], 0, 5, 'Hardy'), max: calcStat(e.bs[5], 32, 5, 'Jolly') };
}

/** Teams that use an entry: any mon whose usage key is one of the entry's keys. */
const teamHas = (t, keys) => t.mons.some((m) => keys.includes(m.k));

/** Share of teams using each entry. Map entryId -> {n, pct}. */
export function entryUsage(teams, entries) {
  const out = new Map();
  if (!teams?.length) return out;
  // One pass over the teams (not one per entry: 365 of them cost a phone a quarter of a second).
  const byKey = new Map();
  for (const e of entries) for (const k of new Set(e.keys)) { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(e.id); }
  const counts = new Map();
  for (const t of teams) {
    const ids = new Set(); // an entry counts once a team, whichever of its keys is on it
    for (const m of t.mons) for (const id of byKey.get(m.k) || []) ids.add(id);
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
  }
  for (const e of entries) { const n = counts.get(e.id) || 0; out.set(e.id, { n, pct: (n / teams.length) * 100 }); }
  return out;
}

/** Real co-usage: entries most often on the same team as `e`. [{entry, n, pct}] (pct of e's teams). */
export function partnersOf(teams, e, entries, limit = 8) {
  const withE = teams.filter((t) => teamHas(t, e.keys));
  if (!withE.length) return { n: 0, rows: [] };
  const byKey = new Map();
  for (const x of entries) for (const k of x.keys) byKey.set(k, x);
  const counts = new Map();
  for (const t of withE) {
    const seen = new Set();
    for (const m of t.mons) {
      const x = byKey.get(m.k);
      if (!x || x.id === e.id || seen.has(x.id)) continue;
      seen.add(x.id);
      counts.set(x.id, (counts.get(x.id) || 0) + 1);
    }
  }
  const rows = [...counts].map(([id, n]) => ({ entry: entries.find((x) => x.id === id), n, pct: (n / withE.length) * 100 }))
    .sort((a, b) => b.n - a.n).slice(0, limit);
  return { n: withE.length, rows };
}

// ---------- synergy ----------
// Each rule: setters (what a pick brings) and abusers (what benefits). A side matches by ability or learnable move;
// `test` sides match on base stats. Weather and terrain setters count by ability only (almost everything learns
// Sunny Day or Rain Dance). The reason line quotes the ability / move text from the data.
export const SYNERGY_RULES = [
  { id: 'sun', label: 'Sun', setters: { abilities: ['Drought', 'Orichalcum Pulse'] },
    abusers: { abilities: ['Chlorophyll', 'Solar Power', 'Protosynthesis', 'Flower Gift', 'Harvest'] } },
  { id: 'rain', label: 'Rain', setters: { abilities: ['Drizzle'] },
    abusers: { abilities: ['Swift Swim', 'Dry Skin'], moves: ['electroshot'] } },
  { id: 'sand', label: 'Sand', setters: { abilities: ['Sand Stream', 'Sand Spit'] },
    abusers: { abilities: ['Sand Rush', 'Sand Force'] } },
  { id: 'snow', label: 'Snow', setters: { abilities: ['Snow Warning'] },
    abusers: { abilities: ['Slush Rush'], moves: ['auroraveil'] } },
  { id: 'grassy', label: 'Grassy Terrain', setters: { abilities: ['Grassy Surge'] },
    abusers: { moves: ['grassyglide'] } },
  { id: 'electric', label: 'Electric Terrain', setters: { abilities: ['Electric Surge', 'Hadron Engine'] },
    abusers: { abilities: ['Surge Surfer', 'Quark Drive'], moves: ['risingvoltage'] } },
  { id: 'psychic', label: 'Psychic Terrain', setters: { abilities: ['Psychic Surge'] },
    abusers: { moves: ['expandingforce'] } },
  { id: 'misty', label: 'Misty Terrain', setters: { abilities: ['Misty Surge'] },
    abusers: { moves: ['mistyexplosion'] } },
  { id: 'trickroom', label: 'Trick Room', setters: { moves: ['trickroom'] },
    abusers: { test: (e) => e.bs[5] <= 60 && Math.max(e.bs[1], e.bs[3]) >= 100, testText: 'base Speed 60 or less with base Attack or Sp. Atk 100+' } },
  { id: 'tailwind', label: 'Tailwind', setters: { moves: ['tailwind'] },
    abusers: { test: (e) => e.bs[5] >= 70 && e.bs[5] < 110 && Math.max(e.bs[1], e.bs[3]) >= 100, testText: 'base Speed 70 to 109 with base Attack or Sp. Atk 100+, so Tailwind lets it outspeed more' } },
  { id: 'support', label: 'Setup support', setters: { abilities: ['Intimidate'], moves: ['followme', 'ragepowder', 'fakeout'] },
    abusers: { minAtk: 100, moves: ['swordsdance', 'nastyplot', 'dragondance', 'calmmind', 'bulkup', 'quiverdance', 'shellsmash', 'bellydrum', 'coil', 'tidyup', 'victorydance'] } },
];

function sideMatch(ix, e, side, f) {
  if (side.test) return side.test(e) ? { kind: 'stats', text: side.testText } : null;
  if (side.minAtk && Math.max(e.bs[1], e.bs[3]) < side.minAtk) return null;
  const ab = (side.abilities || []).find((a) => (e.abilities || []).includes(a));
  if (ab) return { kind: 'ability', name: ab, text: ix.tb.abilities[ab] || '' };
  const mv = movesOfEntry(ix, e, f);
  const m = (side.moves || []).find((id) => mv.has(id));
  if (m) { const md = ix.moveById.get(m); return { kind: 'move', name: md?.name || m, text: md?.desc || '' }; }
  return null;
}

/**
 * Synergy picks for `mine` among `candidates`. A candidate fits a rule when it abuses what one of your picks sets,
 * or sets what one of your picks abuses. [{entry, fit, reasons: [{rule, with, role, match}]}], fit = rules matched.
 */
export function synergy(ix, mine, candidates, f) {
  const out = [];
  const myRoles = mine.map((p) => ({ p, roles: SYNERGY_RULES.map((r) => ({ r, set: sideMatch(ix, p, r.setters, f), use: sideMatch(ix, p, r.abusers, f) })) }));
  for (const c of candidates) {
    const reasons = [];
    for (const r of SYNERGY_RULES) {
      const cSet = sideMatch(ix, c, r.setters, f), cUse = sideMatch(ix, c, r.abusers, f);
      if (!cSet && !cUse) continue;
      for (const { p, roles } of myRoles) {
        const mr = roles.find((x) => x.r === r);
        if (cUse && mr.set && !(r.id === 'support' && cSet)) { reasons.push({ rule: r, with: p, role: 'abuser', match: cUse, partner: mr.set }); break; }
        if (cSet && mr.use) { reasons.push({ rule: r, with: p, role: 'setter', match: cSet, partner: mr.use }); break; }
      }
    }
    if (reasons.length) out.push({ entry: c, fit: reasons.length, reasons });
  }
  return out;
}

// ---------- sets for drafted entries (v1.16.0) ----------
/**
 * What real sheets give one entry: share of sheets with each item / ability / move, counted only on mons whose usage
 * key is one of the entry's keys (so Mega Charizard Y counts Charizard-Mega-Y sheets, plain Charizard the rest).
 */
export function entrySetUsage(teams, e) {
  const items = new Map(), abilities = new Map(), moves = new Map();
  let n = 0;
  for (const t of teams || []) {
    for (const m of t.mons) {
      if (!e.keys.includes(m.k)) continue;
      n++;
      if (m.item) items.set(m.item, (items.get(m.item) || 0) + 1);
      if (m.ability) abilities.set(m.ability, (abilities.get(m.ability) || 0) + 1);
      for (const mv of new Set(m.moves || [])) moves.set(mv, (moves.get(mv) || 0) + 1);
    }
  }
  const share = (map) => new Map([...map].sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, c / n]));
  return { n, items: share(items), abilities: share(abilities), moves: share(moves) };
}

/**
 * A Teambuilder set for a drafted entry, with the league's item rules: a Mega holds (and locks) its stone, a base
 * entry may not hold its own stones. With sheets (`teams`), fills the most common legal ability, moves and (base
 * entries only) item. Stat Points and nature stay blank: sheets have none. `filled` says whether sheets were used.
 */
export function draftSet(ix, e, f, teams) {
  const s = ix.byId.get(toID(e.species[0]));
  const set = blankSet(s, f, ix);
  if (e.mega) { set.item = e.stone; set.lock = e.stone; } else if (e.forbidStones.length) set.ban = [...e.forbidStones];
  set.draft = e.label;
  let filled = false;
  const pop = s && teams?.length ? popularSet(ix, entrySetUsage(teams, e), s, f) : null;
  if (pop) {
    if (pop.ability) set.ability = pop.ability;
    if (pop.moves.length) set.moves = pop.moves.slice(0, 4);
    if (!e.mega && pop.item && !(set.ban || []).includes(pop.item)) {
      // the most common item that isn't a stone the league bans for this entry
      set.item = pop.item;
    }
    filled = pop.moves.length > 0;
  }
  return { set, filled };
}

/** Showdown text for a list of entries (draftSet per entry). */
export function showdownText(ix, list, f, teams) {
  return exportTeam(list.map((e) => draftSet(ix, e, f, teams).set), f);
}

/** Plain roster text for chat: one line per pick with points, then the total. */
export function rosterText(name, list, budget) {
  const spent = list.reduce((a, e) => a + e.points, 0);
  const lines = list.map((e) => `${e.label} (${e.points})`);
  return `${name}: ${plural(list.length, 'pick')}, ${spent}${budget ? ` of ${budget}` : ''} points\n${lines.join('\n')}\n`;
}

/** Entries a player can still take right now and still fill the roster, most used first (Best available). */
export function bestAvailable(entries, board, pid, byId, usage, limit = 8) {
  return entries
    .filter((e) => { const s = statusOf(board, e, pid, byId); return s.state === 'open' && !s.warn; })
    .sort((a, b) => (usage.get(b.id)?.pct || 0) - (usage.get(a.id)?.pct || 0) || b.points - a.points)
    .slice(0, limit);
}

// ---- v1.17.0: wishlist, notes / tags, compare, draft order ----------------------------------------------------

/** First wishlist entry still open to `pid` (not taken, not blocked, legal, fits the budget with room to fill the roster). */
export function wishNext(wishlist, board, pid, byId) {
  for (const id of wishlist || []) {
    const e = byId.get(id);
    const s = e && statusOf(board, e, pid, byId);
    if (s && s.state === 'open' && !s.warn) return e;
  }
  return null;
}

/** Copy of `list` with item `i` moved by `dir` (-1 up, +1 down); unchanged at the ends. */
export function moveItem(list, i, dir) {
  const out = [...list];
  const j = i + dir;
  if (i < 0 || i >= out.length || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** "Fast, Bulky, trick room" -> ['fast', 'bulky', 'trick room']: lowercased, trimmed, unique, at most 8 of 20 chars. */
export function parseTags(str) {
  const out = [];
  for (const raw of String(str || '').split(',')) {
    const t = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 20);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}

/** Every tag used in a notes map ({entryId: {text, tags}}), A to Z. */
export function allTags(notes) {
  const s = new Set();
  for (const n of Object.values(notes || {})) for (const t of n?.tags || []) s.add(t);
  return [...s].sort();
}

/** Does a note match a search id (toID'd query)? Text and tags both count. */
export function noteMatches(note, qid, toIDfn) {
  if (!note || !qid) return false;
  return toIDfn(note.text || '').includes(qid) || (note.tags || []).some((t) => toIDfn(t).includes(qid));
}

const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
/** Side-by-side rows for 2-4 entries: [{label, cells: [string], best?: index of the highest number}]. */
export function compareRows(list, usage) {
  const rows = [];
  const num = (label, vals) => {
    const max = Math.max(...vals);
    rows.push({ label, cells: vals.map(String), best: vals.filter((v) => v === max).length === 1 ? vals.indexOf(max) : null });
  };
  rows.push({ label: 'Points', cells: list.map((e) => String(e.points)) });
  rows.push({ label: 'Types', cells: list.map((e) => e.types.join(' / ')) });
  rows.push({ label: 'Abilities', cells: list.map((e) => (e.abilities || []).join(', ') || '—') });
  STAT_NAMES.forEach((s, i) => num(s, list.map((e) => e.bs[i])));
  num('Base total', list.map((e) => e.bs.reduce((a, b) => a + b, 0)));
  rows.push({ label: 'Lv50 Speed (neutral 0 / max)', cells: list.map((e) => { const s = speedOf(e); return `${s.neutral} / ${s.max}`; }) });
  const u = list.map((e) => usage?.get(e.id)?.pct);
  if (u.some((x) => x != null)) {
    const vals = u.map((x) => x ?? 0);
    const max = Math.max(...vals);
    rows.push({ label: 'Reg M-D teams', cells: u.map((x) => (x == null ? '—' : x > 0 && x < 0.1 ? '<0.1%' : `${x.toFixed(1)}%`)), best: max > 0 && vals.filter((v) => v === max).length === 1 ? vals.indexOf(max) : null });
  }
  const weak = typeChart(list);
  rows.push({ label: 'Weak to', cells: list.map((_, i) => weak.filter((r) => r.cells[i].x > 1).map((r) => `${r.type}${r.cells[i].x >= 4 ? ' ×4' : ''}`).join(', ') || 'nothing') });
  return rows;
}

/** Pick order for `players` (ids in draft order) over `rounds`: [{n, round, pickInRound, pid}], snake or straight. */
export function draftOrder(players, rounds, snake = true) {
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const ids = snake && r % 2 ? [...players].reverse() : players;
    ids.forEach((pid, i) => out.push({ n: out.length + 1, round: r + 1, pickInRound: i + 1, pid }));
  }
  return out;
}

// ---- v1.18.0: usage keys, backup / restore, coverage, team card ------------------------------------------------

/**
 * Sheets that name a species the format doesn't allow, holding a Mega stone that only one forme of that species can
 * use, count as that Mega. Data-confirmed case: "Floette" + Floettite. Floettite's only user is Floette-Eternal
 * (teambuilder.json item data) and plain Floette isn't legal in Reg M-D, so those sheets are Mega Floette.
 * Returns the same array when nothing changes; changed teams are shallow copies (decoded teams are shared).
 */
export function fixUsageKeys(ix, f, teams) {
  if (!teams?.length) return teams || [];
  const legal = new Set(legalPool(ix, f.id).map((s) => s.name));
  const map = new Map(); // `${base}|${stone}` -> Mega key
  for (const it of ix.tb.items) {
    const users = it.mega ? Object.keys(it.mega) : [];
    if (users.length !== 1) continue;
    const s = ix.byId.get(toID(users[0]));
    if (!s?.base || s.base === s.name || legal.has(s.base)) continue;
    map.set(`${s.base}|${it.name}`, it.mega[users[0]]);
  }
  if (!map.size) return teams;
  let changed = false;
  const out = teams.map((t) => {
    if (!t.mons.some((m) => map.has(`${m.k}|${m.item}`))) return t;
    changed = true;
    return { ...t, mons: t.mons.map((m) => (map.has(`${m.k}|${m.item}`) ? { ...m, k: map.get(`${m.k}|${m.item}`) } : m)) };
  });
  return changed ? out : teams;
}

// Backup file: the whole board (players, picks, roster, budget), plans, wishlist, notes and draft order.
export const BACKUP_KIND = 'metalens-draft-backup';
export function backupOf(st, now = new Date()) {
  return {
    kind: BACKUP_KIND, v: 1, saved: now.toISOString(),
    board: st.board, plans: st.plans, activePlan: st.activePlan, wishlist: st.wishlist, notes: st.notes, order: st.order,
  };
}

/**
 * A copy of the parts of a draft state, besides the board, that restoring a backup replaces (plans, wishlist,
 * notes, draft order), so undoing the restore can put them back. Kept in the board's undo history entry.
 */
export function extrasOf(st) {
  return JSON.parse(JSON.stringify({
    plans: st.plans, activePlan: st.activePlan ?? null, wishlist: st.wishlist, notes: st.notes, order: st.order,
  }));
}
/** Put back what extrasOf copied. Fields that are missing or the wrong shape are left as they are. */
export function putExtras(st, x) {
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x.plans) && x.plans.length) st.plans = x.plans;
  if (Array.isArray(x.wishlist)) st.wishlist = x.wishlist;
  if (x.notes && typeof x.notes === 'object' && !Array.isArray(x.notes)) st.notes = x.notes;
  if (x.order && typeof x.order === 'object') st.order = { snake: x.order.snake !== false, offset: Number(x.order.offset) || 0 };
  st.activePlan = st.plans.some((p) => p.id === x.activePlan) ? x.activePlan : st.plans[0]?.id ?? null;
  return true;
}

/**
 * Read a backup file's text. Returns null when it isn't a MetaLens draft backup; otherwise the state pieces, with
 * every unknown entry, unknown player or duplicate dropped and counted (like decodeBoard). History starts empty.
 */
export function readBackup(text, byId) {
  let d;
  try { if (typeof text !== 'string' || text.length > 2_000_000) return null; d = JSON.parse(text); } catch { return null; }
  if (d?.kind !== BACKUP_KIND || d.v !== 1 || !Array.isArray(d.board?.players)) return null;
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const int = (v, lo, hi, dflt) => (Number.isInteger(v) && v >= lo && v <= hi ? v : dflt);
  let dropped = 0;
  const players = [];
  for (const p of d.board.players.slice(0, 24)) {
    const id = str(p?.id, 24);
    if (!/^[\w-]+$/.test(id) || players.some((x) => x.id === id)) { dropped++; continue; }
    players.push({ id, name: str(p.name, 40).trim() || `Player ${players.length + 1}` });
  }
  if (!players.length) return null;
  const ids = new Set(players.map((p) => p.id));
  const picks = [];
  for (const x of Array.isArray(d.board.picks) ? d.board.picks : []) {
    if (!byId.has(x?.e) || !ids.has(x.p) || picks.some((y) => y.e === x.e)) { dropped++; continue; }
    picks.push({ e: x.e, p: x.p, t: Number.isFinite(x.t) ? x.t : 0 });
  }
  const known = (list) => {
    const out = [];
    for (const id of Array.isArray(list) ? list : []) {
      if (byId.has(id) && !out.includes(id)) out.push(id); else dropped++;
    }
    return out;
  };
  const plans = (Array.isArray(d.plans) ? d.plans : []).slice(0, 20).filter((p) => p && typeof p === 'object')
    .map((p, i) => ({ id: str(p.id, 24) || `r${i}`, name: str(p.name, 40).trim() || `Plan ${String.fromCharCode(65 + (i % 26))}`, ids: known(p.ids) }));
  const notes = {};
  if (d.notes && typeof d.notes === 'object') {
    for (const [id, n] of Object.entries(d.notes)) {
      if (!byId.has(id)) { dropped++; continue; }
      const text = str(n?.text, 1000);
      const tags = parseTags(Array.isArray(n?.tags) ? n.tags.map((t) => str(t, 40)).join(',') : '');
      if (text || tags.length) notes[id] = { text, tags };
    }
  }
  const board = {
    players, me: ids.has(d.board.me) ? d.board.me : players[0].id, picks,
    roster: int(d.board.roster, 1, 20, 10), budget: int(d.board.budget, 1, 1000, 95),
  };
  const order = { snake: d.order?.snake !== false, offset: int(d.order?.offset, -999, 999, 0) };
  const activePlan = plans.some((p) => p.id === d.activePlan) ? d.activePlan : plans[0]?.id ?? null;
  return { board, plans, activePlan, wishlist: known(d.wishlist), notes, order, saved: str(d.saved, 40), dropped };
}

const XTXT = new Map([[0, 'no damage'], [0.25, '¼×'], [0.5, '½×'], [1, '1×'], [2, '2×'], [4, '4×']]);
const xTxt = (x) => XTXT.get(x) || `${x}×`;
const onlyAbility = (e) => (e.abilities?.length === 1 ? e.abilities[0] : null);

// Moves that charge, recharge, faint the user or need a set-up turn: still counted, but named last in a reason.
const SITUATIONAL = new Set(['focuspunch', 'blastburn', 'hydrocannon', 'frenzyplant', 'gigaimpact', 'hyperbeam', 'rockwrecker',
  'prismaticlaser', 'eternabeam', 'solarbeam', 'solarblade', 'skyattack', 'meteorbeam', 'electroshot', 'lastresort', 'belch',
  'futuresight', 'explosion', 'selfdestruct', 'mistyexplosion', 'steelbeam', 'mindblown', 'finalgambit', 'shelltrap', 'dreameater']);

/**
 * Damaging moves an entry can learn (legal in the format) that are super effective against `defTypes`, best first:
 * multiplier, then moves real sheets use (`used`, a Set of move names), then not situational, then base power.
 * Judged by the move's type; an immunity counts only as the defender's only ability. [{move, type, x, bp}]
 */
export function superEffective(ix, e, f, defTypes, defAbility = null, used = null) {
  const out = [];
  for (const id of movesOfEntry(ix, e, f)) {
    const md = ix.moveById.get(id);
    if (!md || md.cat === 'Status' || !(md.bp > 0)) continue;
    if (defAbility && ABILITY_IMMUNE[defAbility] === md.type) continue;
    const x = effectiveness(md.type, defTypes);
    if (x > 1) out.push({ move: md.name, type: md.type, x, bp: md.bp, rank: (used?.has(md.name) ? 0 : 1) + (SITUATIONAL.has(id) ? 2 : 0) });
  }
  return out.sort((a, b) => b.x - a.x || a.rank - b.rank || b.bp - a.bp || a.move.localeCompare(b.move))
    .map(({ rank, ...m }) => m);
}

/** Coverage filter "hits type X super effectively": null, or {moves, reason} naming the best move. */
export function hitsType(ix, e, f, type, used = null) {
  const se = superEffective(ix, e, f, [type], null, used);
  if (!se.length) return null;
  const types = [...new Set(se.map((m) => m.type))];
  return { moves: se, reason: `${types.join(', ')} moves hit ${type} 2×, e.g. ${se[0].move}` };
}

/**
 * "Answers this Pokémon": the entry resists (or is immune to) every STAB type of `target`, or has a damaging move
 * that hits `target` super effectively. null, or {resists, hit, reason} with the reason in plain words.
 */
export function answers(ix, e, target, f, used = null) {
  if (!target || e.id === target.id) return null;
  const mine = onlyAbility(e);
  const stabs = target.types.map((t) => ({ t, x: mine && ABILITY_IMMUNE[mine] === t ? 0 : effectiveness(t, e.types) }));
  const resists = stabs.every((s) => s.x < 1);
  const hit = superEffective(ix, e, f, target.types, onlyAbility(target), used)[0] || null;
  if (!resists && !hit) return null;
  const parts = [];
  if (resists) parts.push(`Takes ${stabs.map((s) => `${xTxt(s.x)} from ${s.t}`).join(', ')}`);
  if (hit) parts.push(`${hit.move} hits it ${xTxt(hit.x)}`);
  return { resists, hit, reason: parts.join(' · ') };
}

/** What the team card image shows: picks most expensive first, with types, points and the total. */
export function teamCardData(name, list, budget) {
  const rows = [...list].sort((a, b) => b.points - a.points || a.label.localeCompare(b.label))
    .map((e) => ({ label: e.label, types: [...e.types], points: e.points, stone: e.mega ? e.stone : null }));
  return { name: String(name || 'My team').slice(0, 40), rows, spent: rows.reduce((a, r) => a + r.points, 0), budget, count: rows.length };
}

// ---------- league codes and saved state (v1.19.0; codes hashed since v1.22.0) ----------
// The site's files never hold a league code, only a slow salted hash of it (PBKDF2-SHA-256), so reading the files
// does not reveal the code. A short code can still be guessed by trying many: the slow hash only makes that slower.
export const LEAGUE_CODE_KDF = Object.freeze({ salt: 'metalens-vgc/league-code/v1', iterations: 300000 });

/** A typed code the way it is compared: spaces dropped, capitals. */
export const normCode = (code) => String(code ?? '').replace(/\s+/g, '').toUpperCase();

/** The hash a template stores for a code (hex), or null for an empty code or no Web Crypto. */
export async function leagueCodeHash(code, kdf = LEAGUE_CODE_KDF, subtle = globalThis.crypto?.subtle) {
  const c = normCode(code);
  if (!c || !subtle) return null;
  const enc = new TextEncoder();
  const key = await subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: kdf.iterations, salt: enc.encode(kdf.salt) }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const templateList = (file) => (Array.isArray(file?.templates) ? file.templates : []);

/** The league template a typed code unlocks (case and spaces ignored), or null. Async: the code is hashed first. */
export async function findTemplate(file, code) {
  const list = templateList(file);
  if (!list.length) return null;
  const h = await leagueCodeHash(code);
  return h ? list.find((t) => t.hash === h) || null : null;
}

/** A league template by its id (what a saved board keeps), or null. */
export const templateById = (file, id) => (id ? templateList(file).find((t) => t.id === id) || null : null);

/** A fresh board from a template: every player, no picks; `me` stays empty until the user says who they are. */
export function boardFromTemplate(tpl, makeId) {
  const players = tpl.players.slice(0, 24).map((name, i) => ({ id: makeId(i), name: String(name).slice(0, 40) }));
  return { players, me: '', picks: [], roster: tpl.roster, budget: tpl.budget };
}

/** Remove a player: their picks go back to the pool. Returns the new board and how many picks were released. */
export function removePlayer(board, pid) {
  const released = board.picks.filter((x) => x.p === pid).length;
  const players = board.players.filter((p) => p.id !== pid);
  return {
    board: { ...board, players, picks: board.picks.filter((x) => x.p !== pid), me: board.me === pid ? '' : board.me },
    released,
  };
}

export const HISTORY_MAX = 200;
export const draftDefaults = (preset, makeId) => ({
  v: 1,
  enabled: false,
  league: null, // {id, name} of the template the board came from (never the code; saves before v1.22.0 had {code, name})
  board: { players: [{ id: 'p1', name: 'Me' }], me: 'p1', picks: [], roster: preset.roster, budget: preset.budget },
  history: [], plans: [{ id: makeId(), name: 'Plan A', ids: [] }], activePlan: null,
  howto: true, wishlist: [], notes: {}, order: { snake: true, offset: 0 },
  ui: { tab: 'picks', sort: 'pts', dir: 1, q: '', chips: [], show: 'all' },
});

/** True when migrateDraft can use a saved value; anything else would be replaced by defaults. */
export const draftReadable = (raw) => Boolean(raw && raw.v === 1 && Array.isArray(raw.board?.players)
  && raw.board.players.some((p) => p && typeof p === 'object'));

/** An undo step whose undoing gives a usable board. */
const soundStep = (h) => {
  if (!h || typeof h !== 'object') return false;
  if (h.op === 'board') return typeof h.label === 'string' && Array.isArray(h.prev?.picks) && h.prev.picks.every((x) => x && typeof x.e === 'string') && draftReadable({ v: 1, board: h.prev });
  if (h.op === 'bulk') return Array.isArray(h.list);
  return h.op === 'take' || (['release', 'move'].includes(h.op) && typeof h.e === 'string');
};

/**
 * A saved draft state (any earlier v1 save) brought up to date: missing fields get defaults, unknown entries are
 * dropped, and a board saved before draft mode existed (v1.18) opens with draft mode on when it has picks or players.
 */
export function migrateDraft(raw, preset, byId, makeId) {
  const d = draftDefaults(preset, makeId);
  if (!draftReadable(raw)) return d;
  const st = { ...d, ...raw };
  st.board = { ...d.board, ...raw.board };
  st.board.players = st.board.players.filter((p) => p && typeof p === 'object') // a null entry carries nothing
    .map((p, i) => (typeof p.name === 'string' ? p : { ...p, name: `Player ${i + 1}` }));
  for (const [k, max] of [['roster', 100], ['budget', 1e6]]) if (!(Number.isInteger(st.board[k]) && st.board[k] > 0 && st.board[k] <= max)) st.board[k] = d.board[k];
  // Nothing a user saved is thrown away when the league list changes: picks, plan entries, wishes and notes for
  // entries this version doesn't know are parked in the save and come back if the entry returns.
  const pk = raw.parked && typeof raw.parked === 'object' && !Array.isArray(raw.parked) ? raw.parked : {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const parked = { picks: [], plans: {}, wishlist: [], notes: {} };
  const picks = [], taken = new Set();
  for (const p of [...arr(st.board.picks), ...arr(pk.picks)]) {
    if (!p || typeof p.e !== 'string' || taken.has(p.e)) continue;
    taken.add(p.e);
    (byId.has(p.e) ? picks : parked.picks).push(p);
  }
  st.board.picks = picks;
  if (st.board.me && !st.board.players.some((p) => p.id === st.board.me)) st.board.me = '';
  if (typeof raw.enabled !== 'boolean') st.enabled = st.board.picks.length > 0 || st.board.players.length > 1;
  const pkPlans = pk.plans && typeof pk.plans === 'object' ? pk.plans : {};
  st.plans = arr(st.plans).filter((p) => p && typeof p === 'object').map((p) => {
    const all = [...new Set([...arr(p.ids), ...arr(pkPlans[p.id])])];
    const gone = all.filter((id) => !byId.has(id));
    if (gone.length) parked.plans[p.id] = gone;
    return { ...p, name: typeof p.name === 'string' ? p.name : 'Plan', ids: all.filter((id) => byId.has(id)) };
  });
  if (!st.plans.length) st.plans = d.plans;
  if (!st.plans.some((p) => p.id === st.activePlan)) st.activePlan = st.plans[0].id;
  const wishes = [...new Set([...arr(st.wishlist), ...arr(pk.wishlist)])];
  st.wishlist = wishes.filter((id) => byId.has(id));
  parked.wishlist = wishes.filter((id) => !byId.has(id));
  const notes = { ...(pk.notes && typeof pk.notes === 'object' ? pk.notes : {}),
    ...(st.notes && typeof st.notes === 'object' && !Array.isArray(st.notes) ? st.notes : {}) };
  st.notes = {};
  for (const [id, n] of Object.entries(notes)) (byId.has(id) ? st.notes : parked.notes)[id] = n;
  if (parked.picks.length || Object.keys(parked.plans).length || parked.wishlist.length || Object.keys(parked.notes).length) st.parked = parked;
  else delete st.parked;
  st.order = { snake: st.order?.snake !== false, offset: Number(st.order?.offset) || 0 };
  // A damaged step would put a broken board over the good one when it is undone, so only whole steps stay.
  st.history = arr(st.history).filter(soundStep).slice(-HISTORY_MAX);
  const ui = raw.ui && typeof raw.ui === 'object' ? raw.ui : {};
  st.ui = { ...d.ui, ...ui, chips: Array.isArray(ui.chips) ? ui.chips.filter((c) => c && typeof c.kind === 'string') : [] };
  if (!raw.ui) { // v1.18 fields
    if (raw.hideTaken) st.ui.show = 'avail';
    if (raw.sort === 'usage') st.ui.sort = 'use'; else if (raw.sort === 'az') st.ui.sort = 'name';
  }
  delete st.hideTaken; delete st.sort;
  return st;
}
