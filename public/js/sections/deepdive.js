// deepdive.js — Pokémon deep dive (renders into the drawer's .drawer__body,
// which main.js mounts at #deepdive [data-section="deepdive"] and which
// dispatches `deepdive:open` / `deepdive:close` CustomEvents on itself).
//
// index.html's main grid has no standalone `[data-section="deepdive"]` card
// (only the drawer body carries that attribute), and editing index.html's
// section list is outside this agent's allowed files. The spec's "compact
// Pick a Pokémon helper" is rendered instead as a persistent search box
// pinned to the top of the drawer body, always visible while the drawer is
// open, so the intent (search species in the current view -> open drawer)
// is still met without new markup outside owned files.
import { megaBase, toID } from '../lib/names.js';
import { setsFor, setMon } from '../lib/samples.js';
import { ladderMonthChange } from '../lib/ladder-field.js';
import { topUsers, BEST_USER_MIN_GAMES } from '../lib/replays.js';
import { speciesDetail, usage, weekly, changeVsPrev, changeText, changeDir, ladderMerge, realTera, rankedSeason, rankedMon, rankedEntries, speedSpecies } from '../lib/aggregate.js';
import { SPREAD_ARCHETYPES, spreadArchetypeText, archetypeLabel, rankedSpreadRows, smogonSpreadRows, archetypeShares, speedBenchmarks, metaSpeedField } from '../lib/spreads.js';
import { rankedSource, RANKED_ATTRIBUTION, typePill } from '../ui/meta.js';
import { defensiveBuckets, MATCHUP_BUCKETS, statRange, allSpecies, topSetMon } from '../lib/species-info.js';
import { toPaste } from '../lib/paste.js';
import { RULES } from '../lib/stats.js';
import { copyText } from '../ui/clipboard.js';
import { toast } from '../ui/toast.js';

function elm(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function emptyState(parent, title) {
  const box = elm('div', 'empty-state');
  box.appendChild(elm('div', 'empty-state__title', title));
  parent.appendChild(box);
  return box;
}

// Every move the Pokémon can learn (legal learnsets, Pokémon Showdown data), A-Z with its type. Folded under the
// most-used moves so the card stays short; loads the learnset file on first open.
function fullMovepool(body, key, family, ctx, dex) {
  const box = elm('details', 'ddv-pool');
  const sum = elm('summary', null, 'Full movepool');
  box.appendChild(sum);
  const list = elm('div', 'ddv-pool__list');
  box.appendChild(list);
  body.appendChild(box);
  let done = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || done) return;
    done = true;
    list.textContent = 'Loading…';
    const ls = await ctx.loadLearnsets?.(family);
    const id = toID(key);
    const base = toID(megaBase(key, dex) || dex.species[key]?.base || key.replace(/-Mega(-[A-Z])?$/, ''));
    const ids = ls?.learn?.[id] || ls?.learn?.[base];
    list.textContent = '';
    if (!ids?.length) { list.appendChild(elm('div', 'ddv-note', 'No learnset found for this Pokémon.')); return; }
    const names = ids.map((m) => ls.moves[m] || m).sort((a, b) => a.localeCompare(b));
    sum.textContent = `Full movepool (${names.length})`;
    for (const n of names) {
      const row = elm('div', 'ddv-pool__row');
      const t = dex.moves?.[n]?.type;
      row.append(elm('span', null, n));
      if (t) row.appendChild(typePill(t));
      list.appendChild(row);
    }
  });
}

function sectionCard(title) {
  const card = elm('div', 'card ddv-block');
  const head = elm('div', 'card__head');
  head.appendChild(elm('h3', null, title));
  const body = elm('div', 'card__body');
  card.append(head, body);
  return { card, body };
}

/** Accessible clickable row (mirrors usage.js's <tr> pattern) used for bar lists. */
function barRow(label, pct, maxPct, { onClick, sprite, valueText, title } = {}) {
  const row = elm('div', 'bar-row');
  if (title) row.title = title;
  if (onClick) {
    row.classList.add('is-clickable');
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.addEventListener('click', onClick);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } });
  }
  const labelWrap = elm('span', 'bar-row__label');
  if (sprite) labelWrap.appendChild(sprite);
  labelWrap.appendChild(document.createTextNode(label));
  const track = elm('div', 'bar-row__track');
  const fill = elm('div', 'bar-row__fill');
  fill.style.width = `${maxPct > 0 ? Math.min(100, (pct / maxPct) * 100) : 0}%`;
  track.appendChild(fill);
  row.append(labelWrap, track, elm('span', 'bar-row__val', valueText ?? `${(pct * 100).toFixed(1)}%`));
  return row;
}

function barList(parent, rows, opts = {}) {
  if (!rows.length) { emptyState(parent, 'Nothing recorded in view'); return; }
  const max = Math.max(...rows.map((r) => r.pct), 0.0001);
  const list = elm('div', 'bar-list');
  for (const r of rows) {
    // opts.changeOf(name) -> changeVsPrev result (Showdown: newest month vs the one before), shown after the share
    const ch = opts.changeOf ? opts.changeOf(r.name) : null;
    const valueText = ch ? `${(r.pct * 100).toFixed(1)}% ${changeText(ch)}` : undefined;
    const row = barRow(r.name, r.pct, max, { onClick: opts.onClick ? (e) => opts.onClick(r.name, e) : null, valueText });
    if (ch) row.querySelector('.bar-row__val').classList.add('ddv-chg', `ddv-chg--${changeDir(ch)}`);
    list.appendChild(row);
  }
  parent.appendChild(list);
}

function hasMegaForm(dex, baseName) {
  return Object.values(dex.species || {}).some((sp) => sp.megaOf === baseName);
}

const fmtSpread = (sp) => sp.join('/');
const pctText = (x) => `${Math.round(x * 100)}%`;

/** "Max Speed 34% · Bulk-heavy 21% · …" for an archetypeShares result (listed spreads only). */
function shareStrip({ byArch }) {
  return SPREAD_ARCHETYPES.filter((a) => byArch[a.id]).sort((a, b) => byArch[b.id] - byArch[a.id])
    .map((a) => `${a.label} ${pctText(byArch[a.id])}`).join(' · ');
}

/** Stacked bar of spread types (share of the listed spreads) with a legend; colours by type, fixed order. */
function shareBar(shares) {
  const wrap = elm('div', 'spx-strip');
  const listed = SPREAD_ARCHETYPES.filter((a) => shares.byArch[a.id]);
  const total = listed.reduce((t, a) => t + shares.byArch[a.id], 0) || 1;
  const bar = elm('div', 'spx-bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `Spread types: ${shareStrip(shares)}`);
  const legend = elm('div', 'spx-legend');
  for (const a of listed) {
    const i = SPREAD_ARCHETYPES.indexOf(a) + 1;
    const seg = elm('span', 'spx-bar__seg');
    seg.style.width = `${(shares.byArch[a.id] / total) * 100}%`;
    seg.style.background = `var(--series-${i})`;
    seg.dataset.tip = `${a.label}: ${pctText(shares.byArch[a.id])} (${a.desc})`;
    bar.appendChild(seg);
    const item = elm('span', 'spx-legend__item', `${a.label} ${pctText(shares.byArch[a.id])}`);
    item.style.setProperty('--sw', `var(--series-${i})`);
    item.dataset.tip = a.desc;
    legend.appendChild(item);
  }
  wrap.append(bar, legend);
  return wrap;
}

/** "outspeeds 18 of 29 · next faster: Garchomp 169" */
function benchText(spe, field) {
  const b = speedBenchmarks(spe, field);
  const total = b.outspeeds + b.ties + b.underspeeds;
  if (!total) return '—';
  const parts = [`outspeeds ${b.outspeeds} of ${total}`];
  if (b.ties) parts.push(`ties ${b.ties}`);
  parts.push(b.nextFaster ? `next faster: ${b.nextFaster.key} ${b.nextFaster.spe}` : 'fastest in the field');
  return parts.join(' · ');
}

/** Previous reg's last ranked season vs this one: archetype shares of the species' listed spreads. */
function shiftText(key, dex, bs, cur, prevReg, prevRanked, curReg) {
  if (!prevReg) return 'Change from the previous regulation: none (first regulation).';
  const head = `Change from ${prevReg} to ${curReg}`;
  const last = (prevRanked?.seasons || []).reduce((b, s) => (!b || s.snapshot > b.snapshot ? s : b), null);
  if (!last) return `${head}: no ranked data for ${prevReg}.`;
  const rm = rankedMon(last, key, dex);
  if (!rm) return `NEW in ${curReg}: not in ${prevReg}'s ${last.season} ranked data.`;
  const prevRows = rankedSpreadRows(rm.mon, bs);
  if (!prevRows.length) return `${head}: no ${last.season} spreads recorded.`;
  const a = archetypeShares(prevRows), b = archetypeShares(cur);
  const parts = SPREAD_ARCHETYPES.filter((x) => a.byArch[x.id] || b.byArch[x.id])
    .map((x) => `${x.label} ${Math.round((a.byArch[x.id] || 0) * 100)}% → ${Math.round((b.byArch[x.id] || 0) * 100)}%`);
  return `${head} (${prevReg} ${last.season} ranked → now): ${parts.join(' · ')}. Top spreads cover ${pctText(a.covered)} → ${pctText(b.covered)} of players.`;
}

/** Inline-SVG sparkline of weekly usage (no animation); values are fractions, needs 2+ points. */
function sparkline(vals, weeks) {
  const W = 240, H = 48, P = 4, max = Math.max(...vals, 0.0001);
  const pts = vals.map((v, i) => `${(P + (i / (vals.length - 1)) * (W - 2 * P)).toFixed(1)},${(H - P - (v / max) * (H - 2 * P)).toFixed(1)}`);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'ddv-spark');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Weekly usage, ${weeks[0]} to ${weeks[weeks.length - 1]}: ${vals.map((v) => `${(v * 100).toFixed(1)}%`).join(', ')}`);
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('points', pts.join(' '));
  const [lx, ly] = pts[pts.length - 1].split(',');
  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('cx', lx); dot.setAttribute('cy', ly); dot.setAttribute('r', '3');
  svg.append(line, dot);
  return svg;
}

export default {
  id: 'deepdive',
  title: 'Pokémon Deep Dive',
  mount(el, ctx) {
    el.innerHTML = '';

    // --- persistent "pick a Pokémon" search, always visible in the drawer ---
    const picker = elm('div', 'ddv-picker');
    const searchLabel = elm('label', 'ddv-picker__label', 'Jump to Pokémon');
    searchLabel.htmlFor = 'ddv-picker-input';
    const search = document.createElement('input');
    search.type = 'search';
    search.id = 'ddv-picker-input';
    search.setAttribute('list', 'ddv-picker-list');
    search.placeholder = 'Search any Pokémon…';
    const datalist = document.createElement('datalist');
    datalist.id = 'ddv-picker-list';
    search.addEventListener('change', () => {
      const v = search.value.trim();
      if (v && lastView?.dex?.species?.[v]) { search.value = ''; render(v); }
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const v = search.value.trim();
        if (v && lastView?.dex?.species?.[v]) { search.value = ''; render(v); }
      }
    });
    picker.append(searchLabel, search, datalist);
    el.appendChild(picker);

    const content = elm('div', 'ddv-content');
    el.appendChild(content);

    let lastView = null;
    let currentKey = null;
    let isOpen = false;

    let pickerSig = '';
    function updatePickerList(view) {
      const keys = allSpecies(view?.base, view?.ranked, view?.ladder, view?.dex);
      const sig = keys.join('|');
      if (sig === pickerSig) return;
      pickerSig = sig;
      datalist.innerHTML = '';
      for (const k of keys) datalist.appendChild(new Option(k));
    }

    // The previous regulation's ranked file, loaded once on first use (the promise is cached, so reopening never refetches).
    const prevRankedPromises = new Map();
    function prevRankedFor(reg) {
      if (!prevRankedPromises.has(reg)) prevRankedPromises.set(reg, ctx.loadRanked(reg).catch((e) => { prevRankedPromises.delete(reg); throw e; }));
      return prevRankedPromises.get(reg);
    }
    let spSource = 'ranked'; // 'ranked' | 'smogon': the Spread explorer's source toggle
    let spNature = { key: null, name: null }; // ranked nature the stats assume, picked per Pokémon (null = most common)
    let shiftSeq = 0;

    // One "Spread explorer" card: in-game ranked (default) or Smogon, rows with SP, share, nature, Lv50 stats,
    // archetype and a speed benchmark against the view's top-30 meta speeds.
    function buildSpreadExplorer(view, key, merged) {
      const dex = view.dex;
      const bs = dex.species[key]?.bs;
      const { card, body } = sectionCard('Spread explorer');
      const metaEl = elm('div');
      const season = rankedSeason(view.ranked, view.state.from, view.state.to);
      const rm = rankedMon(season, key, dex);
      const rankedRows = rm && bs ? rankedSpreadRows(rm.mon, bs, (view.rules || RULES.sp)) : [];
      // Smogon: the latest month of the regulation (inside the date filter); the option exists only if it lists this Pokémon.
      const { from, to } = view.state;
      const lad = (view.ladder?.months || []).filter((m) => (!from || m.month >= from.slice(0, 7)) && (!to || m.month <= to.slice(0, 7)))
        .reduce((b, m) => (!b || m.month > b.month ? m : b), null);
      const ladMerged = lad ? ladderMerge({ ...view.ladder, months: [lad] }, '', '', dex) : null;
      const ladMon = ladMerged?.mons.find((m) => m.key === key);
      const smogonRows = ladMon && bs ? smogonSpreadRows(ladMon, bs, (view.rules || RULES.sp)) : [];
      const avail = [];
      if (rankedRows.length) avail.push('ranked');
      if (smogonRows.length) avail.push('smogon');
      if (!avail.includes(spSource)) spSource = avail[0] || 'ranked';

      // Showdown mode has no team sheets: the benchmark field is the ladder's 30 most-used species.
      const tiers = view.family === 'natdex' ? (merged?.mons || []).slice(0, 31).map((m) => ({ key: m.key })) : speedSpecies(view.state.source, view.monTeams, season, dex, 30);
      const field = metaSpeedField(tiers, { season, merged, rules: (view.rules || RULES.sp) }, dex)
        .filter((f) => f.key !== key);

      const toggle = elm('div', 'spx-toggle spx-toggle--source');
      toggle.setAttribute('role', 'group');
      toggle.setAttribute('aria-label', 'Spread source');
      const labels = { ranked: `In-game ranked · ${season?.season ?? ''}`, smogon: `Smogon · ${lad?.month ?? ''}` };
      const panel = elm('div', 'spx-panel');
      const btns = {};
      for (const id of avail) {
        const b = elm('button', 'spx-toggle__btn', labels[id]);
        b.type = 'button';
        b.dataset.source = id;
        b.addEventListener('click', () => { spSource = id; paint(); });
        btns[id] = b;
        toggle.appendChild(b);
      }
      if (avail.length > 1) body.appendChild(toggle);
      body.append(metaEl, panel);

      function paint() {
        for (const id of avail) btns[id].setAttribute('aria-pressed', String(id === spSource));
        panel.innerHTML = '';
        const seq = ++shiftSeq;
        if (!avail.length) {
          ctx.meta(metaEl, { source: view.family === 'natdex' ? 'Smogon ladder spreads' : 'In-game ranked and Smogon spreads' });
          if (view.family === 'natdex') { panel.appendChild(elm('div', 'ddv-note', 'No Smogon spreads recorded for this Pokémon in this format.')); return; }
          emptyState(panel, 'No spreads recorded');
          panel.appendChild(elm('div', 'ddv-note', 'No in-game ranked or Smogon spreads for this Pokémon in this regulation (tournament sheets carry none).'));
          return;
        }
        const isRanked = spSource === 'ranked';
        // Ranked natures are a separate list from the spreads (not paired), so every ranked row assumes ONE nature:
        // the reader's pick among the real top ranked natures, the most common by default.
        const picked = spNature.key === key ? spNature.name : null;
        const rows = isRanked ? rankedSpreadRows(rm.mon, bs, (view.rules || RULES.sp), picked) : smogonRows;
        if (isRanked) {
          const of = rm.name === key ? '' : ` · spreads are ${rm.name}'s ranked entry (Megas are tracked as base + stone); stats use ${key} base stats`;
          ctx.meta(metaEl, { source: `${rankedSource(season)} · sample size not published${of}` });
        } else {
          ctx.meta(metaEl, { source: `Smogon ${ladMerged.cutoff} ladder · ${lad.month} · ${ladMon.raw.toLocaleString('en-US')} ${key} entries`, n: ladMerged.battles, unit: 'battles' });
        }
        const shares = archetypeShares(rows);
        panel.appendChild(shareBar(shares));
        panel.appendChild(elm('div', 'ddv-note spx-cover', `The spreads below cover ${pctText(shares.covered)}${isRanked ? " of this Pokémon's ranked players" : ' of its Smogon sets'}; the bar splits them by type.`));
        const nats = isRanked ? rankedEntries(rm.mon.natures).slice(0, 3) : [];
        if (nats.length) {
          const pick = elm('div', 'spx-natures');
          pick.appendChild(elm('span', 'spx-natures__label', 'Stats assume'));
          const seg = elm('div', 'spx-toggle spx-toggle--nature');
          seg.setAttribute('role', 'group');
          seg.setAttribute('aria-label', 'Nature the stats assume');
          for (const n of nats) {
            const b = elm('button', 'spx-toggle__btn', `${n.name} ${pctText(n.pct)}`);
            b.type = 'button';
            b.setAttribute('aria-pressed', String(n.name === rows[0]?.nature));
            b.addEventListener('click', () => { spNature = { key, name: n.name }; paint(); });
            seg.appendChild(b);
          }
          pick.appendChild(seg);
          panel.appendChild(pick);
          panel.appendChild(elm('div', 'ddv-note', `The game reports natures separately from spreads, so one nature is applied to every spread below (% = its share of ranked players).${smogonRows.length ? ' Smogon spreads show each spread\'s own nature.' : ''}`));
        }
        if (isRanked) {
          const shift = elm('div', 'ddv-note spx-shift');
          panel.appendChild(shift);
          const pReg = ctx.prevReg?.(view.reg);
          if (!pReg) shift.textContent = shiftText(key, dex, bs, rows, null, null, view.reg);
          else {
            shift.textContent = `Change from ${pReg} to ${view.reg}: loading…`;
            prevRankedFor(pReg).then((pr) => { if (seq === shiftSeq) shift.textContent = shiftText(key, dex, bs, rows, pReg, pr, view.reg); })
              .catch(() => { if (seq === shiftSeq) shift.textContent = `Change from ${pReg} to ${view.reg}: the ${pReg} ranked data could not be loaded.`; });
          }
        }

        // One compact block per spread (the drawer is narrow): SP line + type + share bar, then Lv50 stats and speed.
        const head = elm('div', 'spx-head');
        head.append(elm('span', '', `${(view.rules || RULES.sp).mode === 'ev' ? 'EVs' : 'SP'}: HP / Atk / Def / SpA / SpD / Spe`), elm('span', '', isRanked ? 'share of spreads' : 'share'));
        panel.appendChild(head);
        const list = elm('ul', 'spx-rows');
        list.setAttribute('aria-label', 'Spreads, most common first');
        const maxShare = Math.max(...rows.map((r) => r.share || 0)) || 1;
        for (const r of rows) {
          const li = elm('li', 'spx-row');
          const top = elm('div', 'spx-row__top');
          const share = elm('span', 'spx-row__share', pctText(r.share));
          const bar = elm('span', 'spx-row__bar');
          bar.style.setProperty('--w', `${(r.share / maxShare) * 100}%`);
          share.prepend(bar);
          top.append(elm('span', 'spx-row__sp', fmtSpread(r.sp)), elm('span', 'pill spx-row__arch', archetypeLabel(r.arch)), share);
          const mid = elm('div', 'spx-row__mid');
          if (!isRanked) mid.append(elm('span', 'spx-row__nat', r.nature || 'no nature reported'));
          else if (!r.nature) mid.append(elm('span', 'spx-row__nat', 'no nature reported'));
          const stats = elm('span', 'spx-row__stats', `Lv${(view.rules || RULES.sp).level} ${r.stats.join(' / ')}`);
          mid.append(stats);
          li.append(top, mid, elm('div', 'ddv-note spx-row__bench', field.length ? `Spe ${r.stats[5]}: ${benchText(r.stats[5], field)}` : `Spe ${r.stats[5]}`));
          list.appendChild(li);
        }
        panel.appendChild(list);
        panel.appendChild(elm('div', 'ddv-note', `Type describes the ${(view.rules || RULES.sp).mode === 'ev' ? 'EVs' : 'SP'} only (${spreadArchetypeText(view.rules || RULES.sp)}; first match wins). Speed benchmark: the ${field.length} most-used Pokémon of this view with a known speed (Speed Tiers sources).`));
        if (isRanked) {
          const attr = elm('div', 'ddv-note');
          const a = document.createElement('a');
          a.href = RANKED_ATTRIBUTION.url; a.target = '_blank'; a.rel = 'noopener';
          a.textContent = RANKED_ATTRIBUTION.text;
          attr.appendChild(a);
          panel.appendChild(attr);
        }
      }
      paint();
      return card;
    }

    function render(key) {
      currentKey = key;
      content.innerHTML = '';
      const view = lastView;
      if (!view || !key) { emptyState(content, 'Pick a Pokémon to see its deep dive'); return; }
      const dex = view.dex;
      const sp = dex.species[key];
      if (!sp) { emptyState(content, `No dex entry for ${key}`); return; }

      const titleEl = document.getElementById('deepdive-title');
      if (titleEl) titleEl.textContent = key;

      const sd = view.family === 'natdex'; // Showdown mode: ladder only, no team sheets
      const regLabel = view.regMeta?.label || view.reg;
      const merged = ladderMerge(view.ladder, view.state.from, view.state.to, view.dex);
      const teams = view.ddTeams || view.monTeams;
      const det = speciesDetail(teams, key, dex);
      const metaLine = elm('div');
      if (sd) ctx.meta(metaLine, { source: `Smogon ${merged?.cutoff ?? ''} ladder · ${regLabel}`, n: merged?.battles, unit: 'battles' });
      else ctx.meta(metaLine, { source: view.state.source === 'ladder' ? 'Tournaments (base stats/usage) + Ladder (sets)' : 'Tournaments', n: det.n, unit: 'teams' });
      content.appendChild(metaLine);

      // --- header: sprite, types, base stats, usage %, win % ---
      const head = elm('div', 'ddv-head');
      const spriteWrap = elm('div', 'ddv-sprite-lg');
      spriteWrap.appendChild(ctx.sprite(key, { size: 'lg', animated: view.state.anim }));
      const info = elm('div', 'ddv-info');
      const h = elm('h3', null, key);
      if (sp.num) h.append(' ', elm('span', 'ddv-num', `#${String(sp.num).padStart(3, '0')}`));
      info.appendChild(h);
      const types = elm('div', 'ddv-types');
      for (const t of sp.types) {
        const pill = typePill(t);
        pill.addEventListener('click', (e) => ctx.chip('type', t, e));
        pill.style.cursor = 'pointer';
        pill.tabIndex = 0;
        pill.setAttribute('role', 'button');
        pill.setAttribute('aria-label', `Filter by ${t} type`);
        types.appendChild(pill);
      }
      info.appendChild(types);

      const kpis = elm('div', 'ddv-kpis');
      const usageKpi = elm('div', 'kpi');
      const useLadder = view.state.source === 'ladder';
      const ladderRow = useLadder ? merged?.mons.find((m) => m.key === key) : null;
      // Showdown: month-over-month change (newest published month vs the one before, same rating cutoff)
      const mc = sd ? ladderMonthChange(view.ladder, dex) : null;
      const chg = (table) => (mc ? (name) => mc.tableChange(key, table, name) : null);
      usageKpi.append(elm('span', 'kpi__label', 'Usage'), elm('span', 'kpi__value', sd ? (ladderRow ? ctx.fmt.pct(ladderRow.usage) : '—') : ctx.fmt.pct(det.pct)));
      const winKpi = elm('div', 'kpi');
      winKpi.append(elm('span', 'kpi__label', 'Win % (with it)'), elm('span', 'kpi__value', ctx.fmt.pct(det.withWinPct)));
      if (sd) kpis.append(usageKpi); else kpis.append(usageKpi, winKpi);
      info.appendChild(kpis);
      const filterBtn = elm('button', 'ddv-btn', `Filter dashboard by ${key}`);
      filterBtn.type = 'button';
      filterBtn.dataset.tip = 'Add this Pokémon as a filter chip (Shift-click to exclude it). The drawer stays open.';
      filterBtn.addEventListener('click', (e) => ctx.chip('species', key, e)); // usage.js uses 'species' for every key, Megas included
      info.appendChild(filterBtn);
      const baseName = sp.base ?? key;
      const forms = Object.keys(dex.species).filter((k) => k !== key && (k === baseName || dex.species[k].megaOf === baseName));
      if (forms.length) {
        const row = elm('div', 'ddv-forms');
        row.appendChild(elm('span', 'ddv-note', 'Other forms:'));
        for (const f of forms) {
          const b = elm('button', 'ddv-btn', f);
          b.type = 'button';
          b.addEventListener('click', () => render(f)); // same path as the Jump box: re-render in place, no new history entry
          row.appendChild(b);
        }
        info.appendChild(row);
      }
      head.append(spriteWrap, info);
      content.appendChild(head);
      if (sd && !ladderRow) content.appendChild(elm('div', 'ddv-note', `No recorded use in ${regLabel}.`));

      // base stats
      const { card: statsCard, body: statsBody } = sectionCard('Base stats');
      const bs = sp.bs;
      const statNames = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
      const maxBs = 255;
      for (let i = 0; i < 6; i++) {
        const row = elm('div', 'ddv-stat-row');
        row.append(elm('span', null, statNames[i]));
        const track = elm('div', 'ddv-stat-track');
        const fill = elm('div', 'ddv-stat-fill');
        fill.style.width = `${(bs[i] / maxBs) * 100}%`;
        track.appendChild(fill);
        row.append(track, elm('span', null, String(bs[i])));
        statsBody.appendChild(row);
      }
      content.appendChild(statsCard);

      // Lv50 stat range
      const { card: rangeCard, body: rangeBody } = sectionCard(`Stat range (Lv${(view.rules || RULES.sp).level})`);
      const rangeGrid = elm('div', 'ddv-range');
      statRange(bs, (view.rules || RULES.sp)).forEach((r, i) => {
        const cell = elm('div', 'kpi');
        cell.append(elm('span', 'kpi__label', statNames[i]), elm('span', 'kpi__value', `${r.min}–${r.max}`));
        rangeGrid.appendChild(cell);
      });
      rangeBody.append(rangeGrid, elm('div', 'ddv-note', `Min: 0 ${(view.rules || RULES.sp).mode === 'ev' ? 'EVs' : 'SP'} and a nature that lowers the stat. Max: ${(view.rules || RULES.sp).max} ${(view.rules || RULES.sp).mode === 'ev' ? 'EVs' : 'SP'} and a nature that raises it. HP has no nature.`));
      content.appendChild(rangeCard);

      // defensive type matchups
      const { card: tmuCard, body: tmuBody } = sectionCard('Type matchups');
      const buckets = defensiveBuckets(sp.types);
      for (const { mult, label } of MATCHUP_BUCKETS) {
        const row = elm('div', 'ddv-matchrow');
        row.appendChild(elm('span', 'ddv-matchrow__mult', label));
        const list = elm('span', 'ddv-types');
        for (const t of buckets[mult]) list.appendChild(typePill(t));
        if (!buckets[mult].length) list.appendChild(elm('span', 'ddv-note', 'none'));
        row.appendChild(list);
        tmuBody.appendChild(row);
      }
      tmuBody.appendChild(elm('div', 'ddv-note', 'Damage taken by attacking type. Abilities (e.g. Levitate) not applied.'));
      content.appendChild(tmuCard);

      // Showdown: usage by month (every published month at the chosen rating) + change vs the month before
      if (sd && mc) {
        const { card: moCard, body: moBody } = sectionCard('Usage by month');
        const moMeta = elm('div');
        ctx.meta(moMeta, { source: `Smogon ladder · rating ${view.ladder?.cutoff === 0 ? 'all' : `${view.ladder?.cutoff}+`}`, n: merged?.battles, unit: 'battles' });
        moBody.appendChild(moMeta);
        const series = mc.series(key);
        moBody.appendChild(sparkline(series.map((s) => s.usage), series.map((s) => s.month)));
        moBody.appendChild(elm('div', 'ddv-note', series.map((s) => `${s.month}: ${ctx.fmt.pct(s.usage)}`).join(' · ')));
        const ch = mc.change(key);
        const chEl = elm('div', 'ddv-note', `Change ${mc.label}: `);
        if (!ch) chEl.append('not on the ladder in the newest month.');
        else chEl.appendChild(elm('strong', `sb-stat--${changeDir(ch)}`, changeText(ch)));
        moBody.appendChild(chEl);
        moBody.appendChild(elm('div', 'ddv-note', 'Item, ability, move and Tera shares below cover every month shown; the arrows after them compare the newest month with the one before.'));
        content.appendChild(moCard);
      }

      // usage by week (team sheets only)
      if (!sd) {
      const { card: wkCard, body: wkBody } = sectionCard('Usage by week');
      const wkMeta = elm('div');
      ctx.meta(wkMeta, { source: 'Tournaments', n: teams.length, unit: 'teams' });
      wkBody.appendChild(wkMeta);
      const wk = weekly(teams, [key]);
      if (wk.weeks.length < 2) {
        wkBody.appendChild(elm('div', 'ddv-note', wk.weeks.length
          ? `Only one qualifying week (${wk.weeks[0]}) in this view: a trend needs at least two.`
          : 'No qualifying week in this view (weeks with too few teams are skipped): no trend to draw.'));
      } else {
        const vals = wk.series[key];
        wkBody.appendChild(sparkline(vals, wk.weeks));
        wkBody.appendChild(elm('div', 'ddv-note', `${wk.weeks[0]}: ${ctx.fmt.pct(vals[0])} → ${wk.weeks[wk.weeks.length - 1]}: ${ctx.fmt.pct(vals[vals.length - 1])} of teams`));
      }
      const chgEl = elm('div', 'ddv-note');
      if (!view.prev?.length) chgEl.textContent = 'Change vs previous period: no previous period in this view.';
      else {
        const cur = usage(view.monTeams).find((r) => r.key === key);
        const prevRow = usage(view.prev).find((r) => r.key === key);
        const change = cur ? changeVsPrev(cur.pct, prevRow, view.state.minN) : null;
        chgEl.textContent = 'Change vs previous period: ';
        if (!change) chgEl.append('not in the current view.');
        else chgEl.appendChild(elm('strong', `sb-stat--${changeDir(change)}`, changeText(change)));
      }
      wkBody.appendChild(chgEl);
      content.appendChild(wkCard);
      }

      // win rate with vs without
      if (!sd) {
      const { card: wrCard, body: wrBody } = sectionCard('Win rate with vs. without');
      if (det.withWinPct == null && det.withoutWinPct == null) {
        emptyState(wrBody, 'No match results for this Pokémon in view');
      } else {
        const cmp = elm('div', 'ddv-winrate');
        const withT = elm('div', 'kpi');
        withT.append(elm('span', 'kpi__label', 'With'), elm('span', 'kpi__value', ctx.fmt.pct(det.withWinPct)));
        const withoutT = elm('div', 'kpi');
        withoutT.append(elm('span', 'kpi__label', 'Without'), elm('span', 'kpi__value', ctx.fmt.pct(det.withoutWinPct)));
        cmp.append(withT, withoutT);
        wrBody.appendChild(cmp);
      }
      content.appendChild(wrCard);
      }

      // items
      const { card: itemsCard, body: itemsBody } = sectionCard('Items');
      barList(itemsBody, useLadder ? (ladderRow?.items || []).map((r) => ({ name: r.name, pct: r.pct })) : det.items.map((r) => ({ name: r.name, pct: r.pct })),
        { onClick: (name, e) => ctx.chip('item', name, e), changeOf: chg('items') });
      if (!(sd && !ladderRow)) content.appendChild(itemsCard);

      // Tera types (Showdown only; no chip kind exists for Tera, so informational)
      if (ladderRow && view.family === 'natdex') {
        const { card: teraCard, body: teraBody } = sectionCard('Tera types');
        const tera = realTera(ladderRow.tera);
        if (tera.length) barList(teraBody, tera.map((r) => ({ name: r.name, pct: r.pct })), { changeOf: chg('tera') });
        else teraBody.appendChild(elm('div', 'ddv-note', 'Tera is banned in this format.'));
        content.appendChild(teraCard);
      }

      // abilities (no chip kind exists for abilities in state schema — informational only)
      const { card: abCard, body: abBody } = sectionCard('Abilities');
      if (sd && !ladderRow?.abilities?.length) {
        const own = Object.values(sp.abilities || {});
        abBody.appendChild(elm('div', 'ddv-note', own.length ? `Available: ${own.join(', ')} (no usage recorded).` : 'No usage recorded.'));
      } else barList(abBody, useLadder ? (ladderRow?.abilities || []).map((r) => ({ name: r.name, pct: r.pct })) : det.abilities.map((r) => ({ name: r.name, pct: r.pct })), { changeOf: chg('abilities') });
      content.appendChild(abCard);

      // moves
      const { card: mvCard, body: mvBody } = sectionCard('Moves');
      barList(mvBody, useLadder ? (ladderRow?.moves || []).map((r) => ({ name: r.name, pct: r.pct })) : det.moves.map((r) => ({ name: r.name, pct: r.pct })),
        { onClick: (name, e) => ctx.chip('move', name, e), changeOf: chg('moves') });
      fullMovepool(mvBody, key, sd ? 'natdex' : 'vgc', ctx, dex);
      content.appendChild(mvCard);

      // exact 4-move sets (team sheets only)
      if (!sd) {
      const { card: setsCard, body: setsBody } = sectionCard('Common move sets');
      barList(setsBody, det.sets.map((r) => ({ name: r.name, pct: r.pct })));
      if (topSetMon(teams, key)) {
        const copyBtn = elm('button', 'ddv-btn ddv-copyset', 'Copy most common set');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          const ok = await copyText(toPaste({ mons: [topSetMon(teams, key)] }, dex, view.rules));
          toast(ok ? 'Copied!' : 'Could not copy', { type: ok ? 'info' : 'error' });
        });
        setsBody.appendChild(copyBtn);
      }
      content.appendChild(setsCard);
      }

      // Smogon's recommended sets (Showdown formats; © Smogon, credited)
      if (sd) {
        const sets = setsFor(view.samples, key, dex);
        if (sets.length) {
          const { card: smCard, body: smBody } = sectionCard('Smogon sets');
          const STAT = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
          const evText = (ev) => ev.map((v, i) => (v ? `${v} ${STAT[i]}` : null)).filter(Boolean).join(' / ');
          const list = elm('div', 'ddv-sets');
          const species = sets === view.samples?.sets?.[key] ? key : (megaBase(key, dex) || dex.species[key]?.base || key.replace(/-Mega(-[A-Z])?$/, ''));
          for (const set of sets) {
            const box = elm('div', 'ddv-set');
            box.appendChild(elm('p', 'ddv-set__name', set.name));
            const line = (label, vals) => { if (vals?.length) box.appendChild(elm('div', 'ddv-set__line', `${label}: ${vals.join(' / ')}`)); };
            line('Item', set.item);
            line('Ability', set.ability);
            line('Nature', set.nature);
            if (set.evs?.length) line('EVs', set.evs.map(evText));
            line('Tera', set.tera);
            const ul = elm('ul', 'ddv-set__moves');
            for (const slot of set.moves) ul.appendChild(elm('li', null, [].concat(slot).join(' / ')));
            box.appendChild(ul);
            const copy = elm('button', 'ddv-btn', 'Copy set');
            copy.type = 'button';
            copy.addEventListener('click', async () => {
              const ok = await copyText(toPaste({ mons: [setMon(species, set)] }, dex, view.rules));
              toast(ok ? 'Copied!' : 'Could not copy', { type: ok ? 'info' : 'error' });
            });
            box.appendChild(copy);
            list.appendChild(box);
          }
          smBody.appendChild(list);
          const cr = elm('div', 'ddv-note');
          cr.append('Recommended sets © Smogon and their authors. ');
          const a = elm('a', null, 'Open on Smogon');
          a.href = view.samples?.source?.smogon || 'https://www.smogon.com/dex/sv/';
          a.target = '_blank';
          a.rel = 'noopener';
          cr.appendChild(a);
          smBody.appendChild(cr);
          content.appendChild(smCard);
        }
      }

      // Top users of this Pokémon in the top-ladder replay sample (Showdown; team preview shows Megas as their base)
      if (sd && view.players?.replays?.games?.length) {
        const R = view.players.replays;
        const pre = megaBase(key, dex) || dex.species[key]?.base || key.replace(/-Mega(-[A-Z])?$/, '');
        let users = topUsers(R.games, key);
        if (!users.length && pre !== key) users = topUsers(R.games, pre);
        const { card: tuCard, body: tuBody } = sectionCard('Top users');
        const tuMeta = elm('div');
        ctx.meta(tuMeta, { source: `Rated public replays of the top ${R.sample.players} · last ${R.sample.windowDays} days · shared games only`, n: R.games.length, unit: 'games' });
        tuBody.appendChild(tuMeta);
        if (!users.length) tuBody.appendChild(elm('div', 'ddv-note', `No player has ${BEST_USER_MIN_GAMES}+ sampled games with ${pre}.`));
        else {
          const ladder = view.players?.ladder;
          const list = elm('ol', 'ddv-users');
          for (const u of users.slice(0, 10)) {
            const li = elm('li');
            const name = ladder?.players?.[u.u]?.name || u.name; // the ladder's spelling when known
            const b = elm('button', 'pl-link', name);
            b.type = 'button';
            b.addEventListener('click', () => ctx.showPlayer(name));
            const now = ladder?.players?.[u.u]?.h?.at(-1);
            const rank = now && now[0] === ladder.tracking.last ? ` · ladder #${now[1]}` : '';
            li.append(b, elm('span', 'ddv-users__rec', ` ${u.wins}-${u.losses} with it (${ctx.fmt.pct(u.winPct ?? 0)})${rank}`));
            list.appendChild(li);
          }
          tuBody.appendChild(list);
          tuBody.appendChild(elm('div', 'ddv-note', `Ranked by win rate with it, weighted by games (low end of the 95% range); ${BEST_USER_MIN_GAMES}+ games. Click a name: look the player up.`));
        }
        content.appendChild(tuCard);
      }

      // mega usage
      if (!sd && hasMegaForm(dex, sp.base ?? key)) {
        const { card: megaCard, body: megaBody } = sectionCard('Mega usage');
        const kpi = elm('div', 'kpi');
        kpi.append(elm('span', 'kpi__label', `Holds ${dex.species[key]?.stone ? 'its' : "a"} Mega Stone`), elm('span', 'kpi__value', ctx.fmt.pct(det.megaPct)));
        megaBody.appendChild(kpi);
        content.appendChild(megaCard);
      }

      content.appendChild(buildSpreadExplorer(view, key, merged));

      // teammates
      const { card: tmCard, body: tmBody } = sectionCard('Teammates');
      const teammates = useLadder ? (ladderRow?.teammates || []).map((r) => ({ name: r.name, pct: r.pct })) : det.teammates.map((r) => ({ name: r.name, pct: r.pct }));
      if (!teammates.length) {
        emptyState(tmBody, 'No teammates recorded in view');
      } else {
        const grid = elm('div', 'sprite-grid');
        for (const t of teammates.slice(0, 12)) {
          const cell = elm('button', 'sprite-cell');
          cell.type = 'button';
          cell.appendChild(ctx.sprite(t.name, { size: 'sm', animated: view.state.anim }));
          cell.appendChild(elm('span', null, t.name));
          cell.appendChild(elm('span', 'ddv-note', ctx.fmt.pct(t.pct)));
          cell.addEventListener('click', (e) => ctx.chip('species', t.name, e));
          grid.appendChild(cell);
        }
        tmBody.appendChild(grid);
      }
      if (!(sd && !ladderRow)) content.appendChild(tmCard);

      // in-game ranked ladder (shown whenever it has this species, regardless of source)
      const season = rankedSeason(view.ranked, view.state.from, view.state.to);
      const rm = rankedMon(season, key, dex);
      if (rm) {
        const { card: rkCard, body: rkBody } = sectionCard('Ranked ladder (in-game)');
        const { name, mon } = rm;
        const rankTxt = mon.rank ? `in-game rank #${mon.rank}` : season.ranking ? 'not in the published ranking' : `ranking not published for finished season ${season.season}`;
        rkBody.appendChild(elm('div', 'ddv-note', `${rankedSource(season)} · ${name === key ? '' : `${name} (Megas are tracked as base + stone) · `}${rankTxt}. Shares are within this Pokémon's ranked sets; the game publishes no usage %.`));
        const sub = (label, tbl, onClick) => {
          rkBody.appendChild(elm('div', 'ddv-picker__label', label));
          barList(rkBody, rankedEntries(tbl), { onClick });
        };
        sub('Moves', mon.moves, (n, e) => ctx.chip('move', n, e));
        sub('Items', mon.items, (n, e) => ctx.chip('item', n, e));
        sub('Abilities', mon.abilities);
        sub('Natures', mon.natures);
        rkBody.appendChild(elm('div', 'ddv-picker__label', 'Teammates (rank order, no shares published)'));
        if (!mon.teammates.length) emptyState(rkBody, 'No ranked teammates listed');
        else {
          const grid = elm('div', 'sprite-grid');
          mon.teammates.forEach((t, i) => {
            const cell = elm('button', 'sprite-cell');
            cell.type = 'button';
            cell.appendChild(ctx.sprite(t, { size: 'sm', animated: view.state.anim }));
            cell.appendChild(elm('span', null, t));
            cell.appendChild(elm('span', 'ddv-note', `#${i + 1}`));
            cell.addEventListener('click', (e) => ctx.chip('species', t, e));
            grid.appendChild(cell);
          });
          rkBody.appendChild(grid);
        }
        const attr = elm('div', 'ddv-note');
        const a = document.createElement('a');
        a.href = RANKED_ATTRIBUTION.url; a.target = '_blank'; a.rel = 'noopener';
        a.textContent = RANKED_ATTRIBUTION.text;
        attr.appendChild(a);
        rkBody.appendChild(attr);
        content.appendChild(rkCard);
      }

      // checks & counters (ladder)
      const { card: ccCard, body: ccBody } = sectionCard('Checks & counters (ladder)');
      const counters = merged?.mons.find((m) => m.key === key)?.counters || [];
      if (!counters.length) {
        emptyState(ccBody, 'No ladder checks data');
      } else {
        const max = Math.max(...counters.map((c) => c.score), 0.0001);
        const list = elm('div', 'bar-list');
        for (const c of counters.slice(0, 12)) {
          list.appendChild(barRow(c.name, c.score, max, { valueText: `${(c.score * 100).toFixed(1)}% KO/switch`, title: `±${(c.dev * 100).toFixed(1)}%` }));
        }
        ccBody.appendChild(list);
      }
      if (!(sd && !ladderRow)) content.appendChild(ccCard);
    }

    el.addEventListener('deepdive:open', (e) => { isOpen = true; render(e.detail?.key); });
    el.addEventListener('deepdive:close', () => { isOpen = false; });

    return {
      update(view) {
        lastView = view;
        updatePickerList(view);
        if (isOpen && currentKey) render(currentKey);
      },
    };
  },
};
