// snapshot.js — Meta Snapshot (hero): top-6 species cards + KPI tiles.
// Tournament mode: aggregate.usage()/kpis() over view.monTeams, delta vs view.prev.
// Ladder mode: ladderMerge() gives usage-only rows + n=battles (no win%, no delta).
import { ladderMonthChange } from '../lib/ladder-field.js';
import { usage, atMinN, kpis, changeVsPrev, changeText, changeDir, ladderMerge, rankedSeason, rankedMegaKey } from '../lib/aggregate.js';
import { rankedSource, clickHint, prevLabel } from '../ui/meta.js';
import { effectiveSpecies } from '../lib/stats.js';
import { fireflies, liveWhenVisible } from '../ui/motion.js';

function emptyState(el, title, detail) {
  el.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'empty-state';
  const h = document.createElement('div');
  h.className = 'empty-state__title';
  h.textContent = title;
  box.appendChild(h);
  if (detail) {
    const p = document.createElement('div');
    p.textContent = detail;
    box.appendChild(p);
  }
  el.appendChild(box);
}

function monCard(ctx, key, pct, winPct, change, label, anim, prevN, minN) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'snapshot__mon';
  card.dataset.key = key;
  card.addEventListener('click', (e) => ctx.chip('species', key, e));
  card.addEventListener('mouseenter', () => ctx.hover(key));
  card.addEventListener('mouseleave', () => ctx.hover(null));
  card.addEventListener('focus', () => ctx.hover(key));
  card.addEventListener('blur', () => ctx.hover(null));

  const img = ctx.sprite(key, { size: 'lg', animated: anim });
  img.className += ' snapshot__mon-sprite';
  card.appendChild(img);

  const name = document.createElement('div');
  name.className = 'snapshot__mon-name';
  name.textContent = key;
  card.appendChild(name);

  const stats = document.createElement('div');
  stats.className = 'snapshot__mon-stats';
  const usageEl = document.createElement('span');
  usageEl.textContent = typeof pct === 'string' ? pct : ctx.fmt.pct(pct); // string = in-game rank label
  stats.appendChild(usageEl);
  if (winPct != null) {
    const winEl = document.createElement('span');
    winEl.className = 'snapshot__mon-win';
    winEl.textContent = `${ctx.fmt.pct(winPct)} W`;
    stats.appendChild(winEl);
  }
  card.appendChild(stats);

  if (change) {
    const d = document.createElement('div');
    const { isNew } = change;
    const dir = changeDir(change);
    // Low-sample previous period: the delta is still the real number, but a
    // handful of prior teams makes it noisy, so grey it out and say why
    // rather than hide it (still real data, just a shakier comparison).
    const lowSample = !prevN || prevN < Math.max(minN || 0, 50);
    if (isNew) {
      d.className = 'kpi__delta kpi__delta--up';
      d.textContent = changeText(change);
      d.setAttribute('data-tip', `Not used (or under min n) in ${String(label).replace(/^vs /, '')}`);
    } else {
      d.className = `kpi__delta${dir === 'flat' ? '' : ` kpi__delta--${dir}`}${lowSample ? ' kpi__delta--low' : ''}`;
      d.textContent = changeText(change);
      d.setAttribute('data-tip', `Change in usage share ${label}, in percentage points`);
    }
    card.appendChild(d);
  }
  return card;
}

function kpiTile(label, value, opts = {}) {
  const el = document.createElement('div');
  el.className = 'kpi';
  const l = document.createElement('div');
  l.className = 'kpi__label';
  l.textContent = label;
  if (opts.tip) { l.setAttribute('data-tip', opts.tip); l.tabIndex = 0; }
  const v = document.createElement('div');
  v.className = 'kpi__value';
  if (opts.sprite || opts.text) v.classList.add('kpi__value--name'); // names, not numbers: smaller type so the row doesn't collide
  if (opts.sprite) {
    // Long names (Salamence-Mega) may only break after a hyphen, never mid-word.
    const t = document.createElement('span');
    String(value).split(/(?<=-)/).forEach((part, i) => { if (i) t.appendChild(document.createElement('wbr')); t.appendChild(document.createTextNode(part)); });
    v.append(opts.sprite, t);
  } else v.textContent = value;
  el.append(l, v);
  return el;
}

export default {
  id: 'snapshot',
  title: 'Meta Snapshot',
  mount(el, ctx) {
    // The card, its title and its hint are already in index.html, so the first screen has something to read before the
    // scripts run. They are filled in, not rebuilt.
    const card = el.querySelector('.snapshot-card');
    liveWhenVisible(card);
    const meta = card.querySelector('.meta-line');
    const body = card.querySelector('.card__body');
    const hint = clickHint('Top Pokémon by usage. Click a card: filter the dashboard to that Pokémon. Shift-click to exclude.', { el: body.querySelector('.click-hint') });
    const hero = document.createElement('div');
    hero.className = 'snapshot__hero';
    const kpiRow = document.createElement('div');
    kpiRow.className = 'snapshot__kpis';
    const changeNote = document.createElement('p');
    changeNote.className = 'snapshot__change';
    // Hint, hero, KPIs, in that order. Only what is missing or out of place moves: taking the hint out and putting it
    // back on every redraw made the browser count it as a new paint of the page's largest text.
    const place = () => [hint, hero, kpiRow].forEach((n, i) => { if (body.children[i] !== n) body.insertBefore(n, body.children[i] || null); });

    let lastView = null;

    function render() {
      const view = lastView;
      if (!view) return;
      const state = view.state;
      const anim = !!state.anim;
      changeNote.remove();

      if (state.source === 'ranked') {
        const season = rankedSeason(view.ranked, state.from, state.to);
        const count = season ? Object.keys(season.mons).length : 0;
        ctx.meta(meta, { source: rankedSource(season), n: count, unit: 'Pokémon' });
        if (!season) { emptyState(body, 'No in-game ranked season in the selected range'); return; }
        hero.innerHTML = ''; kpiRow.innerHTML = '';
        body.querySelector('.empty-state')?.remove();
        place();
        const ranking = (season.ranking || []).filter((k) => season.mons[k]);
        if (!ranking.length) emptyState(hero, `Ranking not published for finished season ${season.season}`);
        else ranking.slice(0, 6).forEach((k) => hero.appendChild(monCard(ctx, k, `Rank #${season.mons[k].rank}`, null, null, '', anim)));
        const megas = ranking.filter((k) => rankedMegaKey(k, season.mons[k], ctx.dex)).slice(0, 3);
        const notPub = 'Not published';
        kpiRow.appendChild(kpiTile('Season', season.season));
        kpiRow.appendChild(kpiTile('Snapshot', season.snapshot));
        kpiRow.appendChild(kpiTile('Pokémon with data', ctx.fmt.n(count)));
        kpiRow.appendChild(kpiTile('#1 ranked', ranking[0] || notPub, ranking[0] ? { sprite: ctx.sprite(ranking[0], { size: 'xs', animated: anim }) } : {}));
        const megaTile = kpiTile('Top-ranked Mega Stone holder', megas.length ? `#${season.mons[megas[0]].rank} ${megas[0]}` : notPub,
          { tip: 'Highest-ranked Pokémon whose most common held item is their own Mega Stone (50%+ of ranked sets).' });
        if (megas.length > 1) {
          const next = document.createElement('div');
          next.className = 'ddv-note';
          next.textContent = `then ${megas.slice(1).map((k) => `#${season.mons[k].rank} ${k}`).join(', ')}`;
          megaTile.appendChild(next);
        }
        kpiRow.appendChild(megaTile);
        return;
      }

      if (state.source === 'ladder') {
        const merged = ladderMerge(view.ladder, state.from, state.to, view.dex);
        if (!merged) {
          ctx.meta(meta, { source: 'Ladder (Smogon)', n: 0, unit: 'battles' });
          emptyState(body, 'No ladder data for this regulation yet');
          return;
        }
        ctx.meta(meta, { source: 'Ladder (Smogon)', n: merged.battles, unit: 'battles' });
        hero.innerHTML = ''; kpiRow.innerHTML = '';
        body.querySelector('.empty-state')?.remove();
        place();
        const top = merged.mons.slice(0, 6);
        const mc = view.family === 'natdex' ? ladderMonthChange(view.ladder, view.dex) : null;
        if (!top.length) {
          emptyState(hero, 'No ladder data in view');
        } else {
          if (mc) {
            changeNote.textContent = `Change ${mc.label} (newest Smogon month vs the one before, same rating)`;
            hero.after(changeNote);
          }
          top.forEach((m) => hero.appendChild(monCard(ctx, m.key, m.usage, null, mc ? mc.change(m.key) : null, mc ? `vs ${mc.prev}` : '', anim, mc?.prevBattles, 0)));
        }
        const megaKeys = merged.mons.filter((m) => ctx.dex.species[m.key]?.megaOf);
        const megaShare = megaKeys.reduce((a, m) => a + m.usage, 0);
        const topMega = megaKeys.slice().sort((a, b) => b.usage - a.usage)[0];
        const ms = merged.months;
        kpiRow.appendChild(kpiTile('Battles sampled', ctx.fmt.n(merged.battles)));
        const monName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        const span = ms.length > 1 ? `${monName(ms[0])}–${monName(ms[ms.length - 1])} ${ms[ms.length - 1].slice(0, 4)}` : `${monName(ms[0])} ${ms[0].slice(0, 4)}`;
        kpiRow.appendChild(kpiTile('Months', span, { text: true, tip: `Smogon months merged: ${ms.join(', ')}` }));
        kpiRow.appendChild(kpiTile('Unique species', ctx.fmt.n(merged.mons.length)));
        kpiRow.appendChild(kpiTile('Meta diversity', effectiveSpecies(merged.mons.map((m) => m.raw)).toFixed(1),
          { tip: 'Effective number of species: exp(Shannon entropy) of usage share. Higher = more balanced meta.' }));
        if (top.length) kpiRow.appendChild(kpiTile('Most-used', top[0].key, { sprite: ctx.sprite(top[0].key, { size: 'xs', animated: anim }) }));
        // Mega KPIs only where the format has Megas (not in Showdown National Dex tiers).
        if (topMega) {
          kpiRow.appendChild(kpiTile('Megas per six', megaShare.toFixed(2), { tip: 'Sum of Mega usage shares = average number of Megas among six Pokémon.' }));
          kpiRow.appendChild(kpiTile('Most-used Mega', topMega.key, { sprite: ctx.sprite(topMega.key, { size: 'xs', animated: anim }) }));
        }
        return;
      }

      const { rows, relaxed } = atMinN(usage(view.monTeams), state.minN);
      ctx.meta(meta, { source: 'Tournaments', n: view.monTeams.length, unit: 'teams', relaxed });
      hero.innerHTML = ''; kpiRow.innerHTML = '';
      body.querySelector('.empty-state')?.remove();
      place();

      if (!view.monTeams.length) {
        emptyState(hero, 'No teams in view');
        return;
      }

      const top = rows.slice(0, 6);
      if (!top.length) {
        emptyState(hero, 'No teams in view');
      } else {
        const prevRows = view.prev && view.prev.length ? new Map(usage(view.prev).map((r) => [r.key, r])) : null;
        const label = prevLabel(view);
        const prevN = view.prev ? view.prev.length : 0;
        if (label) {
          const low = prevN < Math.max(state.minN || 0, 50);
          changeNote.textContent = `Change ${label} (prev n=${ctx.fmt.n(prevN)} teams)${low ? ' · low sample' : ''}`;
          hero.after(changeNote);
        }
        top.forEach((r) => {
          const change = prevRows ? changeVsPrev(r.pct, prevRows.get(r.key), state.minN) : null;
          hero.appendChild(monCard(ctx, r.key, r.pct, r.winPct, change, label || '', anim, prevN, state.minN));
        });
      }

      const k = kpis(view.monTeams);
      kpiRow.appendChild(kpiTile('Teams sampled', ctx.fmt.n(k.teams)));
      kpiRow.appendChild(kpiTile('Unique species', ctx.fmt.n(k.species)));
      kpiRow.appendChild(kpiTile('Meta diversity', k.diversity.toFixed(1),
        { tip: 'Effective number of species: exp(Shannon entropy) of usage counts. Higher = more balanced meta.' }));
      kpiRow.appendChild(kpiTile('Mega share', ctx.fmt.pct(k.megaShare)));
      kpiRow.appendChild(kpiTile('Most-used Mega', k.topMega ? k.topMega.key : '—',
        k.topMega ? { sprite: ctx.sprite(k.topMega.key, { size: 'xs', animated: anim }) } : {}));
    }

    return {
      update(view) {
        lastView = view; render();
        // The meta leader (first card, by usage or rank) glows, with a few fireflies around it.
        const lead = hero.querySelector('.snapshot__mon');
        if (lead) {
          lead.classList.add('snapshot__mon--lead');
          lead.appendChild(fireflies([[-4, 22], [104, 34], [14, 96], [92, -6]]));
        }
        // render() can wipe the body for an empty state; keep one hint on top.
        if (body.firstChild !== hint) body.prepend(hint);
        hint.hidden = !body.querySelector('.snapshot__mon');
      },
      highlight(key) {
        hero.querySelectorAll('.snapshot__mon').forEach((c) => c.classList.toggle('is-hovered', key && c.dataset.key === key));
      },
    };
  },
};
