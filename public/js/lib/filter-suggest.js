// Search-bar suggestions, Showdown style: type part of a name and the bar suggests Pokémon, types, abilities, moves
// and items that match. Used by the Teambuilder picker and the Draft pool (the Pokédex has its own, same ranking).
// Pure: no DOM. Tested in test/filter-suggest.test.js.
import { toID } from './names.js';

/** 0 = exact, 1 = starts with, 2 = a word starts with, 3 = anywhere, -1 = no match. */
export function matchScore(label, q) {
  const id = toID(q);
  if (!id) return -1;
  const l = toID(label);
  if (l === id) return 0;
  if (l.startsWith(id)) return 1;
  if (String(label).toLowerCase().split(/[^a-z0-9]+/).some((w) => w && w.startsWith(id))) return 2;
  return l.includes(id) ? 3 : -1;
}

/** Items matching q, best first, then A to Z. Items are strings or {value, label}. */
export function rankMatches(items, q, limit = 6) {
  const out = [];
  for (const it of items) {
    const label = typeof it === 'string' ? it : it.label;
    const s = matchScore(label, q);
    if (s >= 0) out.push({ it, label, s });
  }
  out.sort((a, b) => a.s - b.s || a.label.localeCompare(b.label));
  return out.slice(0, limit).map((x) => x.it);
}

/**
 * groups: [{kind, title, items, limit?}] in display order. Returns the groups that have matches, each item as
 * {kind, value, label}; a group whose best match is exact moves to the front ("fire" puts Type: Fire first).
 */
export function suggestFilters(q, groups, { limit = 6, exclude = [] } = {}) {
  if (!toID(q)) return [];
  const skip = new Set(exclude.map((c) => `${c.kind}:${c.value}`));
  const out = [];
  groups.forEach((g, order) => {
    const items = rankMatches(g.items, q, (g.limit ?? limit) + skip.size)
      .map((it) => (typeof it === 'string' ? { kind: g.kind, value: it, label: it } : { kind: g.kind, value: it.value, label: it.label }))
      .filter((x) => !skip.has(`${x.kind}:${x.value}`))
      .slice(0, g.limit ?? limit);
    if (!items.length) return;
    out.push({ kind: g.kind, title: g.title, items, best: matchScore(items[0].label, q), order });
  });
  out.sort((a, b) => (b.best === 0) - (a.best === 0) || a.order - b.order);
  return out.map(({ kind, title, items }) => ({ kind, title, items }));
}
