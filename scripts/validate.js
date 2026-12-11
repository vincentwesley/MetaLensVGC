// Hand-written schema validation for public/data/*.json (public/data/SCHEMA.md is the
// contract). Exits non-zero on any error when run standalone.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { seenInCurrentReg } from './build-pokedex.js';
import { REGULATIONS, REG_IDS as ALL_REG_IDS, VGC_IDS, SHOWDOWN_IDS, inWindow, listedRegs } from './lib/regs.js';
import { LADDER_VERSION } from './sources/ladder.js';

async function readJSON(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

function parseSP(sp) {
  if (typeof sp !== 'string') return null;
  return sp.split('/').map(Number);
}

function validateTeamsFile(file, data, errors) {
  if (data.reg == null || !ALL_REG_IDS.includes(data.reg)) errors.push(`${file}: bad reg "${data.reg}"`);
  if (!Array.isArray(data.strings)) errors.push(`${file}: strings must be an array`);
  if (!Array.isArray(data.events)) errors.push(`${file}: events must be an array`);
  if (!Array.isArray(data.teams)) errors.push(`${file}: teams must be an array`);
  if (!Array.isArray(data.matches)) errors.push(`${file}: matches must be an array`);
  if (errors.length) return;

  const nStrings = data.strings.length;
  const checkStr = (i, ctx) => {
    if (i === -1) return;
    if (!Number.isInteger(i) || i < 0 || i >= nStrings) errors.push(`${file}: ${ctx} string index out of bounds: ${i}`);
  };

  data.events.forEach((ev, i) => {
    const TIERS = ['worlds', 'international', 'regional', 'online'];
    if (!TIERS.includes(ev.tier)) errors.push(`${file}: events[${i}].tier invalid: ${ev.tier}`);
    if (!['limitless', 'limitlessvgc'].includes(ev.source)) errors.push(`${file}: events[${i}].source invalid: ${ev.source}`);
    if (ev.cut != null && (!Number.isInteger(ev.cut) || ev.cut < 1)) errors.push(`${file}: events[${i}].cut invalid: ${ev.cut}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.date || '')) errors.push(`${file}: events[${i}].date invalid: ${ev.date}`);
    // Official events name their regulation on the event page (official.js checks "Regulation Set <reg>"), and Play!
    // events may keep the previous rules for a while after the ranked switch (Las Vegas Regional, 2026-12-03, M-C): only
    // a date before the regulation started is wrong. Online events are placed by date, so they must be in the window.
    else if (ev.source === 'limitlessvgc' ? ev.date < REGULATIONS[data.reg].start : !inWindow(ev.date, data.reg)) errors.push(`${file}: events[${i}].date ${ev.date} outside ${data.reg} window`);
    if (!Number.isInteger(ev.players) || ev.players < 1) errors.push(`${file}: events[${i}].players invalid: ${ev.players}`);
    const cov = ev.coverage;
    if (cov != null && (!['complete', 'published-subset'].includes(cov.kind) || !Number.isInteger(cov.lists) || (cov.rate != null && (cov.rate < 0 || cov.rate > 1)))) {
      errors.push(`${file}: events[${i}].coverage invalid`);
    }
    if (ev.fetched != null && !/^\d{4}-\d{2}-\d{2}$/.test(ev.fetched)) errors.push(`${file}: events[${i}].fetched invalid: ${ev.fetched}`);
  });

  data.teams.forEach((row, i) => {
    const [eventIdx, player, country, placing, wins, losses, ties, mons, pid = null, ns = 0, dropRound = null] = row;
    if (dropRound != null && (!Number.isInteger(dropRound) || dropRound < 1)) errors.push(`${file}: teams[${i}] bad drop round ${dropRound}`);
    if (dropRound != null && !data.events[eventIdx]?.dropReported) errors.push(`${file}: teams[${i}] has a drop round but its event is not dropReported`);
    if (pid != null && !PID_RE.test(pid)) errors.push(`${file}: teams[${i}] bad pid ${pid}`);
    if (data.idVersion === 1 && pid == null) errors.push(`${file}: teams[${i}] has no pid but idVersion is 1`);
    if (![0, 1, 2, 3].includes(ns)) errors.push(`${file}: teams[${i}] bad id namespace ${ns}`);
    if (!Number.isInteger(eventIdx) || eventIdx < 0 || eventIdx >= data.events.length) {
      errors.push(`${file}: teams[${i}] bad eventIdx ${eventIdx}`);
    }
    if (typeof player !== 'string') errors.push(`${file}: teams[${i}] bad player`); // '' while names are not published
    if (typeof country !== 'string') errors.push(`${file}: teams[${i}] bad country`);
    if (placing != null && (!Number.isInteger(placing) || placing < 1)) errors.push(`${file}: teams[${i}] bad placing ${placing}`);
    for (const n of [wins, losses, ties]) if (!Number.isInteger(n) || n < 0) errors.push(`${file}: teams[${i}] bad w/l/t`);
    if (!Array.isArray(mons) || mons.length < 1 || mons.length > 6) errors.push(`${file}: teams[${i}] mons length ${mons?.length}`);
    (mons || []).forEach((mon, j) => {
      const [species, item, ability, moves, nature, sp] = mon;
      checkStr(species, `teams[${i}].mons[${j}].species`);
      checkStr(item, `teams[${i}].mons[${j}].item`);
      checkStr(ability, `teams[${i}].mons[${j}].ability`);
      if (!Array.isArray(moves) || moves.length > 4) errors.push(`${file}: teams[${i}].mons[${j}] too many moves`);
      (moves || []).forEach((m) => checkStr(m, `teams[${i}].mons[${j}].moves`));
      checkStr(nature, `teams[${i}].mons[${j}].nature`);
      if (sp !== 0) {
        const parts = parseSP(sp);
        if (!parts || parts.length !== 6 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 32)) {
          errors.push(`${file}: teams[${i}].mons[${j}] bad sp "${sp}"`);
        } else if (parts.reduce((a, b) => a + b, 0) > 66) {
          errors.push(`${file}: teams[${i}].mons[${j}] sp total > 66: "${sp}"`);
        }
      }
    });
  });

  data.matches.forEach((m, i) => {
    const [a, b] = m;
    if (!Number.isInteger(a) || a < 0 || a >= data.teams.length) errors.push(`${file}: matches[${i}] bad teamA ${a}`);
    if (!Number.isInteger(b) || b < 0 || b >= data.teams.length) errors.push(`${file}: matches[${i}] bad teamB ${b}`);
    else if (data.teams[a]?.[0] !== data.teams[b]?.[0]) errors.push(`${file}: matches[${i}] links teams from different events`);
    checkMatchContext(m, `${file}: matches[${i}]`, errors);
  });
}

const PID_RE = /^[0-9a-f]{16}$/;

/** [a, b, result, round?, phase?, bo?, games?]: result 0 tie / 1 / 2 / 3 no result; phase 0..2; bo 0, 1, 3. */
function checkMatchContext([, , result, round = 0, phase = 0, bo = 0, games = null], ctx, errors) {
  if (![0, 1, 2, 3].includes(result)) errors.push(`${ctx} bad result ${result}`);
  if (!Number.isInteger(round) || round < 0) errors.push(`${ctx} bad round ${round}`);
  if (![0, 1, 2].includes(phase)) errors.push(`${ctx} bad phase ${phase}`);
  if (![0, 1, 3].includes(bo)) errors.push(`${ctx} bad best-of ${bo}`);
  if (games != null && (!Array.isArray(games) || games.length !== 2 || games.some((g) => !Number.isInteger(g) || g < 0))) errors.push(`${ctx} bad games`);
}

function validateRostersFile(file, data, teams, errors) {
  if (data.reg !== teams?.reg) errors.push(`${file}: reg does not match its teams file`);
  if (!Array.isArray(data.strings) || !Array.isArray(data.events)) return errors.push(`${file}: strings/events must be arrays`);
  for (const ev of data.events) {
    const tev = teams?.events?.[ev.event];
    if (!tev || tev.id !== ev.id) errors.push(`${file}: event ${ev.id} does not match teams events[${ev.event}]`);
    if (tev && tev.source !== 'limitlessvgc') errors.push(`${file}: event ${ev.id} is not an official event`);
    ev.players.forEach(([pid, ns, , w, l, , topcut, day2, species, row], i) => {
      const ctx = `${file}: ${ev.id} players[${i}]`;
      if (pid != null && !PID_RE.test(pid)) errors.push(`${ctx} bad pid`);
      if (data.idVersion === 1 && pid == null) errors.push(`${ctx} has no pid but idVersion is 1`);
      if (![0, 1, 2, 3].includes(ns)) errors.push(`${ctx} bad id namespace`);
      if (!Number.isInteger(w) || !Number.isInteger(l)) errors.push(`${ctx} bad record`);
      if (![0, 1].includes(topcut) || ![0, 1].includes(day2)) errors.push(`${ctx} bad flags`);
      if (!Array.isArray(species) || species.length > 6 || species.some((s) => !Number.isInteger(s) || s < 0 || s >= data.strings.length)) errors.push(`${ctx} bad species`);
      if (row !== -1 && teams?.teams?.[row]?.[0] !== ev.event) errors.push(`${ctx} team row ${row} is not in this event`);
    });
    ev.matches.forEach((m, i) => {
      const [a, b] = m;
      if (!ev.players[a] || !ev.players[b]) errors.push(`${file}: ${ev.id} matches[${i}] bad player index`);
      checkMatchContext(m, `${file}: ${ev.id} matches[${i}]`, errors);
    });
  }
}

function validateQualityFile(file, data, teams, errors) {
  if (data.reg !== teams?.reg) errors.push(`${file}: reg does not match its teams file`);
  const ids = new Set((teams?.events || []).map((e) => e.id));
  const keys = Object.keys(data.events || {});
  if (keys.length !== ids.size || keys.some((k) => !ids.has(k))) errors.push(`${file}: events do not match the teams file`);
  const linked = keys.reduce((n, k) => n + (data.events[k].file?.linked ?? data.events[k].file?.matches?.linked ?? 0), 0);
  if (linked !== (teams?.matches || []).length) errors.push(`${file}: linked matches ${linked} != teams file ${(teams?.matches || []).length}`);
  const rows = keys.reduce((n, k) => n + (data.events[k].file?.teams ?? 0), 0);
  if (rows !== (teams?.teams || []).length) errors.push(`${file}: team rows ${rows} != teams file ${(teams?.teams || []).length}`);
  if (data.totals?.events !== keys.length) errors.push(`${file}: totals.events mismatch`);
}

function validateLadderFile(file, data, errors) {
  if (!ALL_REG_IDS.includes(data.reg)) errors.push(`${file}: bad reg "${data.reg}"`);
  if (data.source !== 'smogon') errors.push(`${file}: source must be "smogon"`);
  if (!Array.isArray(data.months)) errors.push(`${file}: months must be an array`);
  if (data.version !== LADDER_VERSION) errors.push(`${file}: version ${data.version} (want ${LADDER_VERSION}: moves / teammates as shares of the Pokémon's sets)`);
  for (const month of data.months || []) {
    // Version 2 guard: a set has 4 move slots, so a Pokémon's top-12 move shares sum to well over 1 (version 1 summed to <= 1).
    const moveSums = Object.values(month.mons || {}).map((m) => Object.values(m.moves || {}).reduce((a, b) => a + b, 0)).filter((x) => x > 0).sort((a, b) => a - b);
    if (moveSums.length && moveSums[moveSums.length >> 1] < 1.5) errors.push(`${file}: ${month.month} median move-share sum ${moveSums[moveSums.length >> 1].toFixed(2)} (< 1.5: shares of move slots, not of sets?)`);
    if (!/^\d{4}-\d{2}$/.test(month.month || '')) errors.push(`${file}: bad month "${month.month}"`);
    if (typeof month.mons !== 'object') errors.push(`${file}: ${month.month} mons must be an object`);
    for (const [name, mon] of Object.entries(month.mons || {})) {
      if (typeof mon.usage !== 'number') errors.push(`${file}: ${month.month} ${name}.usage must be a number`);
      for (const table of ['items', 'abilities', 'moves', 'spreads']) {
        const size = Object.keys(mon[table] || {}).length;
        if (size > 12) errors.push(`${file}: ${month.month} ${name}.${table} has ${size} entries (max 12)`);
      }
      const tera = Object.entries(mon.teraTypes || {});
      if (tera.length > 12) errors.push(`${file}: ${month.month} ${name}.teraTypes has ${tera.length} entries (max 12)`);
      for (const [k, v] of tera) if (typeof v !== 'number' || v < 0 || v > 1) errors.push(`${file}: ${month.month} ${name}.teraTypes["${k}"] not a 0-1 fraction: ${v}`);
      for (const table of ['moves', 'teammates']) {
        for (const [k, v] of Object.entries(mon[table] || {})) if (typeof v !== 'number' || v < 0 || v > 1.000001) errors.push(`${file}: ${month.month} ${name}.${table}["${k}"] not a 0-1 share: ${v}`);
      }
      const teammates = Object.keys(mon.teammates || {}).length;
      if (teammates > 20) errors.push(`${file}: ${month.month} ${name}.teammates has ${teammates} entries (max 20)`);
    }
  }
}

function validateRankedFile(file, data, errors) {
  if (!ALL_REG_IDS.includes(data.reg)) errors.push(`${file}: bad reg "${data.reg}"`);
  if (data.source !== 'championsbattledata') errors.push(`${file}: source must be "championsbattledata"`);
  if (data.format !== 'Doubles') errors.push(`${file}: format must be "Doubles"`);
  if (!Array.isArray(data.seasons)) {
    errors.push(`${file}: seasons must be an array`);
    return;
  }
  const pctFields = ['moves', 'items', 'abilities', 'natures', 'spreads'];
  for (const s of data.seasons) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.snapshot || '')) errors.push(`${file}: ${s.season} bad snapshot "${s.snapshot}"`);
    if (s.ranking != null && !Array.isArray(s.ranking)) errors.push(`${file}: ${s.season} ranking must be an array or null`);
    if (typeof s.mons !== 'object' || s.mons == null) {
      errors.push(`${file}: ${s.season} mons must be an object`);
      continue;
    }
    for (const [name, mon] of Object.entries(s.mons)) {
      if (mon.rank != null && (!Number.isInteger(mon.rank) || mon.rank < 1)) {
        errors.push(`${file}: ${s.season} ${name}.rank invalid: ${mon.rank}`);
      }
      for (const table of pctFields) {
        for (const [k, v] of Object.entries(mon[table] || {})) {
          if (typeof v !== 'number' || v < 0 || v > 1) errors.push(`${file}: ${s.season} ${name}.${table}["${k}"] not a 0-1 fraction: ${v}`);
        }
      }
      if (!Array.isArray(mon.teammates)) errors.push(`${file}: ${s.season} ${name}.teammates must be an array`);
    }
  }
}

function validateDexFile(data, errors, f = 'dex.json') {
  const CATS = ['Physical', 'Special', 'Status'];
  for (const [name, sp] of Object.entries(data.species || {})) {
    if (!Array.isArray(sp.bs) || sp.bs.length !== 6) errors.push(`${f}: species "${name}" bad bs`);
    if (!Array.isArray(sp.types) || !sp.types.length) errors.push(`${f}: species "${name}" bad types`);
  }
  for (const [name, mv] of Object.entries(data.moves || {})) {
    if (!CATS.includes(mv.cat)) errors.push(`${f}: move "${name}" bad cat "${mv.cat}"`);
  }
}

function validatePokedex(kind, dex, learn, errors) {
  const f = `pokedex-${kind}.json`;
  const sp = dex.species || {};
  const order = new Set(dex.tierOrder || []);
  const ids = new Set();
  for (const [name, s] of Object.entries(sp)) {
    const id = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ids.has(id)) errors.push(`${f}: duplicate species id ${id} (${name})`);
    ids.add(id);
    if (!Array.isArray(s.bs) || s.bs.length !== 6 || s.bs.some((n) => !Number.isInteger(n))) errors.push(`${f}: ${name} bad bs`);
    if (!Array.isArray(s.types) || !s.types.length) errors.push(`${f}: ${name} empty types`);
    if (!s.abilities || !Object.keys(s.abilities).length) errors.push(`${f}: ${name} empty abilities`);
    if (s.tier !== undefined && !order.has(s.tier)) errors.push(`${f}: ${name} tier ${s.tier} not in tierOrder`);
  }
  const g = `learnsets-${kind}.json`;
  const moves = learn.moves || {};
  for (const [id, list] of Object.entries(learn.learn || {})) {
    if (!ids.has(id)) errors.push(`${g}: species ${id} not in ${f}`);
    for (const m of list) if (!moves[m]) errors.push(`${g}: ${id} move ${m} not in moves`);
  }
  for (const id of ids) if (!learn.learn?.[id]) errors.push(`${g}: no learnset for ${id}`);
}

export async function validateAll(dataDir) {
  const errors = [];

  const manifest = await readJSON(path.join(dataDir, 'manifest.json')).catch((e) => {
    errors.push(`manifest.json: ${e.message}`);
    return null;
  });
  // Regulations listed on the day the data was built (a new one is absent until its start date).
  const REG_IDS = listedRegs((manifest?.generated || new Date().toISOString()).slice(0, 10));
  if (manifest) {
    for (const reg of REG_IDS) {
      const entry = manifest.regs.find((r) => r.id === reg);
      if (!entry) errors.push(`manifest.json: missing reg ${reg}`);
      else {
        const r = REGULATIONS[reg];
        if (entry.start !== r.start || entry.end !== r.end) errors.push(`manifest.json: ${reg} window mismatch`);
        for (const k of ['family', 'format', 'level', 'label']) if (entry[k] !== r[k]) errors.push(`manifest.json: ${reg}.${k} mismatch`);
        if (JSON.stringify(entry.additions ?? null) !== JSON.stringify(r.additions ?? null)) errors.push(`manifest.json: ${reg}.additions mismatch (regs.js)`);
        if (r.family === 'showdown' && entry.teams !== 0) errors.push(`manifest.json: ${reg}.teams must be 0`);
      }
    }
    if (!VGC_IDS.includes(manifest.current)) errors.push(`manifest.json: bad current "${manifest.current}"`);
    if (!SHOWDOWN_IDS.includes(manifest.currentShowdown)) errors.push(`manifest.json: bad currentShowdown "${manifest.currentShowdown}"`);
  }

  const dex = await readJSON(path.join(dataDir, 'dex.json')).catch((e) => {
    errors.push(`dex.json: ${e.message}`);
    return null;
  });
  if (dex) validateDexFile(dex, errors);
  const dexNat = await readJSON(path.join(dataDir, 'dex-natdex.json')).catch((e) => {
    errors.push(`dex-natdex.json: ${e.message}`);
    return null;
  });
  if (dexNat) validateDexFile(dexNat, errors, 'dex-natdex.json');

  // The VGC roster must hold every species with current-regulation evidence (seenFrom). Not every dex.json species:
  // dex.json also keeps stray-sheet names (Calyrex-Shadow etc.) that the roster drops on purpose (v1.5.5).
  const evidence = dex ? await seenInCurrentReg(dataDir) : new Set();
  for (const kind of ['vgc', 'natdex']) {
    const dx = await readJSON(path.join(dataDir, `pokedex-${kind}.json`)).catch((e) => (errors.push(`pokedex-${kind}.json: ${e.message}`), null));
    const ln = await readJSON(path.join(dataDir, `learnsets-${kind}.json`)).catch((e) => (errors.push(`learnsets-${kind}.json: ${e.message}`), null));
    if (dx && ln) validatePokedex(kind, dx, ln, errors);
    if (kind === 'vgc' && dx && dex) for (const n of evidence) if (dex.species?.[n] && !dx.species?.[n]) errors.push(`pokedex-vgc.json: current-regulation species ${n} missing`);
  }

  for (const reg of REG_IDS) {
    const vgc = VGC_IDS.includes(reg);
    const teamsPath = path.join(dataDir, `teams-${reg}.json`);
    const teams = vgc && await readJSON(teamsPath).catch((e) => {
      errors.push(`teams-${reg}.json: ${e.message}`);
      return null;
    });
    if (teams) validateTeamsFile(`teams-${reg}.json`, teams, errors);
    // quality / rosters files exist from v1.7.0 on: required once the teams file is from that pipeline (has idVersion)
    if (teams) {
      for (const [kind, check] of [['quality', validateQualityFile], ['rosters', validateRostersFile]]) {
        const f = `${kind}-${reg}.json`;
        const data = await readJSON(path.join(dataDir, f)).catch(() => null);
        if (data) check(f, data, teams, errors);
        else if (teams.idVersion != null) errors.push(`${f}: missing`);
      }
    }

    const ladderPath = path.join(dataDir, `ladder-${reg}.json`);
    const ladder = await readJSON(ladderPath).catch((e) => {
      errors.push(`ladder-${reg}.json: ${e.message}`);
      return null;
    });
    if (ladder) validateLadderFile(`ladder-${reg}.json`, ladder, errors);

    // Showdown formats (v1.9.0): every listed rating cutoff has its own file over the same months; sample teams.
    if (!vgc) {
      const entry = (manifest.regs || []).find((r) => r.id === reg);
      for (const c of (entry?.ladderCutoffs || []).filter((x) => x !== 1760)) {
        const f = `ladder-${reg}-${c}.json`;
        const data = await readJSON(path.join(dataDir, f)).catch(() => null);
        if (!data) { errors.push(`${f}: missing (listed in manifest ladderCutoffs)`); continue; }
        validateLadderFile(f, data, errors);
        if (data.cutoff !== c) errors.push(`${f}: cutoff ${data.cutoff} != ${c}`);
        const want = (ladder?.months || []).map((m) => m.month).join(',');
        if (data.months.map((m) => m.month).join(',') !== want) errors.push(`${f}: months differ from ladder-${reg}.json (${want})`);
      }
      // Showdown players (v1.9.1, optional until the daily job has run): ladder history + replay records.
      const sl = await readJSON(path.join(dataDir, `showdown-ladder-${reg}.json`)).catch(() => null);
      if (sl) {
        const f = `showdown-ladder-${reg}.json`;
        if (!Array.isArray(sl.top) || !sl.tracking?.since) errors.push(`${f}: bad shape`);
        for (const r of sl.top || []) {
          const p = sl.players?.[r.userid];
          if (!p) errors.push(`${f}: top player ${r.userid} missing from players`);
          else if (p.peakElo < r.elo || p.bestRank > r.rank) errors.push(`${f}: ${r.userid} peak below the current rating/rank`);
        }
      }
      const sr = await readJSON(path.join(dataDir, `showdown-replays-${reg}.json`)).catch(() => null);
      if (sr) {
        const f = `showdown-replays-${reg}.json`;
        const ids = new Set();
        for (const g of sr.games || []) {
          if (ids.has(g.id)) errors.push(`${f}: duplicate game ${g.id}`);
          ids.add(g.id);
          if (!Array.isArray(g.p) || g.p.length !== 2 || g.p.some((s) => !s.six?.length || s.six.length > 6)) errors.push(`${f}: ${g.id} bad sides`);
          if (![0, 1, null].includes(g.w)) errors.push(`${f}: ${g.id} bad winner`);
        }
      }
      if (entry?.samples) {
        const f = `samples-${reg}.json`;
        const s = await readJSON(path.join(dataDir, f)).catch(() => null);
        if (!s) errors.push(`${f}: missing (listed in manifest)`);
        else {
          if (!Array.isArray(s.teams) || s.teams.length !== entry.samples.teams) errors.push(`${f}: ${s.teams?.length} teams, manifest says ${entry.samples.teams}`);
          for (const [i, t] of (s.teams || []).entries()) {
            if (!t.name || !Array.isArray(t.mons) || t.mons.length < 1 || t.mons.length > 6) errors.push(`${f}: teams[${i}] bad shape`);
            for (const m of t.mons || []) {
              if (typeof m.species !== 'string' || !m.species) errors.push(`${f}: teams[${i}] mon without species`);
              if (m.evs != null && (!Array.isArray(m.evs) || m.evs.length !== 6 || m.evs.reduce((a, b) => a + b, 0) > 510)) errors.push(`${f}: teams[${i}] ${m.species} bad EVs`);
            }
          }
          if (!/^https:\/\/www\.smogon\.com\//.test(s.source?.smogon || '')) errors.push(`${f}: missing Smogon link (credit)`);
        }
      }
    }

    const rankedPath = path.join(dataDir, `ranked-${reg}.json`);
    const ranked = vgc && await readJSON(rankedPath).catch((e) => {
      errors.push(`ranked-${reg}.json: ${e.message}`);
      return null;
    });
    if (ranked) validateRankedFile(`ranked-${reg}.json`, ranked, errors);
  }

  return errors;
}

if (import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) {
  const dataDir = path.join(process.cwd(), 'public', 'data');
  const errors = await validateAll(dataDir);
  if (errors.length) {
    console.error(`${errors.length} error(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('validate.js: OK');
}
