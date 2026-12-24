// Showdown import/export text <-> decoded Mon.
import { RULES } from './stats.js';
import { megaKey } from './names.js';
// Mon = { s, k, item, ability, moves, nature, sp, mega } (see aggregate.js#decode).

const STAT_LABELS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const STAT_INDEX = { hp: 0, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 };

const keyOf = (species, item, dex) => megaKey(species, item, dex) || species;

export function toPaste(team, dex, rules = RULES.sp) {
  return team.mons.map((m) => monToPaste(m, rules)).join('\n\n');
}

function monToPaste(m, rules) {
  const lines = [m.item ? `${m.s} @ ${m.item}` : m.s];
  if (m.ability) lines.push(`Ability: ${m.ability}`);
  lines.push(`Level: ${rules.level}`);
  if (m.tera) lines.push(`Tera Type: ${m.tera}`);
  if (m.sp) {
    const parts = m.sp
      .map((v, i) => (v > 0 ? `${v} ${STAT_LABELS[i]}` : null))
      .filter(Boolean);
    if (parts.length) lines.push(`EVs: ${parts.join(' / ')}`);
  }
  if (m.nature) lines.push(`${m.nature} Nature`);
  // IVs (Showdown/EV formats only; Champions has none): only stats below 31, e.g. "IVs: 0 Atk".
  if (rules.mode === 'ev' && Array.isArray(m.ivs)) {
    const ivs = m.ivs.map((v, i) => (v !== 31 ? `${v} ${STAT_LABELS[i]}` : null)).filter(Boolean);
    if (ivs.length) lines.push(`IVs: ${ivs.join(' / ')}`);
  }
  for (const mv of m.moves) lines.push(`- ${mv}`);
  return lines.join('\n');
}

/** "Nickname (Species) (M) @ Item" -> { species, item|null }. The species is the LAST bracket: nicknames can hold brackets too. */
export function parseHeader(line) {
  const at = line.lastIndexOf(' @ ');
  const left = (at === -1 ? line : line.slice(0, at)).trim().replace(/\s*\((M|F)\)$/, '');
  const item = at === -1 ? null : line.slice(at + 3).trim();
  const nick = left.match(/^.*\(([^()]+)\)$/);
  return { species: (nick ? nick[1] : left).trim(), item };
}

const SET_LINE = /^(-|(Ability|Level|EVs|SPs|IVs|Tera Type|Shiny|Happiness|Pokeball|Gigantamax|Dynamax Level|Hidden Power):)|\sNature$/i;

/**
 * Showdown text -> one array of lines per Pokémon. Sets are separated by a blank line, but chats and some apps drop
 * those, so a line that starts another Pokémon ("X @ Item", or a name `known(species)` accepts) also starts a new set:
 * without that, everything after the first Pokémon was lost without a word. "=== [format] name ===" and "# note" lines are no Pokémon.
 */
export function splitSets(text, known = () => false) {
  const sets = [];
  for (const block of String(text ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let cur = null;
    for (const raw of block.split('\n')) {
      const line = raw.trim();
      if (!line || /^(===|#)/.test(line)) continue;
      if (!cur || (!SET_LINE.test(line) && (line.includes(' @ ') || known(parseHeader(line).species)))) sets.push((cur = []));
      cur.push(line);
    }
  }
  return sets;
}

function parseStatLine(rest, max) {
  const sp = [0, 0, 0, 0, 0, 0];
  let overflow = false;
  for (const chunk of rest.split('/')) {
    const m = chunk.trim().match(/^(\d+)\s+(\w+)$/);
    if (!m) continue;
    const val = Number(m[1]);
    const idx = STAT_INDEX[m[2].toLowerCase()];
    if (idx == null) continue;
    if (val > max) overflow = true;
    sp[idx] = val;
  }
  return overflow ? null : sp;
}

function parseMonBlock(lines, dex, rules) {
  const { species, item } = parseHeader(lines[0]);
  let ability = null;
  let nature = null;
  let sp = null;
  let tera = null;
  const moves = [];
  for (const line of lines.slice(1)) {
    if (/^Ability:/i.test(line)) ability = line.replace(/^Ability:/i, '').trim();
    else if (/^Tera Type:/i.test(line)) tera = line.replace(/^Tera Type:/i, '').trim();
    else if (/^(EVs|SPs):/i.test(line)) sp = parseStatLine(line.replace(/^(EVs|SPs):/i, ''), rules.max);
    else if (/^Level:/i.test(line) || /^IVs:/i.test(line) || /^Shiny:/i.test(line)) {
      // ignored
    } else if (/\sNature$/i.test(line)) nature = line.replace(/\s*Nature$/i, '').trim();
    else if (line.startsWith('-')) moves.push(line.replace(/^-\s*/, '').trim());
  }
  const k = keyOf(species, item, dex);
  return { s: species, k, item, ability, moves, nature, sp, mega: k !== species, ...(tera ? { tera } : {}) };
}

export function parsePaste(text, dex, rules = RULES.sp) {
  return splitSets(text, (s) => Boolean(dex?.species && Object.hasOwn(dex.species, s))).map((lines) => parseMonBlock(lines, dex, rules));
}

/** True when at least one parsed mon is a species the dex knows (gibberish parses to one unknown mon). */
export function anyKnownSpecies(mons, dex) {
  return mons.some((m) => !!(dex.species[m.k] || dex.species[m.s]));
}
