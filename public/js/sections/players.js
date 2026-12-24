// players.js — Players & replays (Showdown formats only, v1.9.1).
// 1. Ladder top 100 from MetaLens' daily snapshots (showdown-ladder-<REG>.json), with peak Elo and best rank SINCE
//    TRACKING BEGAN (Showdown publishes current ratings only). A name opens the lookup.
// 2. Player lookup: live from Pokémon Showdown via ctx.lookupPlayer (profile + recent public replays).
// 3. Top-ladder replay stats from recent rated replays of the top players (showdown-replays-<REG>.json):
//    win rate (Wilson CI), how often each Pokémon is used in battle and leads, and the most common lead pairs.
import { aggregateReplays, toUserId, bestUsers, BEST_USER_MIN_GAMES } from '../lib/replays.js';
import { clickHint } from '../ui/meta.js';

const TOP_ROWS = 25;
const MIN_GAMES = 10;
const STATS_ROWS = 20;

function elm(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}
function card(title) {
  const c = elm('div', 'card');
  const head = elm('div', 'card__head');
  head.appendChild(elm('h3', null, title));
  const meta = elm('div', 'meta-line');
  head.appendChild(meta);
  const body = elm('div', 'card__body');
  c.append(head, body);
  return { c, meta, body };
}
function empty(parent, title, text) {
  const b = elm('div', 'empty-state');
  b.appendChild(elm('div', 'empty-state__title', title));
  if (text) b.appendChild(elm('div', null, text));
  parent.appendChild(b);
}
function table(headers) {
  const wrap = elm('div', 'table-wrap');
  const t = elm('table', 'data-table');
  const tr = elm('tr');
  for (const [h, cls] of headers) tr.appendChild(elm('th', cls || null, h));
  const thead = elm('thead');
  thead.appendChild(tr);
  const tbody = elm('tbody');
  t.append(thead, tbody);
  wrap.appendChild(t);
  return { wrap, tbody };
}
const td = (text, cls) => elm('td', cls || null, text);
// Tooltip for a peak: from MetaLens' daily snapshots, or recorded by hand (data-manual/, with its source).
function peakTip(kind, date, manual, player) {
  if (!manual) return `${kind} reached ${date} (MetaLens daily snapshot)`;
  const m = player?.manual?.find((x) => x.date === date);
  return `${kind} reached ${date}, recorded by hand${m?.source ? `: ${m.source}` : ' from the Showdown ladder'}`;
}
const replayUrl = (id) => `https://replay.pokemonshowdown.com/${id}`;

export default {
  id: 'players',
  title: 'Players & replays',
  mount(el, ctx) {
    el.classList.add('sb-grid');
    const lad = card('Ladder top 100');
    const look = card('Player lookup');
    const stats = card('Top-ladder replay stats');
    const leads = card('Most common leads (top ladder)');
    const best = card('Best user of each Pokémon');
    for (const x of [lad, look, best]) x.c.classList.add('sb-full');
    el.append(look.c, lad.c, best.c, stats.c, leads.c);
    // best-user map per replay sample (one pass, memoized per file)
    const bestCache = new WeakMap();
    const bestOf = (R) => { if (!R?.games) return new Map(); if (!bestCache.has(R)) bestCache.set(R, bestUsers(R.games)); return bestCache.get(R); };
    const SAMPLE_SRC = (R) => `Rated public replays of the top ${R.sample.players} · last ${R.sample.windowDays} days · shared games only · ${BEST_USER_MIN_GAMES}+ games`;

    // --- lookup form (built once) ---
    const form = elm('form', 'pl-form');
    const input = elm('input', 'pl-input');
    input.type = 'search';
    input.placeholder = 'Showdown username…';
    input.setAttribute('aria-label', 'Showdown username');
    input.autocomplete = 'off';
    input.maxLength = 18;
    const go = elm('button', 'lib-btn', 'Look up');
    go.type = 'submit';
    form.append(input, go);
    const lookOut = elm('div', 'pl-out');
    look.body.append(elm('p', 'click-hint', 'Ratings, record and recent public replays come live from Pokémon Showdown; peak Elo and best rank only from MetaLens’ daily top-500 snapshots.'), form, lookOut);

    let lastView = null;
    let showAll = false;
    let statsAll = false;
    let lookupSeq = 0;

    async function lookup(name) {
      const view = lastView;
      const id = toUserId(name);
      if (!id || !view) return;
      input.value = name;
      const seq = ++lookupSeq;
      lookOut.textContent = '';
      lookOut.appendChild(elm('p', 'pl-loading', `Looking up ${name} on Pokémon Showdown…`));
      look.c.scrollIntoView?.({ block: 'nearest' });
      let res;
      try { res = await ctx.lookupPlayer(id, view.regMeta?.format); } catch { res = null; }
      if (seq !== lookupSeq) return;
      lookOut.textContent = '';
      if (!res || (!res.profile && !res.replays.length)) { empty(lookOut, 'Player not found', `No Showdown user “${name}”, or Showdown could not be reached.`); return; }
      renderPlayer(res, view);
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); lookup(input.value.trim()); });
    // Another section (deep dive "Top users") asks for a player: look them up here and bring the card into view.
    document.addEventListener('metalens:player', (e) => {
      const name = String(e.detail?.name || '').slice(0, 30);
      if (!name) return;
      look.c.scrollIntoView({ block: 'start' });
      lookup(name);
    });

    function renderPlayer(res, view) {
      const fmt = view.regMeta?.format;
      const label = view.regMeta?.label || view.reg;
      const p = res.profile;
      const head = elm('div', 'pl-head');
      head.appendChild(elm('h4', 'pl-name', p?.username || res.id));
      const kpis = elm('div', 'pl-kpis');
      const kpi = (l, v, tip) => { const k = elm('div', 'kpi'); const lab = elm('span', 'kpi__label', l); if (tip) lab.dataset.tip = tip; k.append(lab, elm('span', 'kpi__value', v)); kpis.appendChild(k); };
      const r = p?.ratings?.[fmt];
      if (r) {
        kpi(`${label} Elo`, String(Math.round(r.elo)));
        kpi('GXE', r.gxe != null ? `${r.gxe}%` : '—', 'Glicko X-Act Estimate: the chance of beating a random ladder player.');
        kpi('Record', `${r.w}-${r.l}`);
      } else kpi(`${label} rating`, 'not rated');
      const tracked = view.players?.ladder?.players?.[res.id];
      const since = view.players?.ladder?.tracking?.since;
      if (tracked) {
        kpi('Peak Elo', `${tracked.peakElo}${tracked.peakEloManual ? '*' : ''}`, peakTip('Peak Elo', tracked.peakEloDate, tracked.peakEloManual, tracked));
        kpi('Best rank', `#${tracked.bestRank}${tracked.bestRankManual ? '*' : ''}`, peakTip('Best rank', tracked.bestRankDate, tracked.bestRankManual, tracked));
      }
      head.appendChild(kpis);
      lookOut.appendChild(head);
      if (tracked?.peakEloManual || tracked?.bestRankManual) lookOut.appendChild(elm('p', 'ddv-note', `* Recorded by hand from the Showdown ladder (${(tracked.manual || []).map((m) => `${m.date}: #${m.rank}, ${m.elo} Elo`).join('; ')}). Other peaks come from MetaLens' daily snapshots since ${since}.`));
      if (!tracked) lookOut.appendChild(elm('p', 'ddv-note', since ? `Not in the ${label} top 500 in any MetaLens snapshot since ${since}, so no peak is recorded.` : 'Peak tracking starts with the first daily snapshot.'));
      // Signature Pokémon: where this player is the best user in the top-ladder replay sample
      const sig = [...bestOf(view.players?.replays)].filter(([, r]) => r.u === res.id && r.winPct >= 0.5).sort((a, b) => b[1].games - a[1].games); // winning records only
      if (sig.length) {
        const line = elm('div', 'pl-sig');
        line.appendChild(elm('span', 'pl-sub', 'Best user of'));
        for (const [key, r] of sig.slice(0, 8)) {
          const b = elm('button', 'pl-mon');
          b.type = 'button';
          b.title = `Best ${key} user in the top-ladder replay sample: ${r.wins}-${r.losses} with it`;
          b.append(ctx.sprite(key, { size: 'sm' }), elm('span', null, key), elm('span', 'pl-mon__n', `${r.wins}-${r.losses}`));
          b.addEventListener('click', () => ctx.openDrawer(key));
          line.appendChild(b);
        }
        lookOut.appendChild(line);
      }

      // most used Pokémon in their recent public replays
      const mine = (g, i) => g.p[i].u === res.id;
      const games = res.games.filter((g) => g.p.some((s) => s.u === res.id));
      const agg = aggregateReplays(games, { side: mine });
      if (agg.mons.length) {
        lookOut.appendChild(elm('h5', 'pl-sub', `Most used in their last ${games.length} public replays`));
        const row = elm('div', 'pl-mons');
        for (const m of agg.mons.slice(0, 8)) {
          const b = elm('button', 'pl-mon');
          b.type = 'button';
          b.title = `${m.key}: ${m.games} games${m.winPct != null ? `, ${Math.round(m.winPct * 100)}% won` : ''}`;
          b.append(ctx.sprite(m.key, { size: 'sm' }), elm('span', null, m.key), elm('span', 'pl-mon__n', `${m.games}×`));
          b.addEventListener('click', () => ctx.openDrawer(m.key));
          row.appendChild(b);
        }
        lookOut.appendChild(row);
      }
      // recent replays
      lookOut.appendChild(replayBrowser(res, view, games));
    }

    // Every public replay of the player, page by page (Showdown serves 50 at a time): this format or all formats,
    // Load more / Load all (with progress, Stop and a cap). Results are known only for the parsed newest games.
    const MAX_PAGES = 40; // 2,000 replays; Showdown's own page lists the rest
    function replayBrowser(res, view, parsed) {
      const box = elm('div', 'pl-replays');
      const fmt = view.regMeta?.format;
      const label = view.regMeta?.label || view.reg;
      const byId = new Map(parsed.map((g) => [g.id, g]));
      const head = elm('div', 'pl-replays__head');
      head.appendChild(elm('h5', 'pl-sub', 'Public replays'));
      const seg = elm('div', 'segmented pl-scope');
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', 'Replays to list');
      const scopes = new Map();
      for (const [v, t] of [['format', label], ['all', 'All formats']]) {
        const b = elm('button', null, t);
        b.type = 'button';
        b.dataset.value = v;
        b.addEventListener('click', () => { if (scope !== v) { scope = v; reset(); } });
        seg.appendChild(b);
        scopes.set(v, b);
      }
      head.appendChild(seg);
      box.appendChild(head);
      box.appendChild(elm('p', 'ddv-note', 'A replay is public when either player chose to share it after the battle; unshared and private games never appear.'));
      const status = elm('p', 'pl-replays__status');
      const tableHost = elm('div');
      const actions = elm('div', 'pl-replays__actions');
      const more = elm('button', 'lib-btn', 'Load more');
      const all = elm('button', 'lib-btn', 'Load all');
      const stop = elm('button', 'lib-btn', 'Stop');
      for (const x of [more, all, stop]) x.type = 'button';
      const onSd = elm('a', 'lib-btn', 'See them on Showdown');
      onSd.href = `https://replay.pokemonshowdown.com/?user=${res.id}`;
      onSd.target = '_blank';
      onSd.rel = 'noopener';
      actions.append(more, all, stop, onSd);
      box.append(status, tableHost, actions);

      let scope = 'format';
      let rows = [];
      let before = null;
      let pages = 0;
      let token = 0;
      let busy = false;
      let failed = false; // the last request did not get through: never read that as "no replays"

      function paint() {
        for (const [v, b] of scopes) b.setAttribute('aria-pressed', String(v === scope));
        tableHost.textContent = '';
        const allFormats = scope === 'all';
        if (!rows.length && failed) empty(tableHost, 'Could not reach Pokémon Showdown', 'Check your connection, then press Try again.');
        else if (!rows.length && !busy) {
          empty(tableHost, allFormats ? 'No public replays' : `No public ${label} replays`, allFormats ? null : 'Try All formats.');
        } else {
          const cols = [['Date'], ...(allFormats ? [['Format']] : []), ['Opponent'], ['Rating', 'num'], ['Result'], ['Replay']];
          const { wrap, tbody } = table(cols);
          for (const rp of rows) {
            const g = byId.get(rp.id);
            const side = g ? g.p.findIndex((x) => x.u === res.id) : -1;
            const opp = (rp.players || []).find((n) => toUserId(n) !== res.id) || '—';
            const result = !g || side < 0 ? '—' : g.w == null ? 'no result' : g.w === side ? 'Won' : 'Lost';
            const tr = elm('tr');
            const a = elm('a', null, 'Watch');
            a.href = replayUrl(rp.id);
            a.target = '_blank';
            a.rel = 'noopener';
            const tdA = td('');
            tdA.appendChild(a);
            tr.append(td(new Date(rp.uploadtime * 1000).toISOString().slice(0, 10)), ...(allFormats ? [td(String(rp.format || '').replace(/^\[Gen 9\] /, ''))] : []),
              td(opp), td(rp.rating ? String(rp.rating) : 'unrated', 'num'),
              td(result, result === 'Won' ? 'pl-win' : result === 'Lost' ? 'pl-loss' : null), tdA);
            tbody.appendChild(tr);
          }
          tableHost.appendChild(wrap);
        }
        const capped = pages >= MAX_PAGES && before != null;
        status.textContent = busy ? `Loading… ${rows.length} so far`
          : failed ? (rows.length ? `Could not reach Pokémon Showdown. Showing the ${rows.length} loaded before that.` : '')
          : `Showing ${rows.length} public replay${rows.length === 1 ? '' : 's'}${allFormats ? ' in every format' : ` in ${label}`}${before == null ? ' (all of them)' : capped ? ` (MetaLens stops at ${MAX_PAGES * 50}; the rest are on Showdown)` : ''}.`
          + (parsed.length ? ` Results are shown for the newest ${parsed.length} in ${label}.` : '');
        more.textContent = failed ? 'Try again' : 'Load more';
        more.hidden = busy || (before == null && !failed) || capped;
        all.hidden = busy || before == null || capped;
        stop.hidden = !busy;
      }

      async function page(t) {
        const p = await ctx.listReplays(res.id, { format: scope === 'all' ? null : fmt, before });
        if (t !== token) return false;
        rows = rows.concat(p.rows.filter((r) => !rows.some((x) => x.id === r.id)));
        before = p.before;
        pages++;
        return true;
      }
      async function load(untilDone) {
        const t = token;
        busy = true;
        failed = false;
        paint();
        try {
          do { if (!(await page(t))) return; if (untilDone) paint(); } while (untilDone && before != null && pages < MAX_PAGES && t === token);
        } catch { if (t === token) failed = true; }
        if (t !== token) return;
        busy = false;
        paint();
      }
      function reset() { token++; rows = []; before = null; pages = 0; busy = false; failed = false; load(false); }
      more.addEventListener('click', () => load(false));
      all.addEventListener('click', () => load(true));
      stop.addEventListener('click', () => { token++; busy = false; paint(); });
      reset();
      return box;
    }

    function renderLadder(view) {
      lad.body.textContent = '';
      const L = view.players?.ladder;
      if (!L?.top?.length) {
        ctx.meta(lad.meta, { source: 'Pokémon Showdown ladder' });
        empty(lad.body, 'No ladder snapshot yet', 'The daily Showdown snapshot has not run for this format yet.');
        return;
      }
      ctx.meta(lad.meta, { source: `Pokémon Showdown ladder · ${L.tracking.last} · peaks tracked since ${L.tracking.since} (${L.tracking.snapshots} daily snapshot${L.tracking.snapshots === 1 ? '' : 's'})`, n: L.top.length, unit: 'players' });
      lad.body.appendChild(clickHint('Click a name: look the player up. Peak Elo and best rank are the highest seen in MetaLens’ daily top-500 snapshots, not all-time; * = recorded by hand from the Showdown ladder (hover for the source).', { auto: false }));
      const { wrap, tbody } = table([['#', 'num'], ['Player'], ['Elo', 'num'], ['GXE', 'num'], ['W-L', 'num'], ['Peak Elo', 'num'], ['Best rank', 'num']]);
      for (const r of showAll ? L.top : L.top.slice(0, TOP_ROWS)) {
        const tr = elm('tr');
        const name = elm('button', 'pl-link', r.name);
        name.type = 'button';
        name.addEventListener('click', () => lookup(r.name));
        const tdN = td('');
        tdN.appendChild(name);
        const pl = L.players?.[r.userid];
        const peak = td(`${r.peakElo}${r.peakEloManual ? '*' : ''}`, 'num');
        peak.dataset.tip = peakTip('Peak Elo', r.peakEloDate, r.peakEloManual, pl);
        const best = td(`#${r.bestRank}${r.bestRankManual ? '*' : ''}`, 'num');
        best.dataset.tip = peakTip('Best rank', r.bestRankDate, r.bestRankManual, pl);
        tr.append(td(String(r.rank), 'num'), tdN, td(String(r.elo), 'num'), td(`${r.gxe}%`, 'num'), td(`${r.w}-${r.l}`, 'num'), peak, best);
        tbody.appendChild(tr);
      }
      lad.body.appendChild(wrap);
      if (L.top.length > TOP_ROWS) {
        const more = elm('button', 'lib-btn smp-more', showAll ? 'Show top 25' : `Show all ${L.top.length}`);
        more.type = 'button';
        more.addEventListener('click', () => { showAll = !showAll; renderLadder(view); });
        lad.body.appendChild(more);
      }
    }

    function renderStats(view) {
      stats.body.textContent = '';
      leads.body.textContent = '';
      const R = view.players?.replays;
      const games = R?.games || [];
      if (!games.length) {
        for (const x of [stats, leads]) { ctx.meta(x.meta, { source: 'Showdown replays' }); empty(x.body, 'No replay sample yet', 'The daily Showdown snapshot has not collected replays for this format yet.'); }
        return;
      }
      const src = `Rated public replays of the top ${R.sample.players} · last ${R.sample.windowDays} days · shared games only`;
      const agg = aggregateReplays(games);
      ctx.meta(stats.meta, { source: src, n: games.length, unit: 'games' });
      ctx.meta(leads.meta, { source: src, n: games.length, unit: 'games' });
      const test = view.speciesFilter?.test;
      const rows = agg.mons.filter((m) => m.games >= MIN_GAMES && (!test || test(m.key)));
      stats.body.appendChild(clickHint(`Per Pokémon in a player’s six (as shown before the battle): win rate with its 95% range, how often it was sent out and how often it led. Pokémon in ${MIN_GAMES}+ games. Click a row: details.`, { auto: false }));
      if (!rows.length) empty(stats.body, 'No Pokémon in enough games', `None of the Pokémon in your filters appears in ${MIN_GAMES}+ sampled games.`);
      else {
        const { wrap, tbody } = table([['Pokémon'], ['Games', 'num'], ['Win %', 'num'], ['Used', 'num'], ['Led', 'num']]);
        for (const m of statsAll ? rows : rows.slice(0, STATS_ROWS)) {
          const tr = elm('tr');
          tr.tabIndex = 0;
          tr.classList.add('is-clickable');
          tr.addEventListener('click', () => ctx.openDrawer(m.key));
          const name = td('');
          name.append(ctx.sprite(m.key, { size: 'xs' }), ` ${m.key}`);
          const win = td(m.winPct == null ? '—' : ctx.fmt.pct(m.winPct), 'num');
          if (m.ci) win.dataset.tip = `95% range ${ctx.fmt.pct(m.ci[0])}–${ctx.fmt.pct(m.ci[1])} (${m.wins}-${m.losses})`;
          tr.append(name, td(ctx.fmt.n(m.games), 'num'), win, td(ctx.fmt.pct(m.broughtPct), 'num'), td(ctx.fmt.pct(m.ledPct), 'num'));
          tbody.appendChild(tr);
        }
        stats.body.appendChild(wrap);
        if (rows.length > STATS_ROWS) {
          const more = elm('button', 'lib-btn smp-more', statsAll ? `Show top ${STATS_ROWS}` : `Show all ${rows.length}`);
          more.type = 'button';
          more.addEventListener('click', () => { statsAll = !statsAll; renderStats(view); });
          stats.body.appendChild(more);
        }
      }
      const lrows = agg.leads.filter((l) => l.games >= 3).slice(0, 12);
      if (!lrows.length) empty(leads.body, 'No lead seen 3+ times');
      else {
        const { wrap, tbody } = table([['Lead'], ['Games', 'num'], ['Win %', 'num']]);
        for (const l of lrows) {
          const tr = elm('tr');
          const name = td('');
          for (const k of l.pair.split(' + ')) name.append(ctx.sprite(k, { size: 'xs' }));
          name.append(` ${l.pair}`);
          tr.append(name, td(ctx.fmt.n(l.games), 'num'), td(l.winPct == null ? '—' : ctx.fmt.pct(l.winPct), 'num'));
          tbody.appendChild(tr);
        }
        leads.body.appendChild(wrap);
      }
    }

    // --- best user of each Pokémon ---
    const bestSearch = elm('input', 'pl-best-search');
    bestSearch.type = 'search';
    bestSearch.placeholder = 'Find a Pokémon…';
    bestSearch.setAttribute('aria-label', 'Find a Pokémon in the best-user table');
    let bestAll = false;
    bestSearch.addEventListener('input', () => { if (lastView) renderBest(lastView); });
    function renderBest(view) {
      for (const n of [...best.body.childNodes]) if (n !== bestSearch) n.remove();
      const R = view.players?.replays;
      if (!R?.games?.length) { ctx.meta(best.meta, { source: 'Showdown replays' }); empty(best.body, 'No replay sample yet'); return; }
      ctx.meta(best.meta, { source: SAMPLE_SRC(R), n: R.games.length, unit: 'games' });
      if (!best.body.contains(bestSearch)) best.body.appendChild(bestSearch);
      best.body.insertBefore(clickHint(`Who wins most with each Pokémon: the player with the best win rate with it, weighted by how often they used it (low end of the 95% range), among players with ${BEST_USER_MIN_GAMES}+ games with it. Click a player: look them up; a Pokémon: details.`, { auto: false }), bestSearch);
      const map = bestOf(R);
      const used = new Map(aggregateReplays(R.games).mons.map((m) => [m.key, m.games]));
      const test = view.speciesFilter?.test;
      const q = toUserId(bestSearch.value);
      const rows = [...map].filter(([k]) => (!test || test(k)) && (!q || toUserId(k).includes(q)))
        .sort((a, b) => (used.get(b[0]) || 0) - (used.get(a[0]) || 0) || a[0].localeCompare(b[0]));
      if (!rows.length) { empty(best.body, 'No Pokémon with a qualifying user', q ? 'Try another name.' : `No player has ${BEST_USER_MIN_GAMES}+ sampled games with the Pokémon in your filters.`); return; }
      const ladder = view.players?.ladder;
      const { wrap, tbody } = table([['Pokémon'], ['Best user'], ['Record with it', 'num'], ['Win %', 'num'], ['Ladder rank', 'num']]);
      for (const [key, r] of bestAll ? rows : rows.slice(0, 40)) {
        const tr = elm('tr');
        const mon = elm('button', 'pl-link pl-best-mon');
        mon.type = 'button';
        mon.append(ctx.sprite(key, { size: 'xs' }), ` ${key}`);
        mon.addEventListener('click', () => ctx.openDrawer(key));
        const tdM = td('');
        tdM.appendChild(mon);
        const who = elm('button', 'pl-link', ladder?.players?.[r.u]?.name || r.name); // the ladder's spelling when known
        who.type = 'button';
        who.addEventListener('click', () => { look.c.scrollIntoView({ block: 'start' }); lookup(who.textContent); });
        const tdU = td('');
        tdU.appendChild(who);
        const p = ladder?.players?.[r.u];
        const now = p?.h?.at(-1);
        const rank = now && now[0] === ladder.tracking.last ? `#${now[1]} (${now[2]})` : '—';
        const rk = td(rank, 'num');
        if (rank === '—') rk.dataset.tip = 'Not in today’s top 500';
        tr.append(tdM, tdU, td(`${r.wins}-${r.losses}`, 'num'), td(r.winPct == null ? '—' : ctx.fmt.pct(r.winPct), 'num'), rk);
        tbody.appendChild(tr);
      }
      best.body.appendChild(wrap);
      if (rows.length > 40) {
        const more = elm('button', 'lib-btn smp-more', bestAll ? 'Show 40' : `Show all ${rows.length}`);
        more.type = 'button';
        more.addEventListener('click', () => { bestAll = !bestAll; renderBest(view); });
        best.body.appendChild(more);
      }
    }

    return {
      update(view) {
        const changed = lastView?.reg !== view.reg;
        lastView = view;
        if (changed) { lookOut.textContent = ''; showAll = false; bestAll = false; bestSearch.value = ''; }
        renderLadder(view);
        renderBest(view);
        renderStats(view);
      },
      highlight() {},
    };
  },
};
