// newcomers.js — "New in <regulation>": the Pokémon and items the regulation made legal (manifest.regs[].additions,
// from scripts/lib/regs.js) and how each is doing in the current view. Pokémon-level (view.monTeams), like the
// leaderboard; the headline share is team-level (view.teams). Shown only for VGC regulations that record additions.
// Tournaments: usage % + win % (Wilson CI) per display key (Megas separate); ladder: Smogon usage %; ranked: rank only.
import { usage, atMinN, itemUsage, ladderMerge, ladderItemUsage, rankedSeason } from '../lib/aggregate.js';
import { makeAdditionTest, makeItemTest, newcomerRows, newItemRows } from '../lib/newcomers.js';
import { rankedSource, clickHint } from '../ui/meta.js';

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

const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
function winText(r) {
  return r.winPct != null && r.ci ? `${pct1(r.winPct)} (${(r.ci[0] * 100).toFixed(1)}–${(r.ci[1] * 100).toFixed(1)})` : '—';
}

/** Regulation entry of the view, with its additions (null when the regulation records none). */
export function regAdditions(view) {
  const entry = view.manifest?.regs?.find((r) => r.id === view.reg);
  return view.family !== 'natdex' && entry?.additions ? { label: entry.label || view.reg, additions: entry.additions } : null;
}

export default {
  id: 'newcomers',
  title: 'New this regulation',
  mount(root, ctx) {
    root.innerHTML = '';
    root.classList.add('nc-grid');
    const section = root.closest('section');
    const navLink = () => document.querySelector('a[data-jump="newcomers"]');
    const mons = card('New Pokémon');
    const items = card('New items');
    root.append(mons.el, items.el);

    function table(headers) {
      const wrap = el('div', 'table-wrap nc-table');
      const t = el('table', 'data-table');
      const tr = el('tr');
      for (const [text, cls] of headers) {
        const th = el('th', cls || null, text);
        th.scope = 'col';
        tr.appendChild(th);
      }
      const thead = el('thead');
      thead.appendChild(tr);
      const tbody = el('tbody');
      t.append(thead, tbody);
      wrap.appendChild(t);
      return { wrap, tbody };
    }

    function clickableRow(tr, label, act, hoverKey) {
      tr.tabIndex = 0;
      tr.setAttribute('aria-label', label);
      tr.addEventListener('click', act);
      if (hoverKey) {
        tr.addEventListener('mouseenter', () => ctx.hover(hoverKey));
        tr.addEventListener('mouseleave', () => ctx.hover(null));
      }
    }

    function spriteCell(key, anim) {
      const td = el('td', 'col-sprite');
      const b = el('button', 'nc-sprite');
      b.type = 'button';
      b.setAttribute('aria-label', `${key}: details`);
      b.dataset.tip = 'Details';
      b.appendChild(ctx.sprite(key, { size: 'sm', animated: anim }));
      b.addEventListener('click', (e) => { e.stopPropagation(); ctx.openDrawer(key); });
      td.appendChild(b);
      return td;
    }

    function unusedLine(names, what) {
      if (!names.length) return null;
      const p = el('p', 'nc-unused');
      p.append(el('span', 'nc-unused__lbl', `${what}: `), document.createTextNode(names.join(', ')));
      return p;
    }

    function renderMons(view, info) {
      const { state } = view;
      mons.h.textContent = `New Pokémon in ${info.label}`;
      const body = mons.body;
      body.textContent = '';
      const nAdded = info.additions.species.length;
      if (state.source === 'ranked') {
        const season = rankedSeason(view.ranked, state.from, state.to);
        ctx.meta(mons.meta, { source: rankedSource(season), n: season ? Object.keys(season.mons).length : 0, unit: 'Pokémon' });
        if (!season) { emptyState(body, 'No in-game ranked season in the selected range'); return; }
        const isNew = makeAdditionTest(info.additions);
        const rankOf = (k) => season.mons[k]?.rank ?? null;
        const keys = Object.keys(season.mons).filter(isNew)
          .sort((a, b) => (rankOf(a) ?? 1e9) - (rankOf(b) ?? 1e9) || a.localeCompare(b));
        body.append(el('p', 'nc-intro', `${nAdded} Pokémon became legal in ${info.label}. The game publishes ranks only, not usage shares; Pokémon past its published ranking are listed A–Z.`));
        if (!keys.length) { emptyState(body, `No ${info.label} newcomer in this season's ranked data`); return; }
        body.append(clickHint('Click a row: filter the dashboard to that Pokémon. Sprite: details.'));
        const { wrap, tbody } = table([['', 'col-sprite'], ['Pokémon', 'col-name'], ['Rank', 'num']]);
        for (const key of keys) {
          const tr = el('tr');
          clickableRow(tr, `Filter by ${key}`, (e) => ctx.chip('species', key, e), key);
          const r = rankOf(key);
          tr.append(spriteCell(key, state.anim), el('td', 'col-name', key), el('td', 'num', r != null ? `#${r}` : 'unranked'));
          tbody.appendChild(tr);
        }
        body.appendChild(wrap);
        const missing = newcomerRows(keys.map((key) => ({ key })), info.additions).unused;
        const line = unusedLine(missing, 'Not in this season\'s ranked data');
        if (line) body.appendChild(line);
        return;
      }

      if (state.source === 'ladder') {
        const merged = ladderMerge(view.ladder, state.from, state.to, view.dex);
        ctx.meta(mons.meta, { source: 'Ladder (Smogon)', n: merged?.battles || 0, unit: 'battles' });
        if (!merged) { emptyState(body, `No Smogon ladder data for ${info.label} yet`, 'Smogon publishes each month’s stats early the next month.'); return; }
        const { rows, unused } = newcomerRows(merged.mons.map((m) => ({ key: m.key, pct: m.usage })), info.additions);
        body.append(el('p', 'nc-intro', `${nAdded} Pokémon became legal in ${info.label}. Usage is Smogon's, weighted by player rating.`));
        if (rows.length) {
          body.append(clickHint('Click a row: filter the dashboard to that Pokémon. Sprite: details.'));
          const { wrap, tbody } = table([['', 'col-sprite'], ['Pokémon', 'col-name'], ['Usage', 'num']]);
          for (const r of rows) {
            const tr = el('tr');
            clickableRow(tr, `Filter by ${r.key}`, (e) => ctx.chip('species', r.key, e), r.key);
            tr.append(spriteCell(r.key, state.anim), el('td', 'col-name', r.key), el('td', 'num', ctx.fmt.pct(r.pct)));
            tbody.appendChild(tr);
          }
          body.appendChild(wrap);
        } else emptyState(body, `No ${info.label} newcomer on the Smogon ladder in these months`);
        const line = unusedLine(unused, 'Not in Smogon’s stats for these months');
        if (line) body.appendChild(line);
        return;
      }

      // Tournaments
      const teams = view.monTeams;
      ctx.meta(mons.meta, { source: 'Tournaments', n: teams.length, unit: 'teams' });
      if (!teams.length) { emptyState(body, 'No tournament teams in view'); return; }
      const all = newcomerRows(usage(teams), info.additions);
      const { rows, relaxed } = atMinN(all.rows, state.minN);
      if (relaxed) ctx.meta(mons.meta, { source: 'Tournaments', n: teams.length, unit: 'teams', relaxed });

      // Headline: team-level share using anything the regulation added (view.teams: whole teams, bar filters + chips).
      const isMon = makeAdditionTest(info.additions);
      const isItem = makeItemTest(info.additions);
      const nTeams = view.teams.length;
      const withNew = view.teams.filter((t) => t.mons.some((m) => isMon(m.k) || isItem(m.item))).length;
      const intro = el('p', 'nc-intro');
      if (nTeams) {
        const strong = el('strong', null, ctx.fmt.pct(withNew / nTeams));
        intro.append(strong, document.createTextNode(` of teams in view (${ctx.fmt.n(withNew)} of ${ctx.fmt.n(nTeams)}) use at least one Pokémon or item new in ${info.label} (${nAdded} Pokémon, ${info.additions.items.length} items).`));
      } else intro.textContent = `${nAdded} Pokémon and ${info.additions.items.length} items became legal in ${info.label}.`;
      body.appendChild(intro);

      if (!rows.length) {
        emptyState(body, `No team in view uses a Pokémon new in ${info.label}`);
      } else {
        body.append(clickHint('Click a row: filter the dashboard to that Pokémon. Sprite: details.'));
        const { wrap, tbody } = table([['', 'col-sprite'], ['Pokémon', 'col-name'], ['Usage', 'num'], ['Win % (95% CI)', 'num'], ['Teams', 'num']]);
        for (const r of rows) {
          const tr = el('tr');
          if (r.n < state.minN) { tr.classList.add('is-low'); tr.dataset.tip = `Low sample: n = ${r.n} (min n ${state.minN})`; }
          clickableRow(tr, `Filter by ${r.key}`, (e) => ctx.chip('species', r.key, e), r.key);
          tr.append(spriteCell(r.key, state.anim), el('td', 'col-name', r.key), el('td', 'num', ctx.fmt.pct(r.pct)),
            el('td', 'num', winText(r)), el('td', 'num', ctx.fmt.n(r.n)));
          tbody.appendChild(tr);
        }
        body.appendChild(wrap);
      }
      const under = all.rows.length - rows.length;
      if (under > 0) body.appendChild(el('p', 'nc-unused', `${under} more ${under === 1 ? 'form is' : 'forms are'} under min n (${state.minN} teams).`));
      const line = unusedLine(all.unused, 'Not on any team in view');
      if (line) body.appendChild(line);
    }

    function renderItems(view, info) {
      const { state } = view;
      items.h.textContent = `New items in ${info.label}`;
      const body = items.body;
      body.textContent = '';
      if (state.source === 'ranked') {
        const season = rankedSeason(view.ranked, state.from, state.to);
        ctx.meta(items.meta, { source: rankedSource(season) });
        emptyState(body, 'Field-wide item shares need team data', 'The in-game ranked source lists items per Pokémon: see each Pokémon’s details.');
        return;
      }
      let rows;
      let unused;
      const ladder = state.source === 'ladder';
      if (ladder) {
        const merged = ladderMerge(view.ladder, state.from, state.to, view.dex);
        ctx.meta(items.meta, { source: 'Ladder (Smogon)', n: merged?.battles || 0, unit: 'battles' });
        if (!merged) { emptyState(body, `No Smogon ladder data for ${info.label} yet`); return; }
        ({ rows, unused } = newItemRows(ladderItemUsage(merged, view.dex), info.additions));
      } else {
        const teams = view.monTeams;
        ctx.meta(items.meta, { source: 'Tournaments', n: teams.length, unit: 'teams' });
        if (!teams.length) { emptyState(body, 'No tournament teams in view'); return; }
        ({ rows, unused } = newItemRows(itemUsage(teams, view.dex), info.additions));
      }
      if (!rows.length) emptyState(body, `No team in view holds an item new in ${info.label}`);
      else {
        body.append(clickHint(ladder ? 'Share of Pokémon slots holding the item. Click a row: filter to Pokémon holding it.'
          : 'Share of teams with the item. Click a row: filter to Pokémon holding it.'));
        const headers = ladder ? [['Item', 'col-name'], ['Slots', 'num'], ['Top holders', '']]
          : [['Item', 'col-name'], ['Usage', 'num'], ['Win % (95% CI)', 'num'], ['Top holders', '']];
        const { wrap, tbody } = table(headers);
        for (const r of rows) {
          const tr = el('tr');
          clickableRow(tr, `Filter by item ${r.name}`, (e) => ctx.chip('item', r.name, e));
          const holders = el('td', 'nc-holders');
          for (const h of (r.holders || []).slice(0, 3)) {
            const s = el('span', 'nc-holder');
            s.dataset.tip = `${h.key}: ${ctx.fmt.pct(h.pct)} of ${r.name} ${ladder ? 'slots' : 'holders'}`;
            s.appendChild(ctx.sprite(h.key, { size: 'xs' }));
            holders.appendChild(s);
          }
          tr.append(el('td', 'col-name', r.name), el('td', 'num', ctx.fmt.pct(r.pct)));
          if (!ladder) tr.append(el('td', 'num', winText(r)));
          tr.append(holders);
          tbody.appendChild(tr);
        }
        body.appendChild(wrap);
      }
      const line = unusedLine(unused, ladder ? 'Not in Smogon’s stats for these months' : 'Not held on any team in view');
      if (line) body.appendChild(line);
    }

    return {
      update(view) {
        const info = regAdditions(view);
        section.hidden = !info;
        const a = navLink();
        if (a) a.hidden = !info;
        if (!info) return;
        renderMons(view, info);
        renderItems(view, info);
      },
      highlight(key) {
        for (const tr of mons.body.querySelectorAll('tbody tr')) tr.classList.toggle('is-hovered', !!key && tr.getAttribute('aria-label') === `Filter by ${key}`);
      },
    };
  },
};
