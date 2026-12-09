// Website-only archetypes (Dondozo + Tatsugiri in M-D): on the dashboard, never in the research data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../public/js/lib/aggregate.js';
import { ARCHETYPES } from '../public/js/lib/archetypes.js';
import { SITE_ARCHETYPES, applySiteArchetypes, siteClassify, archetypeLabelOf } from '../public/js/lib/site-archetypes.js';
import { teamArchetype } from '../public/js/lib/scan.js';
import { buildExport, codebook } from '../scripts/lib/research-export.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const dex = read('dex.json');
const mon = (k) => ({ s: k, k, moves: [], ability: '', mega: false });
const team = (...ks) => ({ mons: ks.map(mon), keys: ks, species: new Set(ks) });

test('commander: Dondozo + any Tatsugiri forme, M-D only, listed first', () => {
  for (const t of ['Tatsugiri', 'Tatsugiri-Droopy', 'Tatsugiri-Stretchy', 'Tatsugiri-Curly-Mega', 'Tatsugiri-Droopy-Mega']) {
    assert.deepEqual(siteClassify(team('Dondozo', t), dex, 'M-D'), ['commander'], t);
  }
  assert.deepEqual(siteClassify(team('Dondozo', 'Pelipper'), dex, 'M-D'), ['other']);
  assert.deepEqual(siteClassify(team('Dondozo', 'Tatsugiri'), dex, 'M-C'), ['other']);
  // other matches stay, after it ("Other" is dropped once something matches)
  const rain = { ...team('Dondozo', 'Tatsugiri', 'Pelipper'), mons: [mon('Dondozo'), mon('Tatsugiri'), { ...mon('Pelipper'), ability: 'Drizzle' }] };
  assert.deepEqual(siteClassify(rain, dex, 'M-D'), ['commander', 'rain']);
  assert.equal(archetypeLabelOf('commander'), 'Dondozo + Tatsugiri');
  assert.equal(teamArchetype(team('Dondozo', 'Tatsugiri').mons, dex, 'M-D').id, 'commander');
  assert.equal(teamArchetype(team('Dondozo', 'Tatsugiri').mons, dex).id, 'other');
});

test('site archetypes never share an id with the research rule set', () => {
  const ids = new Set(ARCHETYPES.map((a) => a.id));
  for (const a of SITE_ARCHETYPES) assert.ok(!ids.has(a.id), a.id);
});

test('decode() and the research export never carry a site archetype; the browser path does', () => {
  const file = read('teams-M-D.json');
  const site = new Set(SITE_ARCHETYPES.map((a) => a.id));
  const plain = decode(file, dex).teams;
  assert.ok(plain.every((t) => !t.arch.some((id) => site.has(id))));
  const browser = applySiteArchetypes(decode(file, dex).teams, 'M-D', dex);
  assert.ok(browser.some((t) => t.arch[0] === 'commander'), 'M-D has Dondozo + Tatsugiri teams');
  const out = buildExport([{ reg: 'M-D', teams: file }], dex, { country: 'drop' });
  assert.ok(!out['team_archetypes.csv'].includes('commander'));
  assert.ok(!codebook({}).includes('commander'));
});
