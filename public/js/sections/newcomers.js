// newcomers.js — "New in <regulation>": the Pokémon and items the regulation made legal (manifest.regs[].additions,
// from scripts/lib/regs.js) and how each is doing in the current view. Pokémon-level (view.monTeams), like the
// leaderboard; the headline share is team-level (view.teams). Only for regulations that record additions
// (`available`, applied by main.js). Tournaments: usage % + win % (Wilson) per display key (Megas separate); ladder:
// Smogon usage %; ranked: rank only (the game publishes no usage shares).
import { usage, atMinN, itemUsage, ladderMerge, ladderItemUsage, rankedSeason } from '../lib/aggregate.js';
import { makeListTest, newcomerRows, newItemRows } from '../lib/newcomers.js';
import { rankedSource, clickHint } from '../ui/meta.js';
import { drawerButton } from './usage.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function emptyState(parent, title, detail) {
  const box = el('div', 'empty-state');
  box.append(el('div', 'empty-state__title', title));
  if (detail) box.append(el('div', null, detail));
  parent.appendChild(box);
}

function card(title) {
  const c = el('div', 'card');
  const head = el('div', 'card__head');
  const h = el('h3', null, title);
  const meta = el('span');
  head.append(h, meta);
  const body = el('div', 'card__body');
  c.append(head, body);
  return { el: c, h, meta, body };
}

/** headers: [[text, cls]]; rows: [{key, cells: [[text, cls]], act, low?}] -> scrollable data table. */
function dataTable(headers, rows) {
  const wrap = el('div', 'table-wrap table-wrap--scroll nc-table');
  const t = el('table', 'data-table');
  const htr = el('tr');
  for (const [text, cls] of headers) {
    const th = el('th', cls || null);
    th.append(cls === 'col-sprite' ? el('span', 'sr-only', text) : text);
    th.scope = 'col';
    htr.appendChild(th);
  }
  const thead = el('thead');
  thead.appendChild(htr);
  const tbody = el('tbody');
  for (const r of rows) {
    const tr = el('tr');
    tr.tabIndex = 0;
    tr.dataset.key = r.key;
    tr.setAttribute('aria-label', r.label);
    tr.addEventListener('click', r.act);
    if (r.low) { tr.classList.add('is-low'); tr.dataset.tip = r.low; }
    for (const c of r.cells) tr.appendChild(c instanceof Node ? c : el('td', c[1] || null, c[0]));
    tbody.appendChild(tr);
  }
  t.append(thead, tbody);
  wrap.appendChild(t);
  return wrap;
}

function unusedLine(parent, names, what) {
  if (!names.length) return;
  const p = el('p', 'nc-unused');
  p.append(el('span', 'nc-unused__lbl', `${what}: `), document.createTextNode(names.join(', ')));
  parent.appendChild(p);
}

const NOT_IN_LADDER = 'Not in Smogon’s stats for these months';

export default {
  id: 'newcomers',
  title: 'New this regulation',
  available: (view) => !!view.regMeta?.additions,
  mount(root, ctx) {
    root.innerHTML = '';
    root.classList.add('nc-grid');
    const mons = card('New Pokémon');
    const items = card('New items');
    root.append(mons.el, items.el);

    // Pokémon rows share one layout: sprite (details) + name + the source's value columns; a row adds a species chip.
    function monTable(body, view, valueHeaders, rows) {
      body.append(clickHint('Click a row: filter the dashboard to that Pokémon. Sprite: details.'));
      body.appendChild(dataTable([['Sprite', 'col-sprite'], ['Pokémon', 'col-name'], ...valueHeaders], rows.map((r) => {
        const sprite = el('td', 'col-sprite');
        sprite.appendChild(drawerButton(ctx, r.key, view.state.anim));
        return { key: r.key, label: `Filter by ${r.key}`, low: r.low, act: (e) => ctx.chip('species', r.key, e),
          cells: [sprite, [r.key, 'col-name'], ...r.cells] };
      })));
    }

    function renderMons(view, label, add) {
      const { state } = view;
      const body = mons.body;
      mons.h.textContent = `New Pokémon in ${label}`;
      body.textContent = '';
      const nAdded = add.species.length;

      if (state.source === 'ranked') {
        const season = rankedSeason(view.ranked, state.from, state.to);
        ctx.meta(mons.meta, { source: rankedSource(season), n: season ? Object.keys(season.mons).length : 0, unit: 'Pokémon' });
        if (!season) { emptyState(body, 'No in-game ranked season in the selected range'); return; }
        const rankOf = (k) => season.mons[k]?.rank ?? null;
        const { rows, unused } = newcomerRows(Object.keys(season.mons).map((key) => ({ key })), add);
        rows.sort((a, b) => (rankOf(a.key) ?? 1e9) - (rankOf(b.key) ?? 1e9) || a.key.localeCompare(b.key));
        body.append(el('p', 'nc-intro', `${nAdded} Pokémon became legal in ${label}. The game publishes ranks only, not usage shares; Pokémon past its published ranking are listed A–Z.`));
        if (rows.length) monTable(body, view, [['Rank', 'num']], rows.map((r) => ({ key: r.key, cells: [[rankOf(r.key) != null ? `#${rankOf(r.key)}` : 'unranked', 'num']] })));
        else emptyState(body, `No ${label} newcomer in this season's ranked data`);
        unusedLine(body, unused, 'Not in this season’s ranked data');
        return;
      }

      if (state.source === 'ladder') {
        const merged = ladderMerge(view.ladder, state.from, state.to, view.dex);
        ctx.meta(mons.meta, { source: 'Ladder (Smogon)', n: merged?.battles || 0, unit: 'battles' });
        if (!merged) { emptyState(body, `No Smogon ladder data for ${label} yet`, 'Smogon publishes each month’s stats early the next month.'); return; }
        const { rows, unused } = newcomerRows(merged.mons.map((m) => ({ key: m.key, pct: m.usage })), add);
        body.append(el('p', 'nc-intro', `${nAdded} Pokémon became legal in ${label}. Usage is Smogon's, weighted by player rating.`));
        if (rows.length) monTable(body, view, [['Usage', 'num']], rows.map((r) => ({ key: r.key, cells: [[ctx.fmt.pct(r.pct), 'num']] })));
        else emptyState(body, `No ${label} newcomer on the Smogon ladder in these months`);
        unusedLine(body, unused, NOT_IN_LADDER);
        return;
      }

      // Tournaments
      const teams = view.monTeams;
      if (!teams.length) {
        ctx.meta(mons.meta, { source: 'Tournaments', n: 0, unit: 'teams' });
        emptyState(body, 'No tournament teams in view');
        return;
      }
      const all = newcomerRows(usage(teams), add);
      const { rows, relaxed } = atMinN(all.rows, state.minN);
      ctx.meta(mons.meta, { source: 'Tournaments', n: teams.length, unit: 'teams', relaxed });

      // Headline: team-level share using anything the regulation added (the pipeline's M-D evidence test, lib/newcomers.js).
      const uses = makeListTest(add);
      const nTeams = view.teams.length;
      const withNew = view.teams.filter((t) => uses(t.mons, (m) => m.k)).length;
      const intro = el('p', 'nc-intro');
      if (nTeams) {
        intro.append(el('strong', null, ctx.fmt.pct(withNew / nTeams)),
          ` of teams in view (${ctx.fmt.n(withNew)} of ${ctx.fmt.n(nTeams)}) use at least one Pokémon or item new in ${label} (${nAdded} Pokémon, ${add.items.length} items).`);
      } else intro.textContent = `${nAdded} Pokémon and ${add.items.length} items became legal in ${label}.`;
      body.appendChild(intro);

      if (rows.length) {
        monTable(body, view, [['Usage', 'num'], ['Win % (95% CI)', 'num'], ['Teams', 'num']], rows.map((r) => ({
          key: r.key, low: r.n < state.minN ? `Low sample: n = ${r.n} (min n ${state.minN})` : null,
          cells: [[ctx.fmt.pct(r.pct), 'num'], [ctx.fmt.winCI(r.winPct, r.ci), 'num'], [ctx.fmt.n(r.n), 'num']],
        })));
      } else emptyState(body, `No team in view uses a Pokémon new in ${label}`);
      const under = all.rows.length - rows.length;
      if (under > 0) body.appendChild(el('p', 'nc-unused', `${under} more ${under === 1 ? 'form is' : 'forms are'} under min n (${state.minN} teams).`));
      unusedLine(body, all.unused, 'Not on any team in view');
    }

    function renderItems(view, label, add) {
      const { state } = view;
      const body = items.body;
      items.h.textContent = `New items in ${label}`;
      body.textContent = '';
      if (state.source === 'ranked') {
        ctx.meta(items.meta, { source: rankedSource(rankedSeason(view.ranked, state.from, state.to)) });
        emptyState(body, 'Field-wide item shares need team data', 'The in-game ranked source lists items per Pokémon: see each Pokémon’s details.');
        return;
      }
      const ladder = state.source === 'ladder';
      const cfg = ladder
        ? { hint: 'Share of Pokémon slots holding the item. Click a row: filter to Pokémon holding it.', unit: 'slots', win: false, unused: NOT_IN_LADDER, none: `No ${label} item on the Smogon ladder in these months` }
        : { hint: 'Share of teams with the item. Click a row: filter to Pokémon holding it.', unit: 'holders', win: true, unused: 'Not held on any team in view', none: `No team in view holds an item new in ${label}` };
      let itemRows;
      if (ladder) {
        const merged = ladderMerge(view.ladder, state.from, state.to, view.dex);
        ctx.meta(items.meta, { source: 'Ladder (Smogon)', n: merged?.battles || 0, unit: 'battles' });
        if (!merged) { emptyState(body, `No Smogon ladder data for ${label} yet`); return; }
        itemRows = ladderItemUsage(merged, view.dex);
      } else {
        ctx.meta(items.meta, { source: 'Tournaments', n: view.monTeams.length, unit: 'teams' });
        if (!view.monTeams.length) { emptyState(body, 'No tournament teams in view'); return; }
        itemRows = itemUsage(view.monTeams, view.dex);
      }
      const { rows, unused } = newItemRows(itemRows, add);
      if (rows.length) {
        body.append(clickHint(cfg.hint));
        const headers = [['Item', 'col-name'], [ladder ? 'Slots' : 'Usage', 'num'], ...(cfg.win ? [['Win % (95% CI)', 'num']] : []), ['Top holders', '']];
        body.appendChild(dataTable(headers, rows.map((r) => {
          const holders = el('td', 'nc-holders');
          for (const h of (r.holders || []).slice(0, 3)) {
            const s = el('span', 'nc-holder');
            s.dataset.tip = `${h.key}: ${ctx.fmt.pct(h.pct)} of ${r.name} ${cfg.unit}`;
            s.appendChild(ctx.sprite(h.key, { size: 'xs' }));
            holders.appendChild(s);
          }
          return { key: r.name, label: `Filter by item ${r.name}`, act: (e) => ctx.chip('item', r.name, e),
            cells: [[r.name, 'col-name'], [ctx.fmt.pct(r.pct), 'num'], ...(cfg.win ? [[ctx.fmt.winCI(r.winPct, r.ci), 'num']] : []), holders] };
        })));
      } else emptyState(body, cfg.none);
      unusedLine(body, unused, cfg.unused);
    }

    return {
      update(view) {
        const label = view.regMeta.label || view.reg;
        renderMons(view, label, view.regMeta.additions);
        renderItems(view, label, view.regMeta.additions);
      },
      highlight(key) {
        for (const tr of mons.body.querySelectorAll('tbody tr')) tr.classList.toggle('is-hovered', !!key && tr.dataset.key === key);
      },
    };
  },
};
