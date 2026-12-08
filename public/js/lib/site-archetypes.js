// Website-only archetypes (owner's call, 2026-12-08): shown on the dashboard for the regulations they list, never in
// the research data. The rule set the paper cites is ARCHETYPE_RULESET in archetypes.js (fingerprinted); these are not
// part of it, so `decode()` (used by research-export.js and release.js) never applies them. Only the browser does,
// through applySiteArchetypes() after decoding a regulation.
import { ARCHETYPES, classify } from './archetypes.js';

const isForm = (base) => (k) => k === base || k.startsWith(`${base}-`);
const hasDondozo = isForm('Dondozo');
const hasTatsugiri = isForm('Tatsugiri');

export const SITE_ARCHETYPES = [
  {
    id: 'commander',
    regs: ['M-D'],
    label: 'Dondozo + Tatsugiri',
    desc: 'Dondozo and any Tatsugiri forme on the same team (Commander). Regulation M-D only; a website label, ' +
      'not part of the research rule set. Listed first, so it is the primary archetype of every team it matches.',
    test: (team) => team.keys.some(hasDondozo) && team.keys.some(hasTatsugiri),
  },
];

/** Every archetype a label can refer to on the site (site-only ones first, as they are matched first). */
export const ALL_ARCHETYPES = [...SITE_ARCHETYPES, ...ARCHETYPES];

export function archetypeLabelOf(id) {
  if (id === 'other') return 'Other';
  return ALL_ARCHETYPES.find((a) => a.id === id)?.label || id;
}

/** Site archetypes that apply to `reg` (empty for most regulations). */
export const siteArchetypesFor = (reg) => SITE_ARCHETYPES.filter((a) => a.regs.includes(reg));

/** classify() plus the site archetypes of `reg`, which come first. */
export function siteClassify(team, dex, reg, base = classify(team, dex)) {
  const extra = siteArchetypesFor(reg).filter((a) => a.test(team, dex)).map((a) => a.id);
  if (!extra.length) return base;
  return [...extra, ...base.filter((id) => id !== 'other')];
}

/** Adds the site archetypes of `reg` to decoded teams in place (browser only). */
export function applySiteArchetypes(teams, reg, dex) {
  if (!siteArchetypesFor(reg).length) return teams;
  for (const t of teams) t.arch = siteClassify(t, dex, reg, t.arch);
  return teams;
}
