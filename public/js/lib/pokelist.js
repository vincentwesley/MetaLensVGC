// The Teambuilder's Pokémon list (Showdown teambuilder style): one row model for both modes, so the same chip
// filters, sortable columns and section headers work on legal species (teambuilding) and on league entries (draft
// mode). Pure: no DOM. Tested in test/pokelist.test.js.
import { toID, legalAbilities, STAPLES } from './teambuilder.js';
import { entryHas } from './draft.js';
import { effectiveness, TYPES } from './types.js';
import { usageTier } from './pokedex.js';

export const STAT_SORTS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const bst = (bs) => bs.reduce((a, b) => a + b, 0);

/** A species row (teambuilding): Megas stay on their base species' row (the stone picks the Mega in the set). */
export function speciesRows(ix, f, pool, usePct = () => null) {
  return pool.map((s) => {
    const legal = legalAbilities(s, f);
    const hidden = s.abilities.H && legal.includes(s.abilities.H) ? s.abilities.H : '';
    return {
      key: s.name, label: s.name, s, species: [s.name], types: s.types, bs: s.bs, bst: bst(s.bs),
      abilities: legal, shown: legal.filter((a) => a !== hidden), hidden,
      megas: (s.megas || []).map((m) => m.name), use: usePct(s.name), points: null, entry: null,
    };
  });
}

/** A league entry row (draft mode): Mega entries are their own rows with the Mega's types, stats and ability. */
export function entryRows(ix, entries, usePct = () => null) {
  return entries.map((e) => {
    const s = ix.byId.get(toID(e.species[0])) || null;
    const hidden = !e.mega && s?.abilities.H && (e.abilities || []).includes(s.abilities.H) ? s.abilities.H : '';
    return {
      key: e.id, label: e.label, s, species: e.species, types: e.types, bs: e.bs, bst: bst(e.bs),
      abilities: e.abilities || [], shown: (e.abilities || []).filter((a) => a !== hidden), hidden,
      megas: [], use: usePct(e), points: e.points, entry: e, mega: e.mega,
    };
  });
}

/**
 * Filter chips: {kind, value}. kinds: type, ability, move (move id), staple (STAPLES id), weak (type), resist (type),
 * and any kind in `extra` (a map kind -> test(row), for draft-only chips like coverage and tags).
 * q = free text, matched against the name (and the species names behind an entry).
 */
export function rowTest(ix, f, chips = [], q = '', extra = {}) {
  const qid = toID(q);
  const tests = chips.map((c) => {
    if (c.kind === 'type') return (r) => r.types.includes(c.value);
    if (c.kind === 'ability') return (r) => r.abilities.includes(c.value);
    if (c.kind === 'move') return (r) => r.species.some((n) => ix.movesOf.get(n)?.has(c.value)) && !f.bans.moves.includes(ix.moveById.get(c.value)?.name);
    if (c.kind === 'staple') { const st = STAPLES.find((x) => x.id === c.value); return st ? (r) => entryHas(ix, r, st, f) : () => true; }
    if (c.kind === 'weak') return (r) => effectiveness(c.value, r.types) > 1;
    if (c.kind === 'resist') return (r) => effectiveness(c.value, r.types) < 1;
    if (extra[c.kind]) return (r) => extra[c.kind](r, c);
    return () => true;
  });
  return (r) => (!qid || toID(r.label).includes(qid) || r.species.some((n) => toID(n).includes(qid))) && tests.every((t) => t(r));
}

/** Sort keys: name, type, ability, hp..spe, bst, use, pts. dir 1 = the natural direction (A-Z, high numbers first). */
export function sortRows(rows, sort = 'use', dir = 1) {
  const i = STAT_SORTS.indexOf(sort);
  const num = (r) => (i >= 0 ? r.bs[i] : sort === 'bst' ? r.bst : sort === 'use' ? (r.use ?? -1) : sort === 'pts' ? (r.points ?? -1) : null);
  const txt = (r) => (sort === 'type' ? r.types.join(' ') : sort === 'ability' ? (r.abilities[0] || '') : r.label);
  const byName = (a, b) => a.label.localeCompare(b.label);
  const cmp = num(rows[0] || { bs: [], types: [], abilities: [] }) == null
    ? (a, b) => dir * txt(a).localeCompare(txt(b)) || byName(a, b)
    : (a, b) => dir * (num(b) - num(a)) || (b.use ?? -1) - (a.use ?? -1) || byName(a, b);
  return [...rows].sort(cmp);
}

/**
 * Section header of each row for the current sort, or null: usage tiers when sorted by usage (as the VGC Pokédex),
 * point tiers when sorted by draft points. Rows must already be sorted. Returns [title|null] parallel to rows.
 */
export function sectionsOf(rows, sort, { hasUsage = true } = {}) {
  if (sort === 'pts') return rows.map((r) => (r.points == null ? null : `${r.points} point${r.points === 1 ? '' : 's'}`));
  if (sort === 'use' && hasUsage) {
    const ranked = [...rows].filter((r) => r.use > 0).sort((a, b) => b.use - a.use);
    const rank = new Map(ranked.map((r, i) => [r, i + 1]));
    return rows.map((r) => usageTier(rank.get(r) ?? null, r.use ?? 0));
  }
  return rows.map(() => null);
}

/** Suggestion groups for the search bar, from what the rows can actually match. */
export function chipGroups(ix, f, rows, { extra = [] } = {}) {
  const abilities = [...new Set(rows.flatMap((r) => r.abilities))].sort();
  const moveIds = new Set();
  for (const r of rows) for (const n of r.species) for (const m of ix.movesOf.get(n) || []) moveIds.add(m);
  const moves = [...moveIds].map((id) => ix.moveById.get(id)).filter((m) => m && !f.bans.moves.includes(m.name))
    .map((m) => ({ value: m.id, label: m.name })).sort((a, b) => a.label.localeCompare(b.label));
  return [
    { kind: 'pokemon', title: 'Pokémon', items: rows.map((r) => r.label), limit: 5 },
    { kind: 'type', title: 'Types', items: TYPES, limit: 3 },
    { kind: 'weak', title: 'Weak to', items: TYPES.map((t) => ({ value: t, label: `Weak to ${t}` })), limit: 2 },
    { kind: 'resist', title: 'Resists', items: TYPES.map((t) => ({ value: t, label: `Resists ${t}` })), limit: 2 },
    { kind: 'staple', title: 'Has', items: STAPLES.map((s) => ({ value: s.id, label: s.label })), limit: 3 },
    { kind: 'ability', title: 'Abilities', items: abilities, limit: 4 },
    { kind: 'move', title: 'Moves', items: moves, limit: 5 },
    ...extra,
  ];
}

export const CHIP_LABEL = { type: 'Type', ability: 'Ability', move: 'Move', staple: 'Has', weak: 'Weak to', resist: 'Resists', hits: 'Hits', answers: 'Answers', tag: 'Tag', show: 'Show' };
