// Pure, browser-safe species/name normalization. No DOM, no fetch, no Node-only imports.
// Used by the data pipeline (Node) and the browser shell.

/** Showdown-style id: lowercase, strip everything but a-z0-9. */
// Search-box matcher: null for an empty box, else key => does the key contain the query (punctuation-insensitive).
// A query with characters but no letters/digits ("-", "é") matches nothing, never everything.
export function nameMatcher(raw) {
  if (raw == null || !String(raw).trim()) return null;
  const q = toID(raw);
  return (key) => !!q && toID(key).includes(q);
}

export function toID(s) {
  if (s == null) return '';
  return String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Small dictionary for names whose canonical display form needs punctuation
// that hyphen/space title-casing can't reconstruct (apostrophes, periods, colon).
const PUNCTUATION_EXCEPTIONS = {
  mrmime: 'Mr. Mime',
  mrrime: 'Mr. Rime',
  mimejr: 'Mime Jr.',
  farfetchd: "Farfetch'd",
  sirfetchd: "Sirfetch'd",
  typenull: 'Type: Null',
  jangmoo: 'Jangmo-o',
  hakamoo: 'Hakamo-o',
  kommoo: 'Kommo-o',
  hooh: 'Ho-Oh',
  porygonz: 'Porygon-Z',
  nidoranm: 'Nidoran-M',
  nidoranf: 'Nidoran-F',
};

const REGIONAL_SUFFIX = {
  alolan: 'Alola',
  galarian: 'Galar',
  hisuian: 'Hisui',
  paldean: 'Paldea',
};

const ROTOM_APPLIANCES = new Set(['heat', 'wash', 'frost', 'fan', 'mow']);

// Rewrites English "prefix-style" display names into Showdown's suffix-hyphen form,
// e.g. "Alolan Raichu" -> "Raichu-Alola", "Wash Rotom" -> "Rotom-Wash".
function toCanonicalHyphenForm(raw) {
  let s = raw.trim();

  const regional = /^(Alolan|Galarian|Hisuian|Paldean)\s+(.+)$/i.exec(s);
  if (regional) {
    const suffix = REGIONAL_SUFFIX[regional[1].toLowerCase()];
    return `${regional[2]}-${suffix}`;
  }

  const rotom = /^(Heat|Wash|Frost|Fan|Mow)\s+Rotom$/i.exec(s);
  if (rotom && ROTOM_APPLIANCES.has(rotom[1].toLowerCase())) {
    return `Rotom-${rotom[1]}`;
  }

  if (/^Eternal\s+Flower\s+Floette$/i.test(s)) return 'Floette-Eternal';

  // "-female"/"-male" (Limitless decklist ids use "basculegion-female") -> "-F"/"-M"
  s = s.replace(/-female$/i, '-F').replace(/-male$/i, '-M');

  return s;
}

// Title-cases each hyphen/space-separated token; single-letter tokens (F, M, X, Y, Z)
// are kept uppercase. Idempotent on already-correct Showdown names.
function properCase(s) {
  return s.replace(/[^-\s]+/g, (word) => {
    if (word.length === 1) return word.toUpperCase();
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}

const idIndexCache = new WeakMap();
function speciesIdIndex(dex) {
  const table = dex && dex.species;
  if (!table) return null;
  let idx = idIndexCache.get(table);
  if (!idx) {
    idx = new Map();
    for (const name in table) {
      const entry = table[name];
      idx.set((entry && entry.id) || toID(name), name);
    }
    idIndexCache.set(table, idx);
  }
  return idx;
}

/**
 * Normalize any raw species string (Limitless hyphen-id, English prefix-style display
 * name, or Smogon name) to the Showdown display name. When `dex` (an object with a
 * `species` map keyed by display name, each entry carrying its own `id`) is given,
 * resolution goes through it so the result matches exactly what's in the dex.
 */
export function normalizeSpecies(raw, dex) {
  if (raw == null) return '';
  const canonical = toCanonicalHyphenForm(String(raw));
  const id = toID(canonical);

  const idx = speciesIdIndex(dex);
  if (idx && idx.has(id)) return idx.get(id);

  if (Object.hasOwn(PUNCTUATION_EXCEPTIONS, id)) return PUNCTUATION_EXCEPTIONS[id];

  return properCase(canonical);
}

/**
 * Returns the Mega form name if `item` is that species' own Mega Stone, else null.
 * `dex.items[item]` is expected to carry `{ mega, megaOf }` (single-species stones)
 * and/or `{ megaMap }` (stones shared by multiple forms, e.g. Meowsticite).
 */
/**
 * The forme a Mega form evolves from (the inverse of megaKey), or null for a non-Mega key. Per-forme stones
 * (`megaMap`) name it exactly: Tatsugiri-Droopy-Mega -> Tatsugiri-Droopy, Meowstic-F-Mega -> Meowstic-F; `megaOf` alone
 * would say Tatsugiri / Meowstic for both. Single-species stones fall back to `megaOf` (Charizard-Mega-Y -> Charizard).
 */
export function megaBase(key, dex) {
  const sp = dex?.species?.[key];
  if (!sp?.megaOf) return null;
  const map = sp.stone && dex.items?.[sp.stone]?.megaMap;
  if (map) for (const [from, to] of Object.entries(map)) if (to === key) return from;
  return sp.megaOf;
}

/**
 * Female forme implied by the listed ability: a sheet that writes plain "Meowstic" with Competitive (or "Indeedee" with
 * Own Tempo) lists an ability only the -F forme can have. Returns the -F name, else `species` unchanged.
 */
export function formeByAbility(species, ability, dex) {
  const f = ability && dex?.species?.[`${species}-F`];
  const m = f && dex.species[species];
  return m && f.abilities?.includes(ability) && !m.abilities?.includes(ability) ? `${species}-F` : species;
}

export function megaKey(species, item, dex) {
  if (!dex || !dex.items || !item) return null;
  const entry = dex.items[item];
  if (!entry) return null;
  if (entry.megaMap) return Object.hasOwn(entry.megaMap, species) ? entry.megaMap[species] : null;
  if (entry.megaOf && entry.megaOf === species) return entry.mega || null;
  return null;
}

const displayIndexCache = new WeakMap();
const DISPLAY_SPECIAL = { nothing: 'No item', noability: 'No ability' };
/**
 * Display name for a Showdown id (items, moves, abilities), e.g. "lifeorb" -> "Life Orb".
 * Smogon ladder stats key their item/ability/move tables by id; this resolves them
 * through the names already in `dex` (items, moves, every species' abilities).
 * Unknown ids come back unchanged; already-display names pass through.
 */
export function displayName(id, dex) {
  if (id == null || id === '') return id;
  if (Object.hasOwn(DISPLAY_SPECIAL, id)) return DISPLAY_SPECIAL[id];
  if (!dex) return id;
  let idx = displayIndexCache.get(dex);
  if (!idx) {
    idx = new Map();
    for (const name in dex.items || {}) idx.set(toID(name), name);
    for (const name in dex.moves || {}) idx.set(toID(name), name);
    for (const sp of Object.values(dex.species || {})) for (const a of sp.abilities || []) idx.set(toID(a), a);
    displayIndexCache.set(dex, idx);
  }
  return idx.get(toID(id)) || id;
}

// Placeholder "items" some team sheets carry instead of leaving the slot empty.
const NO_ITEM_IDS = new Set(['', 'none', 'noitem', 'nothing', 'helditem', 'item']);
/**
 * Canonical display name for a held item, move or ability from a hand-typed team
 * sheet: fixes case/punctuation ("focus sash", "U-Turn", "King’s Shield") through
 * `dex`, maps placeholders ("None", "No Item", "Held Item:", "-") to null, and
 * leaves unknown spellings as typed (trimmed).
 */
export function normalizeTerm(raw, dex, kind = 'item') {
  if (raw == null) return null;
  const s = String(raw).trim();
  const id = toID(s);
  if (id === '' || (kind === 'item' && NO_ITEM_IDS.has(id)) || (kind === 'ability' && NO_ABILITY_IDS.has(id))) return null;
  const name = displayName(s, dex);
  if (!dex || knownTerm(name, dex, kind)) return name;
  return correctTypo(id, dex, kind) || name;
}

// --- typo correction (only for terms the dex does not know) --------------------------------------------------
// Hand-typed sheets misspell ("Last Respect", "Lighting Rod"), truncate ("King" for King's Rock / King's Shield) and
// name Mega Stones after the species ("Staraptorite" for Staraptite). A term the dex knows is never touched. An
// unknown one becomes, in order: the stone of the species it names (species id + "ite"/"nite", same X/Y/Z), the one
// name of its kind it is a prefix of (4+ letters), or the single closest name within 1 edit (ids up to 7 letters) or
// 2 edits (longer). Ties and anything further stay as typed (counted as unknown in quality-<REG>.json).
const NO_ABILITY_IDS = new Set(['none', 'noability', 'ability']);
// Placeholders and ambiguous stubs that must stay as typed ("mega" is a prefix of only Meganiumite; "As One" names two
// abilities, of which the dex lists one).
const TYPO_STOP = new Set(['mega', 'megastone', 'stone', 'berry', 'nature', 'move', 'moves', 'item', 'asone']);
const termIndexCache = new WeakMap();
function termIndex(dex) {
  let idx = termIndexCache.get(dex);
  if (!idx) {
    const abilities = new Set();
    for (const sp of Object.values(dex.species || {})) for (const a of sp.abilities || []) abilities.add(a);
    const ids = (names) => new Map([...names].map((n) => [toID(n), n]));
    const stones = new Map();
    const stonesOf = new Map(); // species id -> its stone names
    for (const [name, it] of Object.entries(dex.items || {})) {
      const suffix = (name.match(/ ([XYZ])$/)?.[1] || '').toLowerCase();
      for (const sp of it.megaOf ? [it.megaOf] : Object.keys(it.megaMap || {})) {
        for (const end of ['ite', 'nite']) stones.set(toID(sp) + end + suffix, name);
        stonesOf.set(toID(sp), [...(stonesOf.get(toID(sp)) || []), name]);
      }
    }
    // the species' name typed in the item slot ("Dragonite") = its stone, when it has exactly one
    for (const [sp, list] of stonesOf) if (list.length === 1 && !stones.has(sp)) stones.set(sp, list[0]);
    const species = new Set(Object.keys(dex.species || {}).map(toID));
    idx = { item: ids(Object.keys(dex.items || {})), move: ids(Object.keys(dex.moves || {})), ability: ids(abilities), stones,
      species, memo: new Map() };
    termIndexCache.set(dex, idx);
  }
  return idx;
}
const knownTerm = (name, dex, kind) => termIndex(dex)[kind]?.has(toID(name)) ?? true;

/** Damerau (optimal string alignment) distance, stopping early past `max`. */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function correctTypo(id, dex, kind) {
  const idx = termIndex(dex);
  const names = idx[kind];
  if (!names || id.length < 4) return null;
  const key = `${kind}:${id}`;
  if (idx.memo.has(key)) return idx.memo.get(key);
  let out = kind === 'item' ? idx.stones.get(id) || null : null;
  // A Pokémon's name in a move/ability slot ("Raging Bolt") or a bare placeholder is not a typo of a nearby name.
  if (!out && (idx.species.has(id) || TYPO_STOP.has(id))) { idx.memo.set(key, null); return null; }
  if (!out) {
    const pre = [...names.keys()].filter((n) => n.startsWith(id));
    if (pre.length === 1) out = names.get(pre[0]);
  }
  if (!out) {
    const max = id.length <= 7 ? 1 : 2;
    let best = max + 1;
    let hits = [];
    for (const [n, name] of names) {
      const d = editDistance(id, n, Math.min(max, best));
      if (d < best) { best = d; hits = [name]; } else if (d === best && d <= max) hits.push(name);
    }
    if (best <= max && hits.length === 1) out = hits[0];
  }
  idx.memo.set(key, out);
  return out;
}
