// What a regulation made legal (`additions` in scripts/lib/regs.js, copied into manifest.regs[]) and how it is doing.
// Pure: shared by the pipeline (scripts/sources/limitless.js tells new-rules events by it) and the "New this
// regulation" section. Every number comes from rows the caller computed from real data.
import { toID } from './names.js';

/**
 * True when `name` (a display key, e.g. "Tatsugiri-Curly-Mega", or a sheet species) is one of the added species or a
 * forme / Mega form of one. Prefix match on ids: the additions are base names ("Tatsugiri", "Greninja-Bond"), as in
 * Showdown's banlists, where a base name covers every forme.
 */
export function makeAdditionTest(additions) {
  const ids = (additions?.species || []).map(toID).filter(Boolean);
  return (name) => {
    const id = toID(name);
    return !!id && ids.some((s) => id.startsWith(s));
  };
}

export function makeItemTest(additions) {
  const ids = new Set((additions?.items || []).map(toID));
  return (item) => !!item && ids.has(toID(item));
}

/**
 * usageRows: aggregate.usage() (or any rows with `key`). Returns the rows of added Pokémon (forms and Megas count
 * separately, as everywhere: usage is per display key) and the added species no row matches (`unused`, base names).
 */
export function newcomerRows(usageRows, additions) {
  const isNew = makeAdditionTest(additions);
  const rows = (usageRows || []).filter((r) => isNew(r.key));
  const unused = (additions?.species || []).filter((s) => !rows.some((r) => makeAdditionTest({ species: [s] })(r.key)));
  return { rows, unused };
}

/** itemRows: aggregate.itemUsage() rows ({name, ...}). Returns the added items' rows and the added items no row has. */
export function newItemRows(itemRows, additions) {
  const isNew = makeItemTest(additions);
  const rows = (itemRows || []).filter((r) => isNew(r.name));
  const seen = new Set(rows.map((r) => toID(r.name)));
  return { rows, unused: (additions?.items || []).filter((i) => !seen.has(toID(i))) };
}
