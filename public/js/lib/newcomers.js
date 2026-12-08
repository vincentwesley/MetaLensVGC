// What a regulation made legal (`additions` in scripts/lib/regs.js, copied into manifest.regs[]) and how it is doing.
// Pure: shared by the pipeline (scripts/sources/limitless.js tells new-rules events by `rulesEvidence`) and the
// "New this regulation" section. Every number comes from rows the caller computed from real data.
import { toID } from './names.js';

const lower = (s) => String(s ?? '').trim().toLowerCase();

/**
 * The addition `name` (a display key such as "Tatsugiri-Curly-Mega", or a sheet species) belongs to, or null. An
 * addition is a base name ("Tatsugiri", "Greninja-Bond"), as in Showdown's banlists, and covers its formes and Megas:
 * the name itself or the name followed by "-" (so Porygon-Z never matches Porygon2, nor Mew Mewtwo). Memoized per name.
 */
export function makeAdditionOf(additions) {
  const bases = (additions?.species || []).map((s) => [lower(s), s]);
  const memo = new Map();
  return (name) => {
    const n = lower(name);
    if (!memo.has(n)) memo.set(n, n ? bases.find(([b]) => n === b || n.startsWith(`${b}-`))?.[1] ?? null : null);
    return memo.get(n);
  };
}

export const makeAdditionTest = (additions) => {
  const of = makeAdditionOf(additions);
  return (name) => of(name) != null;
};

export function makeItemTest(additions) {
  const ids = new Set((additions?.items || []).map(toID));
  return (item) => !!item && ids.has(toID(item));
}

/** (mons, speciesOf = (m) => m.species) -> true when any mon is an added Pokémon or holds an added item. */
export function makeListTest(additions) {
  const isMon = makeAdditionTest(additions);
  const isItem = makeItemTest(additions);
  return (mons, speciesOf = (m) => m.species) => mons.some((m) => isMon(speciesOf(m)) || isItem(m.item));
}

/** rows: [{mons: [{species, item}]}] -> {lists, withNew, share}: lists using anything the regulation added. */
export function rulesEvidence(rows, additions) {
  const uses = makeListTest(additions);
  const lists = rows.length;
  const withNew = rows.filter((r) => uses(r.mons)).length;
  return { lists, withNew, share: lists ? Math.round((withNew / lists) * 1000) / 1000 : 0 };
}

/**
 * usageRows: aggregate.usage() (or any rows with `key`). Returns the rows of added Pokémon (forms and Megas count
 * separately, as everywhere: usage is per display key) and the added species no row matches (`unused`, base names).
 */
export function newcomerRows(usageRows, additions) {
  const of = makeAdditionOf(additions);
  const seen = new Set();
  const rows = (usageRows || []).filter((r) => {
    const base = of(r.key);
    if (base) seen.add(base);
    return base != null;
  });
  return { rows, unused: (additions?.species || []).filter((s) => !seen.has(s)) };
}

/** itemRows: aggregate.itemUsage() rows ({name, ...}). Returns the added items' rows and the added items no row has. */
export function newItemRows(itemRows, additions) {
  const isNew = makeItemTest(additions);
  const rows = (itemRows || []).filter((r) => isNew(r.name));
  const seen = new Set(rows.map((r) => toID(r.name)));
  return { rows, unused: (additions?.items || []).filter((i) => !seen.has(toID(i))) };
}
