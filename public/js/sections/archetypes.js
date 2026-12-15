// Archetypes section: archetype split, weekly archetype-share trend, archetype-vs-archetype win-rate heatmap
// (real match results only), and a classification disclosure. A local toggle picks how teams count:
// "All matches" (default; a team counts under every archetype it matches, shown as bars of "share of teams
// matching", which can sum past 100%) or "Primary only" (one archetype per team, the donut).
import { archetypeSplit, archetypeMatrix, atMinN, weekly } from '../lib/aggregate.js';
import { ALL_ARCHETYPES, archetypeLabelOf } from '../lib/site-archetypes.js';
import { RANKED_NA, rankedSource, clickHint } from '../ui/meta.js';
import { esc } from '../lib/html.js';

function card(title) {
  const el = document.createElement('div');
  el.className = 'card';
  const head = document.createElement('div');
  head.className = 'card__head';
  const h3 = document.createElement('h3');
  h3.textContent = title;
  const meta = document.createElement('div');
  meta.className = 'meta-line';
  head.append(h3, meta);
  const body = document.createElement('div');
  body.className = 'card__body';
  el.append(head, body);
  return { el, body, meta };
}

function emptyState(msg, title = 'No teams in view') {
  const div = document.createElement('div');
  div.className = 'empty-state';
  const t = document.createElement('div');
  t.className = 'empty-state__title';
  t.textContent = title;
  const p = document.createElement('div');
  p.textContent = msg;
  div.append(t, p);
  return div;
}

// Colour follows the archetype, never its rank in the current view: the named archetypes
// are ranked once per regulation (all its teams, no filters); the top 8 take the validated
// series colours in order, the rest and "Other" a neutral grey. Donut, table swatches and
// trend lines share this map, so a filter never repaints an archetype.
const TREND_TOP = 6;
const colorMaps = new WeakMap();
function archetypeColors(regTeams, theme) {
  let order = colorMaps.get(regTeams);
  if (!order) {
    order = archetypeSplit(regTeams).map((r) => r.id).filter((id) => id !== 'other');
    colorMaps.set(regTeams, order);
  }
  return (id) => {
    const i = order.indexOf(id);
    return i >= 0 && i < theme.series.length ? theme.series[i] : theme.muted;
  };
}

const labelOf = archetypeLabelOf;

// Short forms for the heatmap's own axes only — tooltips, the legend table
// and the donut always use the full labelOf() name. Without this, long
// labels like "Psychic Terrain Trick Room" get clipped against the grid.
const SHORT_AXIS = {
  'sala-fakeout': 'Mence+FO',
  'psy-tr': 'Psychic TR',
  commander: 'Dozo+Tatsu',
};
function axisLabelOf(id) {
  return SHORT_AXIS[id] || labelOf(id);
}

// Luminance-aware cell text: compute the *actual* rendered background colour
// at this cell (interpolated across the diverging ramp, the same way
// ECharts' visualMap does it) and pick ink/white off its real luminance,
// plus a thin halo of the opposite so text stays legible even near the
// ramp's pale middle where a hard norm<0.25/>0.75 cutoff washes out.
function hexToRgb(hex) {
  const m = hex.replace('#', '');
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}
function mixRgb(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
function relLuminance([r, g, b]) {
  const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function divergingColorAt(div, norm) {
  const stops = [div.neg2, div.neg1, div.mid, div.pos1, div.pos2].map(hexToRgb);
  const t = Math.min(1, Math.max(0, norm)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  return mixRgb(stops[i], stops[i + 1], t - i);
}
function cellLabelStyle(div, norm) {
  const dark = relLuminance(divergingColorAt(div, norm)) > 0.45;
  return dark ? { fill: '#141008', halo: 'rgba(255,255,255,.85)' } : { fill: '#fbf8f0', halo: 'rgba(0,0,0,.55)' };
}

// aggregate.js#archetypeMatrix only records the "a" side of each match into
// cell (ia|ib); it never mirrors the same match into (ib|ia) from b's
// perspective. For a true row-vs-col win-rate matrix every match must count
// once from each side. Local workaround (reported, not editing the lib).
function fullMatrix(mat) {
  const m = new Map();
  const add = (row, col, w, l, n) => {
    const k = `${row}|${col}`;
    const c = m.get(k) || { w: 0, l: 0, n: 0 };
    c.w += w; c.l += l; c.n += n;
    m.set(k, c);
  };
  for (const c of mat.cells) {
    add(c.a, c.b, c.w, c.l, c.n);
    add(c.b, c.a, c.l, c.w, c.n);
  }
  return m;
}

export default {
  id: 'archetypes',
  title: 'Archetypes',
  mount(el, ctx) {
    el.classList.add('sb-grid');

    const donut = card('Archetype split');
    const trend = card('Archetype share by week');
    const heat = card('Archetype matchup win rate');
    const disc = card('How archetypes are classified');
    for (const c of [donut, trend, heat, disc]) c.el.classList.add('sb-full');

    let api = null;
    // --- counting mode (local to this section, not in the URL) ---------------
    let mode = 'all';
    const modeSeg = document.createElement('div');
    modeSeg.className = 'segmented arch-mode';
    modeSeg.setAttribute('role', 'radiogroup');
    modeSeg.setAttribute('aria-label', 'Count teams under');
    const modeBtns = new Map();
    for (const [value, label, tip] of [
      ['all', 'All matches', 'A team counts under every archetype it matches (a Tailwind Sun team counts for both).'],
      ['primary', 'Primary only', 'A team counts once, under its first matching archetype.'],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.value = value;
      b.setAttribute('data-tip', tip);
      b.addEventListener('click', () => { if (mode !== value) { mode = value; if (lastView) api.update(lastView); } });
      modeSeg.appendChild(b);
      modeBtns.set(value, b);
    }
    donut.el.querySelector('.card__head').insertBefore(modeSeg, donut.meta);
    el.append(donut.el, trend.el, heat.el, disc.el);

    // --- weekly share trend ------------------------------------------------
    const trendChartEl = document.createElement('div');
    trendChartEl.className = 'sb-chart';
    const trendEmptyEl = document.createElement('div');
    const trendHint = clickHint('');
    trend.body.append(trendHint, trendChartEl, trendEmptyEl);
    const trendChart = ctx.echarts.init(trendChartEl);
    new ResizeObserver(() => trendChart.resize()).observe(trendChartEl);
    let trendIds = [];
    trendChart.on('click', (p) => { const id = trendIds[p.seriesIndex]; if (id) ctx.chip('archetype', id, p.event?.event); });

    // --- static disclosure -------------------------------------------------
    const discWrap = document.createElement('div');
    discWrap.className = 'sb-disclosure';
    for (const a of ALL_ARCHETYPES) {
      const d = document.createElement('details');
      const s = document.createElement('summary');
      s.textContent = a.label;
      const p = document.createElement('p');
      p.textContent = a.desc;
      d.append(s, p);
      discWrap.appendChild(d);
    }
    {
      const d = document.createElement('details');
      const s = document.createElement('summary');
      s.textContent = 'Other';
      const p = document.createElement('p');
      p.textContent = 'None of the rules above matched this team.';
      d.append(s, p);
      discWrap.appendChild(d);
    }
    disc.body.appendChild(discWrap);

    // --- donut + legend side by side (falls back to stacked on narrow screens) ---
    const donutRow = document.createElement('div');
    donutRow.className = 'sb-split';
    const donutHint = clickHint('');
    donut.body.append(donutHint, donutRow);

    const donutChartEl = document.createElement('div');
    donutChartEl.className = 'sb-chart';
    donutRow.appendChild(donutChartEl);
    const donutChart = ctx.echarts.init(donutChartEl);
    new ResizeObserver(() => donutChart.resize()).observe(donutChartEl);

    const listWrap = document.createElement('div');
    listWrap.className = 'table-wrap';
    const table = document.createElement('table');
    table.className = 'data-table';
    table.innerHTML = '<thead><tr><th>Archetype</th><th>n</th><th class="arch-share-h">Share</th><th>Win %</th></tr></thead><tbody></tbody>';
    listWrap.appendChild(table);
    donutRow.appendChild(listWrap);

    // --- heatmap ---------------------------------------------------------
    const heatChartEl = document.createElement('div');
    heatChartEl.className = 'sb-chart sb-chart--tall';
    const heatEmptyEl = document.createElement('div');
    const heatHint = clickHint('');
    heat.body.append(heatHint, heatChartEl, heatEmptyEl);
    const heatChart = ctx.echarts.init(heatChartEl);
    new ResizeObserver(() => heatChart.resize()).observe(heatChartEl);

    let lastSplit = [];
    let lastIds = [];

    function renderDonut(theme) {
      donutChartEl.style.display = lastSplit.length ? '' : 'none';
      if (!lastSplit.length) return;
      if (mode === 'all') { renderBars(theme); return; }
      donutChart.setOption({
        color: theme.series,
        tooltip: {
          trigger: 'item',
          backgroundColor: theme.tooltipBg, borderColor: theme.border,
          textStyle: { color: theme.ink, fontFamily: theme.fontFamily },
          formatter: (p) => {
            const r = lastSplit[p.dataIndex];
            const win = r.winPct != null ? `${(r.winPct * 100).toFixed(1)}%` : '—';
            return `<b>${esc(labelOf(r.id))}</b><br/>n=${r.n} (${(r.pct * 100).toFixed(1)}%)<br/>win rate ${win}`;
          },
        },
        series: [{
          type: 'pie', radius: ['40%', '70%'], avoidLabelOverlap: true,
          itemStyle: { borderColor: theme.surface, borderWidth: 2 },
          // Outer slice labels truncate on narrow slices ("San...", "0...");
          // the legend table beside the donut already lists every archetype
          // with its full name, n, share and win rate, so drop the labels
          // here and keep only the tooltip.
          label: { show: false },
          labelLine: { show: false },
          data: lastSplit.map((r) => ({ name: labelOf(r.id), value: r.n, archId: r.id, itemStyle: { color: colorOf(r.id) } })),
        }],
      }, true);
    }

    // Multi-label shares don't sum to 100%, so "All matches" draws bars, not a pie.
    function renderBars(theme) {
      donutChart.setOption({
        tooltip: {
          trigger: 'item',
          backgroundColor: theme.tooltipBg, borderColor: theme.border,
          textStyle: { color: theme.ink, fontFamily: theme.fontFamily },
          formatter: (p) => {
            const r = lastSplit[p.dataIndex];
            if (!r) return '';
            const win = r.winPct != null ? `${(r.winPct * 100).toFixed(1)}%` : '—';
            return `<b>${esc(labelOf(r.id))}</b><br/>${(r.pct * 100).toFixed(1)}% of teams match (n=${r.n})<br/>win rate ${win}`;
          },
        },
        grid: { left: 8, right: 44, top: 6, bottom: 6, containLabel: true },
        xAxis: { type: 'value', max: (v) => Math.min(100, Math.ceil(v.max / 10) * 10), axisLabel: { color: theme.muted, fontFamily: theme.fontFamily, formatter: (v) => `${v}%` }, splitLine: { lineStyle: { color: theme.grid } } },
        yAxis: { type: 'category', inverse: true, data: lastSplit.map((r) => axisLabelOf(r.id)), axisLabel: { color: theme.inkSecondary, fontFamily: theme.fontFamily }, axisLine: { lineStyle: { color: theme.axis } } },
        series: [{
          type: 'bar', barMaxWidth: 18,
          label: { show: true, position: 'right', color: theme.muted, fontFamily: theme.fontFamily, fontSize: 11, formatter: (p) => ctx.fmt.pct(p.value / 100) },
          data: lastSplit.map((r) => ({ name: labelOf(r.id), value: +(r.pct * 100).toFixed(2), archId: r.id, itemStyle: { color: colorOf(r.id) } })),
        }],
      }, true);
    }

    function renderList() {
      const tbody = table.querySelector('tbody');
      tbody.textContent = '';
      for (const r of lastSplit) {
        const tr = document.createElement('tr');
        const tdName = document.createElement('td');
        const sw = document.createElement('span');
        sw.className = 'chip__swatch arch-swatch';
        sw.style.background = colorOf(r.id);
        tdName.append(sw, labelOf(r.id));
        const tdN = document.createElement('td');
        tdN.className = 'num';
        tdN.textContent = ctx.fmt.n(r.n);
        const tdPct = document.createElement('td');
        tdPct.className = 'num';
        tdPct.textContent = ctx.fmt.pct(r.pct);
        const tdWin = document.createElement('td');
        tdWin.className = 'num';
        tdWin.textContent = r.winPct != null ? ctx.fmt.pct(r.winPct) : '—';
        tr.append(tdName, tdN, tdPct, tdWin);
        tr.tabIndex = 0;
        tr.addEventListener('click', (e) => ctx.chip('archetype', r.id, e));
        tbody.appendChild(tr);
      }
    }

    function renderHeatmap(view, theme) {
      const mat = archetypeMatrix(view.teams, view.matches, view.base, { mode });
      if (!mat) {
        heatChartEl.style.display = 'none';
        heatEmptyEl.textContent = '';
        heatEmptyEl.appendChild(emptyState('None of the teams in view has a recorded match result.', 'No match results'));
        lastIds = [];
        return;
      }
      heatChartEl.style.display = '';
      heatEmptyEl.textContent = '';
      const full = fullMatrix(mat);
      const order = new Map(lastSplit.map((r, i) => [r.id, i]));
      const ids = mat.ids.slice().sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999));
      lastIds = ids;
      const div = theme.diverging;
      const good = [];
      const bad = [];
      for (let r = 0; r < ids.length; r++) {
        for (let c = 0; c < ids.length; c++) {
          const cell = full.get(`${ids[r]}|${ids[c]}`);
          const n = cell?.n || 0;
          const games = cell ? cell.w + cell.l : 0;
          if (n >= 10 && games > 0) {
            const val = +(cell.w / games * 100).toFixed(1);
            // Per-item static label colour, NOT a series-level label.color
            // callback: this vendored ECharts silently drops the label for
            // most points when label.color is a function on a heatmap
            // series (confirmed by direct canvas pixel sampling — verified
            // present in getOption() but never painted). A plain per-item
            // override renders reliably.
            const style = cellLabelStyle(div, val / 100);
            good.push({ value: [c, r, val, n], label: { color: style.fill, textBorderColor: style.halo } });
          } else {
            bad.push({ value: [c, r, null, n] });
          }
        }
      }
      const labels = ids.map(labelOf);
      const shortLabels = ids.map(axisLabelOf);
      // A narrow (mobile) container can't fit 10 rotated text columns plus
      // in-cell percentages without them running together — shrink the
      // grid margin/font and drop in-cell numbers (still on the tooltip).
      const narrow = heatChartEl.clientWidth > 0 && heatChartEl.clientWidth < 640;
      heatChart.setOption({
        tooltip: {
          backgroundColor: theme.tooltipBg, borderColor: theme.border,
          textStyle: { color: theme.ink, fontFamily: theme.fontFamily },
          formatter: (p) => {
            const [c, r, val, n] = p.data.value;
            const row = esc(labels[r]); const col = esc(labels[c]);
            if (val == null) return `<b>${row}</b> vs <b>${col}</b><br/>insufficient data (n=${n})`;
            return `<b>${row}</b> vs <b>${col}</b><br/>${row} wins ${val}% (n=${n}${mode === 'all' ? ' match-ups; a match counts for every archetype pair the two teams match' : ''})`;
          },
        },
        grid: { left: narrow ? 74 : 130, right: 20, top: 10, bottom: narrow ? 60 : 80, containLabel: false },
        xAxis: { type: 'category', data: shortLabels, axisLabel: { color: theme.muted, fontFamily: theme.fontFamily, rotate: 35, interval: 0, fontSize: narrow ? 9 : 11 }, axisLine: { lineStyle: { color: theme.axis } }, splitArea: { show: false } },
        yAxis: { type: 'category', data: shortLabels, axisLabel: { color: theme.muted, fontFamily: theme.fontFamily, fontSize: narrow ? 9 : 11 }, axisLine: { lineStyle: { color: theme.axis } }, splitArea: { show: false } },
        visualMap: {
          // dimension must be explicit: this ECharts build doesn't auto-pick
          // the value dim (index 2) for heatmap series, and silently paints
          // every cell the same fallback color without it. Reported upstream.
          min: 0, max: 100, dimension: 2, seriesIndex: 0, show: true, calculable: false,
          orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 80,
          text: ['row wins more', 'col wins more'],
          textStyle: { color: theme.muted, fontFamily: theme.fontFamily, fontSize: 10 },
          inRange: { color: [div.neg2, div.neg1, div.mid, div.pos1, div.pos2] },
        },
        series: [
          {
            type: 'heatmap', data: good,
            label: {
              show: !narrow, formatter: (p) => `${p.data.value[2].toFixed(0)}%`,
              textBorderWidth: 1.2,
              // See above: label font is bold/blocky and legible at small
              // sizes (VT323, the retro body font, is too thin at 11px).
              fontFamily: theme.labelFontFamily, fontSize: 11, fontWeight: 700,
            },
            itemStyle: { borderColor: theme.surface, borderWidth: 2 },
            emphasis: { itemStyle: { borderColor: theme.ink, borderWidth: 2 } },
          },
          {
            type: 'heatmap', data: bad,
            label: { show: false },
            itemStyle: { color: theme.grid, borderColor: theme.surface, borderWidth: 2 },
          },
        ],
      }, true);
    }

    // With an archetype chip the view holds only that archetype (a flat 100% line), so the
    // trend shows the whole field instead, always including the chosen archetype(s).
    function renderTrend(view, theme) {
      const picked = view.state.chips.filter((c) => c.kind === 'archetype' && !c.neg).map((c) => c.value);
      const teams = picked.length ? view.base : view.teams;
      const ranked = archetypeSplit(teams, { mode }).map((r) => r.id);
      trendIds = [...new Set([...picked, ...ranked])].slice(0, Math.max(TREND_TOP, picked.length));
      const wk = weekly(teams, trendIds, mode === 'all' ? (t, id) => t.arch.includes(id) : (t, id) => t.arch[0] === id);
      ctx.meta(trend.meta, { source: picked.length ? 'Tournaments · whole field, chosen archetype highlighted' : 'Tournaments', n: teams.length, unit: 'teams' });
      trendEmptyEl.textContent = '';
      if (wk.weeks.length < 2) {
        trendChartEl.style.display = 'none';
        trendEmptyEl.appendChild(wk.weeks.length === 1
          ? emptyState('The current filters cover one full week; a trend line needs two.', 'One week of data')
          : emptyState('No week in the current filters has enough teams to plot.', 'No full week'));
        return;
      }
      trendChartEl.style.display = '';
      const pct = (v) => `${(v * 100).toFixed(1)}%`;
      trendChart.setOption({
        tooltip: {
          trigger: 'axis',
          backgroundColor: theme.tooltipBg, borderColor: theme.border, textStyle: { color: theme.ink, fontFamily: theme.fontFamily },
          valueFormatter: (v) => (typeof v === 'number' ? pct(v) : '—'),
        },
        // Six names wrap to 2-3 rows (paging would hide lines); the plot starts below them.
        legend: { top: 0, itemGap: 14, textStyle: { color: theme.inkSecondary, fontFamily: theme.fontFamily } },
        grid: { left: 46, right: 20, top: trendChartEl.clientWidth < 560 ? 92 : 58, bottom: 30 },
        xAxis: { type: 'category', data: wk.weeks, axisLine: { lineStyle: { color: theme.axis } }, axisLabel: { color: theme.muted, fontFamily: theme.fontFamily } },
        yAxis: { type: 'value', axisLabel: { color: theme.muted, fontFamily: theme.fontFamily, formatter: (v) => `${Math.round(v * 100)}%` }, axisLine: { lineStyle: { color: theme.axis } }, splitLine: { lineStyle: { color: theme.grid } } },
        series: trendIds.map((id) => ({
          name: labelOf(id), type: 'line', data: wk.series[id], showSymbol: true, symbolSize: 8,
          // Archetypes past the 8 series colours share the grey with Other: dashed tells them apart.
          lineStyle: { width: picked.length && !picked.includes(id) ? 1.5 : 2, opacity: picked.length && !picked.includes(id) ? 0.45 : 1,
            type: id !== 'other' && colorOf(id) === theme.muted ? 'dashed' : 'solid' },
          itemStyle: { color: colorOf(id), borderColor: theme.surface, borderWidth: 2 },
          emphasis: { focus: 'series' },
        })),
      }, true);
    }

    let colorOf = () => '';
    const setHint = (el, text) => { el.textContent = text; };
    function paintMode() {
      for (const [v, b] of modeBtns) b.setAttribute('aria-pressed', String(v === mode));
      const all = mode === 'all';
      setHint(donutHint, all
        ? 'Share of teams matching each archetype; a team can match several, so shares add up past 100%. Click a bar or row: show only teams that match it. Shift-click to exclude.'
        : 'Teams grouped by primary archetype (one per team). Click a slice or row: show only teams that match that archetype. Shift-click to exclude.');
      setHint(trendHint, `Share of teams ${all ? 'matching each archetype' : 'by primary archetype'}, per week (top ${TREND_TOP}). Click a line: show only teams that match it. Shift-click to exclude.`);
      setHint(heatHint, `Row archetype’s win rate against each column${all ? ' (every archetype each team matches)' : ' (primary archetypes)'}. Click a cell: show only teams that match the row archetype.`);
      table.querySelector('.arch-share-h').textContent = all ? 'Teams matching' : 'Share';
    }

    function rerender(view) {
      const theme = ctx.chartTheme();
      paintMode();
      colorOf = archetypeColors(view.regTeams, theme);
      renderDonut(theme);
      renderList();
      renderTrend(view, theme);
      renderHeatmap(view, theme);
    }

    let lastView = null;
    ctx.onTheme(() => { if (lastView) rerender(lastView); });

    donutChart.on('click', (p) => {
      const r = lastSplit[p.dataIndex];
      if (r) ctx.chip('archetype', r.id, p.event?.event);
    });
    heatChart.on('click', (p) => {
      if (p.seriesIndex == null || !p.data) return;
      const rowId = lastIds[p.data.value[1]];
      if (rowId) ctx.chip('archetype', rowId, p.event?.event);
    });

    api = {
      update(view) {
        lastView = view;
        if (view.state.source !== 'tournaments') {
          const ranked = view.state.source === 'ranked';
          lastSplit = [];
          donut.el.style.display = 'none'; // the matchup card below carries the explanation
          trend.el.style.display = 'none';
          donutChartEl.style.display = 'none';
          listWrap.style.display = 'none';
          heatChartEl.style.display = 'none';
          heatEmptyEl.textContent = '';
          heatEmptyEl.appendChild(ranked ? emptyState(RANKED_NA, 'Tournament-only view') : emptyState('Switch Source to Tournaments to see archetype splits and matchups.', 'Tournament-only view'));
          ctx.meta(donut.meta, ranked ? { source: rankedSource(null) } : { source: 'Tournaments', n: 0, unit: 'teams' });
          ctx.meta(heat.meta, ranked ? { source: rankedSource(null) } : { source: 'Tournaments', n: 0, unit: 'matches' });
          return;
        }
        donut.el.style.display = '';
        trend.el.style.display = '';
        listWrap.style.display = '';
        const split = atMinN(archetypeSplit(view.teams, { mode }), view.state.minN);
        lastSplit = split.rows;
        if (!lastSplit.length) {
          donutChartEl.style.display = 'none';
          listWrap.style.display = 'none';
        } else {
          donutChartEl.style.display = '';
          listWrap.style.display = '';
        }
        rerender(view);
        ctx.meta(donut.meta, { source: 'Tournaments', n: view.teams.length, unit: 'teams', relaxed: split.relaxed });
        ctx.meta(heat.meta, { source: 'Tournaments', n: view.matches?.length || 0, unit: 'matches' });
      },
      highlight() {
        // No species-keyed marks in this section.
      },
    };
    return api;
  },
};
