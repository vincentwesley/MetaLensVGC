// Draft board logic (pure: no DOM, no fetch). Used by js/tools/draft.js and the unit tests.
// A league list names draft entries ("Incineroar", "Mega Charizard Y", "Tauros-Aqua"); each entry is resolved
// to Pokémon Showdown data (teambuilder.json) by fixed rules, never by fuzzy matching: what does not resolve is
// reported as unmatched, never guessed.
import { toID, legalPool, legalAbilities, STAPLES, blankSet, popularSet, exportTeam } from './teambuilder.js';
import { TYPES, effectiveness } from './types.js';
import { calcStat } from './stats.js';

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

export function budgetOf(board, pid, byId) {
  const mine = picksOf(board, pid, byId);
  const spent = mine.reduce((a, e) => a + e.points, 0);
  const left = board.budget - spent;
  const slotsLeft = Math.max(0, board.roster - mine.length);
  const maxNext = slotsLeft ? left - (slotsLeft - 1) * 1 : 0;
  return { spent, left, count: mine.length, slotsLeft, avg: slotsLeft ? left / slotsLeft : 0, maxNext };
}

/** Why a player can't add an entry (league rules), or null. Used for picks, plans and best available. */
export function blockReason(owned, entry) {
  const same = owned.find((o) => o.group === entry.group && o.id !== entry.id);
  return same ? `You have ${same.label}: one variant of ${entry.group} per player` : null;
}

/** Status of an entry for a player: mine | taken | blocked | over | illegal | open, with by / reason. */
export function statusOf(board, entry, pid, byId) {
  const owner = ownerOf(board, entry.id);
  if (owner != null) return owner === pid ? { state: 'mine' } : { state: 'taken', by: owner };
  if (!entry.legal) return { state: 'illegal', reason: 'Not legal in Reg M-D' };
  const owned = picksOf(board, pid, byId);
  const why = blockReason(owned, entry);
  if (why) return { state: 'blocked', reason: why };
  const b = budgetOf(board, pid, byId);
  if (!b.slotsLeft) return { state: 'over', reason: 'Roster is full' };
  if (entry.points > b.maxNext) return { state: 'over', reason: `Costs ${entry.points}; you can spend ${Math.max(0, b.maxNext)} and still fill your roster` };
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
      if (!Array.isArray(x) || !byId.has(x[0]) || !players[x[1]] || picks.some((y) => y.e === x[0])) { dropped++; continue; }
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

function movesOfEntry(ix, e, f) {
  const out = new Set();
  for (const n of e.species) for (const m of ix.movesOf.get(n) || []) out.add(m);
  for (const b of f.bans.moves) out.delete(toID(b));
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
  for (const e of entries) {
    let n = 0;
    for (const t of teams) if (teamHas(t, e.keys)) n++;
    out.set(e.id, { n, pct: (n / teams.length) * 100 });
  }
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
  return `${name}: ${list.length} picks, ${spent}${budget ? ` of ${budget}` : ''} points\n${lines.join('\n')}\n`;
}

/** Entries a player can still take right now, most used first (Best available). */
export function bestAvailable(entries, board, pid, byId, usage, limit = 8) {
  return entries
    .filter((e) => statusOf(board, e, pid, byId).state === 'open')
    .sort((a, b) => (usage.get(b.id)?.pct || 0) - (usage.get(a.id)?.pct || 0) || b.points - a.points)
    .slice(0, limit);
}

// ---- v1.17.0: wishlist, notes / tags, compare, draft order ----------------------------------------------------

/** First wishlist entry still open to `pid` (not taken, not blocked, legal, fits the budget). */
export function wishNext(wishlist, board, pid, byId) {
  for (const id of wishlist || []) {
    const e = byId.get(id);
    if (e && statusOf(board, e, pid, byId).state === 'open') return e;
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
