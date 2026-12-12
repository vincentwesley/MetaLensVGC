// Teambuilder tool (header mode "Teambuilder"): Showdown-style team of 6 or box of any size, per format.
// Legal data: data/teambuilder.json (Pokémon Showdown's own data, see scripts/build-teambuilder.js).
// Usage beside each choice: MetaLens tournament sheets for the format's regulation (real counts only).
// Teams and boxes are saved in this browser (localStorage), nothing leaves the device.
import {
  indexData, legalPool, legalMoves, legalItems, legalAbilities, megaOfSet, STAPLES, filterPool, bstOf, blankSet,
  setStats, checkSet, checkTeam, exportTeam, importText, speciesUsage, setUsage, popularSet, toID, STAT_LABELS,
} from '../lib/teambuilder.js';
import { plural } from '../lib/plural.js';
import { NATURES } from '../lib/stats.js';
import { TYPES } from '../lib/types.js';
import { usage } from '../lib/aggregate.js';
import { typePill } from '../ui/meta.js';
import { copyText } from '../ui/clipboard.js';
import { toast } from '../ui/toast.js';

const STORE_KEY = 'metalens.teambuilder.v1';
const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const SHOWN = 60;
const TEAM_MAX = 6;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const btn = (label, cls = 'tb-btn', title) => {
  const b = el('button', cls, label);
  b.type = 'button';
  if (title) b.title = title;
  return b;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const pct = (x) => (x == null ? '' : x > 0 && x < 0.001 ? '<0.1%' : `${(x * 100).toFixed(1)}%`);

function natureLabel(n) {
  const v = NATURES[n];
  if (!v || v.plus == null) return `${n} (neutral)`;
  return `${n} (+${STAT_LABELS[v.plus]} −${STAT_LABELS[v.minus]})`;
}

// ---- saved library ----------------------------------------------------------------------------------------------
function loadLib() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (raw && Array.isArray(raw.docs)) return raw;
  } catch { /* corrupt or blocked storage: start fresh */ }
  return { v: 1, docs: [], current: null };
}
function saveLib(lib) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(lib)); return true; } catch { return false; }
}
const newDoc = (kind, format, sets = [], name) => ({
  id: uid(), kind, format, name: name || (kind === 'box' ? 'Untitled box' : 'Untitled team'), sets, updated: Date.now(),
});

export function mountTeambuilder(root, ctx) {
  root.innerHTML = '';
  const wrap = el('div', 'tb');
  root.appendChild(wrap);
  const loading = el('p', 'tb-loading', 'Loading the Teambuilder…');
  wrap.appendChild(loading);

  let ix = null;
  let lib = loadLib();
  let doc = null; // current doc
  let sel = -1; // selected slot index
  let focus = 'species'; // which chooser list shows: species | item | move0..3
  let listQuery = '';
  let shownAll = false;
  const filters = { q: '', types: [], moves: [], ability: '', staples: [], min: {}, max: {}, weak: [], resist: [] };
  let sort = 'usage';
  const usageCache = new Map(); // reg -> { teams, byspecies: Map, n, generated } | null (no data)
  let usageNow = null;

  const fmt = () => ix.formatById.get(doc.format) || ix.tb.formats[0];
  const speciesOf = (set) => (set?.species ? ix.byId.get(toID(set.species)) : null);
  let saveTimer = null;
  function touch() {
    doc.updated = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (!saveLib(lib)) toast('Could not save in this browser (storage full or blocked).', { type: 'error' }); }, 250);
  }

  // ---- layout --------------------------------------------------------------------------------------------------
  const bar = el('div', 'card tb-bar');
  const formatSel = el('select', 'tb-select');
  formatSel.setAttribute('aria-label', 'Format');
  const docSel = el('select', 'tb-select tb-docsel');
  docSel.setAttribute('aria-label', 'Saved teams and boxes');
  const nameIn = el('input', 'tb-input tb-name');
  nameIn.type = 'text';
  nameIn.maxLength = 60;
  nameIn.setAttribute('aria-label', 'Name');
  const bNewTeam = btn('New team');
  const bNewBox = btn('New box', 'tb-btn', 'A box holds any number of Pokémon: a draft pool, a shortlist, a collection');
  const bImport = btn('Import');
  const bExport = btn('Export');
  const bDup = btn('Duplicate');
  const bDel = btn('Delete', 'tb-btn tb-btn--danger');
  const lbl = (text, ctl) => { const l = el('label', 'tb-field'); l.append(el('span', 'tb-field__label', text), ctl); return l; };
  const barRow1 = el('div', 'tb-bar__row');
  barRow1.append(lbl('Format', formatSel), lbl('Team or box', docSel), lbl('Name', nameIn));
  const barRow2 = el('div', 'tb-bar__row tb-bar__actions');
  barRow2.append(bNewTeam, bNewBox, bImport, bExport, bDup, bDel);
  bar.append(barRow1, barRow2);

  const main = el('div', 'tb-main');
  const roster = el('div', 'card tb-roster');
  const side = el('div', 'tb-side');
  const editor = el('div', 'card tb-editor');
  const list = el('div', 'card tb-list');
  side.append(editor, list);
  main.append(roster, side);
  const sourceLine = el('p', 'tb-source');

  // dialogs
  const dlg = el('dialog', 'tb-dialog');
  dlg.setAttribute('aria-labelledby', 'tb-dlg-title');

  // ---- boot ----------------------------------------------------------------------------------------------------
  ctx.loadTeambuilder().then((tb) => {
    ix = indexData(tb);
    loading.remove();
    wrap.append(bar, main, sourceLine, dlg);
    for (const f of tb.formats) {
      const o = el('option', null, f.label);
      o.value = f.id;
      formatSel.appendChild(o);
    }
    lib.docs = lib.docs.filter((d) => ix.formatById.has(d.format));
    doc = lib.docs.find((d) => d.id === lib.current) || lib.docs[0];
    if (!doc) { doc = newDoc('team', tb.formats[0].id); lib.docs.push(doc); }
    lib.current = doc.id;
    const src = tb.source;
    sourceLine.textContent = '';
    sourceLine.append(
      'Legal Pokémon, moves, items and abilities: ',
      Object.assign(el('a', null, 'Pokémon Showdown'), { href: `${src.repo}/tree/${src.commit}/data`, target: '_blank', rel: 'noopener' }),
      ` data (MIT), commit ${src.commit.slice(0, 7)} of ${src.date}, read with the rules of each format. Usage: MetaLens tournament team sheets. Teams are saved only in this browser.`,
    );
    renderAll();
  }).catch((err) => {
    loading.textContent = `Could not load the Teambuilder data: ${err.message}`;
  });

  // ---- usage ---------------------------------------------------------------------------------------------------
  function ensureUsage() {
    const reg = fmt().reg;
    if (usageCache.has(reg)) { usageNow = usageCache.get(reg); return; }
    usageCache.set(reg, null);
    usageNow = null;
    ctx.loadTeams(reg).then((d) => {
      const teams = d?.teams || [];
      if (!teams.length) return;
      const rows = usage(teams);
      usageCache.set(reg, { teams, bySpecies: speciesUsage(ix, rows), n: teams.length, generated: ctx.generated, perSpecies: new Map() });
      if (fmt().reg === reg) { usageNow = usageCache.get(reg); renderList(); renderEditor(); }
    }).catch(() => { /* no usage for this regulation: the lists just show no % */ });
  }
  function setsFor(name) {
    if (!usageNow || !name) return null;
    if (!usageNow.perSpecies.has(name)) usageNow.perSpecies.set(name, setUsage(usageNow.teams, name));
    const su = usageNow.perSpecies.get(name);
    return su.n ? su : null;
  }
  // A new slot starts on the ability most players run, when the sheets say (Showdown starts on the first one).
  // Items a set may hold: the legal list, narrowed by Draft league locks (lock = must hold, ban = can't hold).
  function itemsFor(s, set) {
    const all = legalItems(ix, s, fmt());
    if (set.lock) return all.filter((i) => i.name === set.lock);
    return set.ban?.length ? all.filter((i) => !set.ban.includes(i.name)) : all;
  }
  function newSet(s) {
    const set = blankSet(s, fmt(), ix);
    const su = s && setsFor(s.name);
    if (su) {
      const legal = new Set(legalAbilities(s, fmt()));
      const top = [...su.abilities.keys()].find((a) => legal.has(a));
      if (top) set.ability = top;
    }
    return set;
  }
  function usageLine() {
    if (!usageNow) return 'Usage: no MetaLens tournament data for this regulation yet.';
    return `Usage: share of ${usageNow.n.toLocaleString('en-US')} Reg ${fmt().reg} tournament teams (MetaLens, updated ${usageNow.generated || '—'}).`;
  }

  // ---- render --------------------------------------------------------------------------------------------------
  function renderAll() {
    ensureUsage();
    renderBar();
    renderRoster();
    renderEditor();
    renderList();
  }

  function renderBar() {
    formatSel.value = doc.format;
    docSel.innerHTML = '';
    for (const d of [...lib.docs].sort((a, b) => b.updated - a.updated)) {
      const o = el('option', null, `${d.kind === 'box' ? '[Box] ' : ''}${d.name} · ${(ix.formatById.get(d.format) || {}).label || d.format}`);
      o.value = d.id;
      docSel.appendChild(o);
    }
    docSel.value = doc.id;
    nameIn.value = doc.name;
  }

  function renderRoster() {
    roster.innerHTML = '';
    const f = fmt();
    const isTeam = doc.kind === 'team';
    const head = el('div', 'card__head');
    head.append(el('h3', null, isTeam ? `Team (${doc.sets.length}/${TEAM_MAX})` : `Box (${doc.sets.length})`));
    const probs = checkTeam(ix, doc.sets, f, doc.kind);
    const slotProblems = doc.sets.reduce((a, s) => a + (s.species ? checkSet(ix, s, f).length : 0), 0);
    const status = el('span', 'card__meta');
    status.textContent = !doc.sets.length ? f.label
      : probs.length + slotProblems ? `${probs.length + slotProblems} problem${probs.length + slotProblems === 1 ? '' : 's'}` : `Legal in ${f.label}`;
    status.classList.toggle('tb-bad', probs.length + slotProblems > 0);
    head.appendChild(status);
    roster.appendChild(head);
    const body = el('div', 'card__body');
    if (probs.length) {
      const ul = el('ul', 'tb-problems');
      for (const p of probs) ul.appendChild(el('li', null, p));
      body.appendChild(ul);
    }
    const ol = el('ol', 'tb-slots');
    doc.sets.forEach((set, i) => {
      const li = el('li', 'tb-slot');
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.setAttribute('aria-pressed', String(i === sel));
      const s = speciesOf(set);
      const mega = s ? megaOfSet(s, set.item) : null;
      const sprite = ctx.sprite(mega ? mega.name : (s?.name || ''), { size: 'sm' });
      sprite.classList.add('tb-slot__sprite');
      const txt = el('div', 'tb-slot__text');
      txt.append(el('b', null, set.species || 'Choose a Pokémon'));
      const sub = [set.item, set.ability].filter(Boolean).join(' · ');
      if (sub) txt.append(el('span', 'tb-slot__sub', sub));
      if (set.moves.some(Boolean)) txt.append(el('span', 'tb-slot__moves', set.moves.filter(Boolean).join(' / ')));
      const n = s ? checkSet(ix, set, f).length : 0;
      if (n) txt.append(el('span', 'tb-slot__warn', `${n} problem${n === 1 ? '' : 's'}`));
      li.append(sprite, txt);
      li.addEventListener('click', () => { sel = i; focus = set.species ? focus : 'species'; renderRoster(); renderEditor(); renderList(); scrollToEditor(); });
      ol.appendChild(li);
    });
    body.appendChild(ol);
    const add = btn('+ Add Pokémon', 'tb-btn tb-btn--primary tb-add');
    add.disabled = isTeam && doc.sets.length >= TEAM_MAX;
    if (add.disabled) add.title = 'A team has at most 6 Pokémon (use a box for more)';
    add.addEventListener('click', () => {
      doc.sets.push(blankSet(null, f, ix));
      sel = doc.sets.length - 1;
      focus = 'species';
      touch();
      renderRoster(); renderEditor(); renderList();
      scrollTo(list);
    });
    body.appendChild(add);
    if (doc.sets.length) {
      const bulk = el('div', 'tb-row');
      const copyTeam = btn('Copy as text');
      copyTeam.addEventListener('click', async () => toast((await copyText(exportTeam(doc.sets, f))) ? 'Copied in Showdown format.' : 'Copy failed: use Export.'));
      bulk.append(copyTeam);
      body.appendChild(bulk);
    }
    roster.appendChild(body);
  }

  function scrollTo(node) {
    if (matchMedia('(max-width: 899px)').matches) node.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  const scrollToEditor = () => scrollTo(editor);

  function fieldInput(value, placeholder, onFocus, onCommit, valid) {
    const inp = el('input', 'tb-input');
    inp.type = 'text';
    inp.value = value || '';
    inp.placeholder = placeholder;
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.addEventListener('focus', () => { onFocus(); inp.select(); });
    inp.addEventListener('input', () => { listQuery = inp.value; shownAll = false; renderList(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = list.querySelector('[data-pick]');
        if (first) first.click();
      } else if (e.key === 'Escape') { inp.value = value || ''; listQuery = ''; renderList(); inp.blur(); }
    });
    inp.addEventListener('change', () => {
      // Only exact legal names are kept; anything else goes back to the last value (never a guess).
      const v = valid(inp.value);
      if (v !== undefined) onCommit(v); else inp.value = value || '';
    });
    return inp;
  }

  function renderEditor() {
    editor.innerHTML = '';
    const f = fmt();
    const set = doc.sets[sel];
    const head = el('div', 'card__head');
    head.append(el('h3', null, 'Set'));
    editor.appendChild(head);
    const body = el('div', 'card__body tb-ed');
    editor.appendChild(body);
    if (!set) {
      body.append(el('p', 'tb-empty', doc.sets.length ? 'Choose a Pokémon on the left to edit it.' : 'Add a Pokémon to start, or browse the list below and press + on any row.'));
      return;
    }
    const s = speciesOf(set);
    // species
    const top = el('div', 'tb-ed__top');
    const spBtn = btn('', 'tb-ed__species');
    spBtn.setAttribute('aria-label', 'Change Pokémon');
    const mega = s ? megaOfSet(s, set.item) : null;
    spBtn.append(ctx.sprite(mega ? mega.name : (s?.name || ''), { size: 'md' }), el('span', null, set.species || 'Choose a Pokémon'));
    spBtn.addEventListener('click', () => { focus = 'species'; listQuery = ''; renderList(); scrollTo(list); });
    top.appendChild(spBtn);
    if (s) {
      const types = el('span', 'tb-types');
      for (const t of (mega ? mega.types : s.types)) types.appendChild(typePill(t));
      top.appendChild(types);
      if (mega) top.appendChild(el('span', 'tb-mega', `Mega Evolves into ${mega.name} (${mega.ability})`));
    }
    const actions = el('div', 'tb-ed__actions');
    if (s) {
      const det = btn('Details', 'tb-btn', 'Open this Pokémon in the MetaLens deep dive (usage, sets, teammates, win rate)');
      det.addEventListener('click', () => ctx.openDetails(s.name, f.reg));
      actions.appendChild(det);
      const su = setsFor(s.name);
      const pop = su && popularSet(ix, su, s, f);
      if (pop) {
        const fill = btn('Fill popular set', 'tb-btn', `Most common item, ability and moves on ${su.n} Reg ${f.reg} tournament sheets (Stat Points and natures are not on sheets)`);
        fill.addEventListener('click', () => {
          if (pop.item) set.item = pop.item;
          if (pop.ability) set.ability = pop.ability;
          set.moves = [...pop.moves];
          touch(); renderRoster(); renderEditor(); renderList();
          toast(`Filled from ${plural(su.n, `Reg ${f.reg} sheet`)}. Stat Points and nature are yours to set.`);
        });
        actions.appendChild(fill);
      }
    }
    const up = btn('↑', 'tb-btn tb-btn--icon', 'Move up');
    up.setAttribute('aria-label', 'Move up');
    up.disabled = sel === 0;
    up.addEventListener('click', () => { [doc.sets[sel - 1], doc.sets[sel]] = [doc.sets[sel], doc.sets[sel - 1]]; sel--; touch(); renderRoster(); renderEditor(); });
    const down = btn('↓', 'tb-btn tb-btn--icon', 'Move down');
    down.setAttribute('aria-label', 'Move down');
    down.disabled = sel === doc.sets.length - 1;
    down.addEventListener('click', () => { [doc.sets[sel + 1], doc.sets[sel]] = [doc.sets[sel], doc.sets[sel + 1]]; sel++; touch(); renderRoster(); renderEditor(); });
    const rm = btn('Remove', 'tb-btn tb-btn--danger');
    rm.addEventListener('click', () => {
      const removed = doc.sets.splice(sel, 1)[0];
      const at = sel;
      sel = Math.min(sel, doc.sets.length - 1);
      touch(); renderRoster(); renderEditor(); renderList();
      toast(`Removed ${removed.species || 'empty slot'}.`, { action: { label: 'Undo', onClick: () => { doc.sets.splice(at, 0, removed); sel = at; touch(); renderRoster(); renderEditor(); renderList(); } } });
    });
    actions.append(up, down, rm);
    top.appendChild(actions);
    body.appendChild(top);
    if (!s) return;

    const grid = el('div', 'tb-ed__grid');
    // item
    const items = itemsFor(s, set);
    const itemIn = fieldInput(set.item, 'Item (none)', () => { focus = 'item'; listQuery = ''; renderList(); },
      (v) => { set.item = v; touch(); renderRoster(); renderEditor(); renderList(); },
      (v) => { if (!v.trim()) return ''; const it = items.find((i) => toID(i.name) === toID(v)); return it ? it.name : undefined; });
    itemIn.setAttribute('aria-label', 'Item');
    if (set.lock) { itemIn.disabled = true; itemIn.title = `League rule: drafted as a Mega, it holds ${set.lock}`; }
    grid.appendChild(lbl(set.lock ? 'Item (league: locked)' : 'Item', itemIn));
    // ability
    const abSel = el('select', 'tb-select');
    abSel.setAttribute('aria-label', 'Ability');
    for (const a of legalAbilities(s, f)) {
      const su = setsFor(s.name);
      const share = su?.abilities.get(a);
      const o = el('option', null, share ? `${a} · ${pct(share)}` : a);
      o.value = a;
      abSel.appendChild(o);
    }
    abSel.value = set.ability;
    abSel.addEventListener('change', () => { set.ability = abSel.value; touch(); renderRoster(); renderEditor(); });
    const abWrap = lbl('Ability', abSel);
    if (set.ability && ix.tb.abilities[set.ability]) abWrap.appendChild(el('span', 'tb-hint', ix.tb.abilities[set.ability]));
    grid.appendChild(abWrap);
    // moves
    const moves = legalMoves(ix, s, f);
    for (let i = 0; i < 4; i++) {
      const mi = fieldInput(set.moves[i], `Move ${i + 1}`, () => { focus = `move${i}`; listQuery = ''; renderList(); },
        (v) => { const m = [...set.moves]; m[i] = v; set.moves = m.filter((x, j) => x || j < m.length - 1); while (set.moves.length && !set.moves[set.moves.length - 1]) set.moves.pop(); touch(); renderRoster(); renderEditor(); renderList(); },
        (v) => { if (!v.trim()) return ''; const mv = moves.find((m) => toID(m.name) === toID(v)); return mv ? mv.name : undefined; });
      mi.setAttribute('aria-label', `Move ${i + 1}`);
      grid.appendChild(lbl(`Move ${i + 1}`, mi));
    }
    body.appendChild(grid);

    // nature + stat points
    const natSel = el('select', 'tb-select');
    natSel.setAttribute('aria-label', 'Nature');
    for (const n of Object.keys(NATURES)) {
      const o = el('option', null, natureLabel(n));
      o.value = n;
      natSel.appendChild(o);
    }
    natSel.value = set.nature;
    natSel.addEventListener('change', () => { set.nature = natSel.value; touch(); renderRoster(); renderEditor(); });
    body.appendChild(lbl('Nature', natSel));

    const { stats } = setStats(s, set);
    const bs = mega ? mega.bs : s.bs;
    const total = set.sp.reduce((a, b) => a + b, 0);
    const spBox = el('div', 'tb-sp');
    const spHead = el('div', 'tb-sp__head');
    spHead.append(el('b', null, 'Stat Points'), el('span', total > f.sp.total ? 'tb-bad' : 'tb-muted', `${f.sp.total - total} of ${f.sp.total} left · max ${f.sp.max} per stat · Lv ${f.level}`));
    const reset = btn('Reset', 'tb-btn tb-btn--small');
    reset.addEventListener('click', () => { set.sp = [0, 0, 0, 0, 0, 0]; touch(); renderEditor(); renderRoster(); });
    spHead.appendChild(reset);
    spBox.appendChild(spHead);
    const nat = NATURES[set.nature] || {};
    for (let i = 0; i < 6; i++) {
      const row = el('div', 'tb-sp__row');
      const name = el('span', 'tb-sp__stat', STAT_LABELS[i]);
      if (nat.plus === i) name.classList.add('tb-plus');
      if (nat.minus === i) name.classList.add('tb-minus');
      const base = el('span', 'tb-sp__base', String(bs[i]));
      base.title = 'Base stat';
      const range = el('input', 'tb-sp__range');
      range.type = 'range'; range.min = '0'; range.max = String(f.sp.max); range.step = '1'; range.value = String(set.sp[i]);
      range.setAttribute('aria-label', `${STAT_LABELS[i]} Stat Points (slider)`);
      const num = el('input', 'tb-input tb-sp__num');
      num.type = 'number'; num.min = '0'; num.max = String(f.sp.max); num.inputMode = 'numeric'; num.value = String(set.sp[i]);
      num.setAttribute('aria-label', `${STAT_LABELS[i]} Stat Points`);
      const out = el('output', 'tb-sp__final', String(stats[i]));
      out.title = `Level ${f.level} stat`;
      const apply = (raw, live) => {
        let v = Math.max(0, Math.min(f.sp.max, Math.round(Number(raw) || 0)));
        const others = set.sp.reduce((a, b, j) => a + (j === i ? 0 : b), 0);
        v = Math.min(v, Math.max(0, f.sp.total - others)); // never past the total
        set.sp[i] = v;
        range.value = String(v); if (!live) num.value = String(v);
        out.textContent = String(setStats(s, set).stats[i]);
        const t = set.sp.reduce((a, b) => a + b, 0);
        spHead.children[1].textContent = `${f.sp.total - t} of ${f.sp.total} left · max ${f.sp.max} per stat · Lv ${f.level}`;
        touch();
      };
      range.addEventListener('input', () => { apply(range.value, false); });
      num.addEventListener('input', () => apply(num.value, true));
      num.addEventListener('change', () => { apply(num.value, false); renderRoster(); });
      range.addEventListener('change', () => renderRoster());
      row.append(name, base, range, num, out);
      spBox.appendChild(row);
    }
    body.appendChild(spBox);

    const probs = checkSet(ix, set, f);
    if (probs.length) {
      const ul = el('ul', 'tb-problems');
      for (const p of probs) ul.appendChild(el('li', null, p));
      body.appendChild(ul);
    }
  }

  // ---- chooser lists ------------------------------------------------------------------------------------------
  function renderList() {
    list.innerHTML = '';
    const set = doc.sets[sel];
    const s = speciesOf(set);
    const mode = !set || !s || focus === 'species' ? 'species' : focus;
    if (mode === 'species') return renderPool(set);
    if (mode === 'item') return renderItems(set, s);
    return renderMoves(set, s, Number(mode.slice(4)));
  }

  function listHead(title, extra) {
    const head = el('div', 'card__head');
    head.append(el('h3', null, title));
    const meta = el('span', 'card__meta', extra || usageLine());
    head.appendChild(meta);
    list.appendChild(head);
  }

  function filterCount() {
    return (filters.q ? 1 : 0) + filters.types.length + filters.moves.length + (filters.ability ? 1 : 0) + filters.staples.length
      + Object.values(filters.min).filter((v) => v !== '' && v != null).length + Object.values(filters.max).filter((v) => v !== '' && v != null).length
      + filters.weak.length + filters.resist.length;
  }

  function renderPool(set) {
    const f = fmt();
    const pool = legalPool(ix, f.id);
    listHead(`Pokémon in ${f.label}`);
    const body = el('div', 'card__body');
    list.appendChild(body);

    // search + sort
    const top = el('div', 'tb-row tb-pool__top');
    const q = el('input', 'tb-input tb-search');
    q.type = 'search';
    q.placeholder = 'Search Pokémon…';
    q.setAttribute('aria-label', 'Search Pokémon');
    q.value = filters.q || listQuery;
    q.addEventListener('input', () => { filters.q = q.value; shownAll = false; drawRows(); });
    const sortSel = el('select', 'tb-select');
    sortSel.setAttribute('aria-label', 'Sort');
    for (const [v, l] of [['usage', 'Sort: usage'], ['name', 'Sort: A–Z'], ['bst', 'Sort: BST'], ...STAT_KEYS.map((k, i) => [k, `Sort: ${STAT_LABELS[i]}`])]) {
      const o = el('option', null, l); o.value = v; sortSel.appendChild(o);
    }
    sortSel.value = sort;
    sortSel.addEventListener('change', () => { sort = sortSel.value; drawRows(); });
    top.append(q, sortSel);
    body.appendChild(top);

    // filters
    const det = el('details', 'tb-filters');
    if (filterCount() || matchMedia('(min-width: 900px)').matches) det.open = true;
    const summ = el('summary', null, 'Filters');
    det.appendChild(summ);
    const fBody = el('div', 'tb-filters__body');
    det.appendChild(fBody);

    // types
    const typeRow = el('div', 'tb-frow');
    typeRow.appendChild(el('span', 'tb-frow__label', 'Type'));
    const typeWrap = el('div', 'tb-typegrid');
    for (const t of TYPES) {
      const b = btn('', 'tb-tbtn');
      b.appendChild(typePill(t));
      b.setAttribute('aria-pressed', String(filters.types.includes(t)));
      b.addEventListener('click', () => {
        filters.types = filters.types.includes(t) ? filters.types.filter((x) => x !== t) : [...filters.types, t];
        b.setAttribute('aria-pressed', String(filters.types.includes(t)));
        shownAll = false; drawRows();
      });
      typeWrap.appendChild(b);
    }
    typeRow.appendChild(typeWrap);
    fBody.appendChild(typeRow);

    // learns moves (AND) + ability
    const allMoves = [...new Set(pool.flatMap((s) => legalMoves(ix, s, f).map((m) => m.name)))].sort();
    const dlMoves = el('datalist');
    dlMoves.id = 'tb-dl-moves';
    for (const m of allMoves) { const o = el('option'); o.value = m; dlMoves.appendChild(o); }
    const mvRow = el('div', 'tb-frow');
    mvRow.appendChild(el('span', 'tb-frow__label', 'Learns'));
    const mvIn = el('input', 'tb-input');
    mvIn.type = 'text'; mvIn.placeholder = 'Add a move (all must match)'; mvIn.setAttribute('list', dlMoves.id);
    mvIn.setAttribute('aria-label', 'Must learn move');
    const tags = el('div', 'tb-tags');
    const drawTags = () => {
      tags.innerHTML = '';
      for (const m of filters.moves) {
        const t = btn(`${m} ×`, 'tb-tag', `Remove ${m}`);
        t.addEventListener('click', () => { filters.moves = filters.moves.filter((x) => x !== m); drawTags(); drawRows(); });
        tags.appendChild(t);
      }
    };
    const addMove = () => {
      const m = allMoves.find((x) => toID(x) === toID(mvIn.value));
      if (m && !filters.moves.includes(m)) { filters.moves.push(m); drawTags(); shownAll = false; drawRows(); }
      if (m) mvIn.value = '';
    };
    mvIn.addEventListener('change', addMove);
    mvIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addMove(); } });
    drawTags();
    mvRow.append(mvIn, tags, dlMoves);
    fBody.appendChild(mvRow);

    const allAb = [...new Set(pool.flatMap((s) => legalAbilities(s, f)))].sort();
    const dlAb = el('datalist');
    dlAb.id = 'tb-dl-ab';
    for (const a of allAb) { const o = el('option'); o.value = a; dlAb.appendChild(o); }
    const abRow = el('div', 'tb-frow');
    abRow.appendChild(el('span', 'tb-frow__label', 'Ability'));
    const abIn = el('input', 'tb-input');
    abIn.type = 'text'; abIn.placeholder = 'Any ability'; abIn.setAttribute('list', dlAb.id); abIn.value = filters.ability;
    abIn.setAttribute('aria-label', 'Has ability');
    abIn.addEventListener('change', () => {
      const a = allAb.find((x) => toID(x) === toID(abIn.value));
      filters.ability = a || '';
      abIn.value = filters.ability;
      shownAll = false; drawRows();
    });
    abRow.append(abIn, dlAb);
    fBody.appendChild(abRow);

    // staples
    const stRow = el('div', 'tb-frow');
    stRow.appendChild(el('span', 'tb-frow__label', 'Has'));
    const stWrap = el('div', 'tb-tags');
    for (const st of STAPLES) {
      const b = btn(st.label, 'tb-toggle');
      b.setAttribute('aria-pressed', String(filters.staples.includes(st.id)));
      b.title = st.ability ? `Can have ${st.ability}` : st.moves ? `Learns ${st.moves.map((id) => ix.moveById.get(id)?.name).filter(Boolean).join(' or ')}` : st.id === 'spread' ? 'Learns a damaging move that hits both foes (or everyone)' : 'Learns a damaging move with priority';
      b.addEventListener('click', () => {
        filters.staples = filters.staples.includes(st.id) ? filters.staples.filter((x) => x !== st.id) : [...filters.staples, st.id];
        b.setAttribute('aria-pressed', String(filters.staples.includes(st.id)));
        shownAll = false; drawRows();
      });
      stWrap.appendChild(b);
    }
    stRow.appendChild(stWrap);
    fBody.appendChild(stRow);

    // weak / resist
    const wrRow = el('div', 'tb-frow');
    const typeSelect = (label, key) => {
      const s = el('select', 'tb-select');
      s.setAttribute('aria-label', label);
      const o0 = el('option', null, 'any'); o0.value = ''; s.appendChild(o0);
      for (const t of TYPES) { const o = el('option', null, t); o.value = t; s.appendChild(o); }
      s.value = filters[key][0] || '';
      s.addEventListener('change', () => { filters[key] = s.value ? [s.value] : []; shownAll = false; drawRows(); });
      return lbl(label, s);
    };
    wrRow.append(typeSelect('Weak to', 'weak'), typeSelect('Resists', 'resist'));
    fBody.appendChild(wrRow);

    // base stat thresholds
    const statRow = el('div', 'tb-frow tb-statfilters');
    statRow.appendChild(el('span', 'tb-frow__label', 'Min base'));
    for (const [k, l] of [...STAT_KEYS.map((k, i) => [k, STAT_LABELS[i]]), ['bst', 'BST']]) {
      const inp = el('input', 'tb-input tb-num');
      inp.type = 'number'; inp.min = '0'; inp.max = '800'; inp.inputMode = 'numeric'; inp.placeholder = l;
      inp.value = filters.min[k] ?? '';
      inp.setAttribute('aria-label', `Minimum base ${l}`);
      inp.addEventListener('input', () => { filters.min[k] = inp.value; shownAll = false; drawRows(); });
      statRow.appendChild(inp);
    }
    const maxSpe = el('input', 'tb-input tb-num');
    maxSpe.type = 'number'; maxSpe.min = '0'; maxSpe.inputMode = 'numeric'; maxSpe.placeholder = 'Spe ≤';
    maxSpe.value = filters.max.spe ?? '';
    maxSpe.title = 'Maximum base Speed (Trick Room)';
    maxSpe.setAttribute('aria-label', 'Maximum base Speed');
    maxSpe.addEventListener('input', () => { filters.max.spe = maxSpe.value; shownAll = false; drawRows(); });
    statRow.appendChild(maxSpe);
    fBody.appendChild(statRow);

    const clear = btn('Clear filters', 'tb-btn tb-btn--small');
    clear.addEventListener('click', () => {
      Object.assign(filters, { q: '', types: [], moves: [], ability: '', staples: [], min: {}, max: {}, weak: [], resist: [] });
      listQuery = ''; shownAll = false; renderList();
    });
    fBody.appendChild(clear);
    body.appendChild(det);

    const count = el('p', 'tb-count');
    const rowsEl = el('div', 'tb-rows');
    rowsEl.setAttribute('role', 'list');
    body.append(count, rowsEl);

    function drawRows() {
      const n = filterCount();
      summ.textContent = n ? `Filters (${n} on)` : 'Filters';
      const u = usageNow?.bySpecies;
      let rows = filterPool(ix, pool, { ...filters, q: filters.q }, f);
      const key = (s) => (sort === 'name' ? s.name : sort === 'bst' ? -bstOf(s) : sort === 'usage' ? -(u?.get(s.name)?.pct || 0) : -s.bs[STAT_KEYS.indexOf(sort)]);
      rows = rows.sort((a, b) => {
        const ka = key(a), kb = key(b);
        if (ka < kb) return -1; if (ka > kb) return 1;
        return a.name.localeCompare(b.name);
      });
      count.textContent = `${rows.length} of ${pool.length} Pokémon${set ? ` · tap a row to put it in slot ${sel + 1}, + adds it as a new slot` : ' · + adds a Pokémon'}`;
      rowsEl.innerHTML = '';
      const shown = shownAll ? rows : rows.slice(0, SHOWN);
      for (const s of shown) rowsEl.appendChild(poolRow(s, u?.get(s.name), set));
      if (rows.length > shown.length) {
        const more = btn(`Show all ${rows.length}`, 'tb-btn tb-more');
        more.addEventListener('click', () => { shownAll = true; drawRows(); });
        rowsEl.appendChild(more);
      }
      if (!rows.length) rowsEl.appendChild(el('p', 'tb-empty', 'No legal Pokémon match every filter.'));
    }
    drawRows();
  }

  function poolRow(s, u, set) {
    const f = fmt();
    const row = el('div', 'tb-prow');
    row.setAttribute('role', 'listitem');
    const pick = btn('', 'tb-prow__pick');
    pick.dataset.pick = s.name;
    pick.setAttribute('aria-label', set ? `Put ${s.name} in slot ${sel + 1}` : `Add ${s.name}`);
    const img = ctx.sprite(s.name, { size: 'sm' });
    const name = el('span', 'tb-prow__name', s.name);
    const types = el('span', 'tb-types');
    for (const t of s.types) types.appendChild(typePill(t));
    const ab = el('span', 'tb-prow__ab', legalAbilities(s, f).join(' / '));
    const st = el('span', 'tb-prow__stats');
    s.bs.forEach((v, i) => st.appendChild(el('span', 'tb-stat', `${STAT_LABELS[i]} ${v}`)));
    st.appendChild(el('span', 'tb-stat tb-stat--bst', `BST ${bstOf(s)}`));
    const us = el('span', 'tb-prow__use', u ? pct(u.pct) : '');
    if (u) us.title = `${u.n} of ${usageNow.n} Reg ${f.reg} tournament teams`;
    const megas = (s.megas || []).map((m) => m.name.replace(`${s.name}-`, ''));
    if (megas.length) name.appendChild(el('span', 'tb-badge', megas.join(' / ')));
    pick.append(img, name, types, ab, st, us);
    pick.addEventListener('click', () => {
      if (set) {
        const keep = set.species === s.name;
        if (!keep) Object.assign(set, newSet(s));
        focus = 'item';
      } else {
        if (doc.kind === 'team' && doc.sets.length >= TEAM_MAX) { toast('A team has at most 6 Pokémon. Make a box for a bigger pool.'); return; }
        doc.sets.push(newSet(s));
        sel = doc.sets.length - 1;
        focus = 'item';
      }
      listQuery = '';
      touch(); renderRoster(); renderEditor(); renderList();
      scrollToEditor();
    });
    const add = btn('+', 'tb-btn tb-btn--icon tb-prow__add', `Add ${s.name} as a new slot`);
    add.setAttribute('aria-label', `Add ${s.name} as a new slot`);
    add.addEventListener('click', () => {
      if (doc.kind === 'team' && doc.sets.length >= TEAM_MAX) { toast('A team has at most 6 Pokémon. Make a box for a bigger pool.'); return; }
      doc.sets.push(newSet(s));
      touch(); renderRoster();
      toast(`Added ${s.name}.`);
    });
    const info = btn('i', 'tb-btn tb-btn--icon', `Open ${s.name} in the deep dive`);
    info.setAttribute('aria-label', `Details for ${s.name}`);
    info.addEventListener('click', () => ctx.openDetails(s.name, f.reg));
    row.append(pick, add, info);
    return row;
  }

  function searchBox(placeholder) {
    const q = el('input', 'tb-input tb-search');
    q.type = 'search';
    q.placeholder = placeholder;
    q.setAttribute('aria-label', placeholder);
    q.value = listQuery;
    return q;
  }

  function renderItems(set, s) {
    const f = fmt();
    const su = setsFor(s.name);
    listHead(`Items for ${s.name}`, su ? `% = share of ${su.n} Reg ${f.reg} tournament sheets with ${s.name}` : 'No tournament sheets with it in this regulation');
    const body = el('div', 'card__body');
    list.appendChild(body);
    const q = searchBox('Search items…');
    body.appendChild(q);
    const rowsEl = el('div', 'tb-rows');
    body.appendChild(rowsEl);
    const items = itemsFor(s, set);
    const draw = () => {
      const qq = toID(q.value);
      let rows = items.filter((i) => !qq || toID(i.name).includes(qq));
      rows = rows.sort((a, b) => (su?.items.get(b.name) || 0) - (su?.items.get(a.name) || 0) || (Boolean(b.mega) - Boolean(a.mega)) || a.name.localeCompare(b.name));
      rowsEl.innerHTML = '';
      const none = btn('', 'tb-irow');
      none.dataset.pick = '';
      none.append(el('span', 'tb-irow__name', '(no item)'));
      none.addEventListener('click', () => choose(''));
      if (!qq) rowsEl.appendChild(none);
      for (const it of (shownAll ? rows : rows.slice(0, 80))) {
        const r = btn('', 'tb-irow');
        r.dataset.pick = it.name;
        if (it.name === set.item) r.setAttribute('aria-current', 'true');
        const name = el('span', 'tb-irow__name', it.name);
        if (it.mega) name.appendChild(el('span', 'tb-badge', `Mega: ${it.mega[s.name]}`));
        r.append(name, el('span', 'tb-irow__desc', it.desc || ''), el('span', 'tb-prow__use', pct(su?.items.get(it.name))));
        r.addEventListener('click', () => choose(it.name));
        rowsEl.appendChild(r);
      }
      if (!shownAll && rows.length > 80) {
        const more = btn(`Show all ${rows.length}`, 'tb-btn tb-more');
        more.addEventListener('click', () => { shownAll = true; draw(); });
        rowsEl.appendChild(more);
      }
    };
    const choose = (name) => { set.item = name; focus = 'move0'; touch(); renderRoster(); renderEditor(); renderList(); };
    q.addEventListener('input', () => { shownAll = false; draw(); });
    if (listQuery) q.value = listQuery;
    draw();
  }

  function renderMoves(set, s, slot) {
    const f = fmt();
    const su = setsFor(s.name);
    listHead(`Moves ${s.name} can learn (slot ${slot + 1})`, su ? `% = share of ${su.n} Reg ${f.reg} tournament sheets with ${s.name}` : 'No tournament sheets with it in this regulation');
    const body = el('div', 'card__body');
    list.appendChild(body);
    const q = searchBox('Search moves…');
    body.appendChild(q);
    const rowsEl = el('div', 'tb-rows');
    body.appendChild(rowsEl);
    const moves = legalMoves(ix, s, f);
    const head = el('div', 'tb-mrow tb-mrow--head');
    for (const h of ['Move', 'Type', 'Cat', 'Pow', 'Acc', 'PP', 'Use']) head.appendChild(el('span', null, h));
    const draw = () => {
      const qq = toID(q.value);
      let rows = moves.filter((m) => !qq || toID(m.name).includes(qq) || toID(m.type) === qq);
      rows = rows.sort((a, b) => (su?.moves.get(b.name) || 0) - (su?.moves.get(a.name) || 0) || a.name.localeCompare(b.name));
      rowsEl.innerHTML = '';
      rowsEl.appendChild(head);
      for (const m of rows) {
        const r = btn('', 'tb-mrow');
        r.dataset.pick = m.name;
        const taken = set.moves.includes(m.name);
        if (taken) r.setAttribute('aria-current', 'true');
        const name = el('span', 'tb-mrow__name', m.name);
        const cat = el('span', `tb-cat tb-cat--${m.cat.toLowerCase()}`, m.cat === 'Physical' ? 'Phys' : m.cat === 'Special' ? 'Spec' : 'Status');
        r.append(name, typeCell(m.type), cat,
          el('span', 'num', m.bp ? String(m.bp) : '—'), el('span', 'num', m.acc == null ? '—' : `${m.acc}%`), el('span', 'num', String(m.pp)),
          el('span', 'num tb-prow__use', pct(su?.moves.get(m.name))), el('span', 'tb-mrow__desc', `${m.prio ? `Priority ${m.prio > 0 ? '+' : ''}${m.prio}. ` : ''}${m.desc || ''}`));
        r.addEventListener('click', () => {
          const mv = [...set.moves];
          const existing = mv.indexOf(m.name);
          if (existing !== -1 && existing !== slot) [mv[existing], mv[slot]] = [mv[slot], mv[existing]];
          else mv[slot] = m.name;
          set.moves = [];
          for (let i = 0; i < 4; i++) if (mv[i]) set.moves.push(mv[i]);
          const next = set.moves.length < 4 ? `move${set.moves.length}` : `move${slot}`;
          focus = next;
          listQuery = '';
          touch(); renderRoster(); renderEditor(); renderList();
        });
        rowsEl.appendChild(r);
      }
      if (!rows.length) rowsEl.appendChild(el('p', 'tb-empty', `${s.name} can't learn a move by that name in ${f.label}.`));
    };
    q.addEventListener('input', draw);
    draw();
  }
  const typeCell = (t) => { const c = el('span'); c.appendChild(typePill(t)); return c; };

  // ---- bar actions -------------------------------------------------------------------------------------------
  function switchTo(d) {
    doc = d;
    lib.current = d.id;
    sel = d.sets.length ? 0 : -1;
    focus = 'species';
    listQuery = '';
    saveLib(lib);
    renderAll();
  }
  formatSel.addEventListener('change', () => {
    doc.format = formatSel.value;
    touch();
    renderAll();
  });
  docSel.addEventListener('change', () => { const d = lib.docs.find((x) => x.id === docSel.value); if (d) switchTo(d); });
  nameIn.addEventListener('change', () => { doc.name = nameIn.value.trim() || doc.name; touch(); renderBar(); });
  bNewTeam.addEventListener('click', () => { const d = newDoc('team', doc.format); lib.docs.push(d); switchTo(d); });
  bNewBox.addEventListener('click', () => { const d = newDoc('box', doc.format); lib.docs.push(d); switchTo(d); });
  bDup.addEventListener('click', () => {
    const d = newDoc(doc.kind, doc.format, JSON.parse(JSON.stringify(doc.sets)), `${doc.name} (copy)`);
    lib.docs.push(d); switchTo(d); toast('Duplicated.');
  });
  bDel.addEventListener('click', () => {
    const gone = doc;
    const at = lib.docs.indexOf(gone);
    lib.docs.splice(at, 1);
    if (!lib.docs.length) lib.docs.push(newDoc('team', gone.format));
    switchTo(lib.docs[0]);
    toast(`Deleted ${gone.name}.`, { action: { label: 'Undo', onClick: () => { lib.docs.splice(at, 0, gone); switchTo(gone); } } });
  });

  function openDialog(title, build) {
    dlg.innerHTML = '';
    const h = el('h3', null, title);
    h.id = 'tb-dlg-title';
    const close = btn('×', 'tb-btn tb-btn--icon tb-dialog__close', 'Close');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => dlg.close());
    const head = el('div', 'tb-dialog__head');
    head.append(h, close);
    dlg.appendChild(head);
    build(dlg);
    dlg.showModal();
  }

  bExport.addEventListener('click', () => {
    const f = fmt();
    openDialog(`Export ${doc.name}`, (d) => {
      const ta = el('textarea', 'tb-textarea');
      ta.readOnly = true;
      ta.value = exportTeam(doc.sets, f);
      ta.setAttribute('aria-label', 'Showdown text');
      const all = btn('All teams and boxes', 'tb-btn', 'Every saved team and box, with === [format] name === headers (Showdown backup format)');
      all.addEventListener('click', () => {
        ta.value = lib.docs.map((x) => {
          const xf = ix.formatById.get(x.format) || f;
          return `=== [${xf.formatid}] ${x.kind === 'box' ? 'Box: ' : ''}${x.name} ===\n\n${exportTeam(x.sets, xf)}`;
        }).join('\n');
      });
      const copy = btn('Copy', 'tb-btn tb-btn--primary');
      copy.addEventListener('click', async () => toast((await copyText(ta.value)) ? 'Copied.' : 'Copy failed: select the text and copy it.'));
      const row = el('div', 'tb-row');
      row.append(copy, all);
      d.append(el('p', 'tb-muted', 'Showdown team format: Stat Points go on the EVs line, as Showdown\'s Champions formats store them.'), ta, row);
      ta.focus(); ta.select();
    });
  });

  bImport.addEventListener('click', () => {
    openDialog('Import from Showdown text', (d) => {
      const ta = el('textarea', 'tb-textarea');
      ta.placeholder = 'Paste a team, a box, or a whole Showdown backup (=== [format] name === headers)…';
      ta.setAttribute('aria-label', 'Showdown text to import');
      const out = el('div', 'tb-import-out');
      const asTeam = btn('Import as new team', 'tb-btn tb-btn--primary');
      const asBox = btn('Import as new box');
      const intoCur = btn(`Add to ${doc.name}`);
      const run = (kind) => {
        const text = ta.value;
        const f = fmt();
        // a backup with headers becomes one doc per header
        const parts = text.includes('===') ? text.split(/^===\s*(.*?)\s*===\s*$/m) : null;
        const chunks = [];
        if (parts && parts.length > 1) {
          for (let i = 1; i < parts.length; i += 2) {
            const m = parts[i].match(/^\[([^\]]+)\]\s*(.*)$/);
            const xf = m ? ix.tb.formats.find((x) => x.formatid === m[1]) : null;
            const nm = (m ? m[2] : parts[i]).replace(/^Box:\s*/, '');
            chunks.push({ name: nm || 'Imported', box: /^Box:/.test(m ? m[2] : parts[i]), format: xf ? xf.id : f.id, text: parts[i + 1] || '' });
          }
        } else chunks.push({ name: 'Imported', format: f.id, text });
        const warnings = [];
        let added = 0;
        let last = null;
        for (const c of chunks) {
          const cf = ix.formatById.get(c.format);
          const res = importText(ix, c.text, cf);
          warnings.push(...res.warnings);
          if (!res.sets.length) continue;
          added += res.sets.length;
          if (kind === 'into' && chunks.length === 1) {
            doc.sets.push(...res.sets);
            if (doc.kind === 'team' && doc.sets.length > TEAM_MAX) warnings.push(`${doc.name} now has ${doc.sets.length} Pokémon: a team has at most 6.`);
            touch();
            last = doc;
          } else {
            const k = kind === 'box' || c.box || res.sets.length > TEAM_MAX ? 'box' : 'team';
            const nd = newDoc(k, c.format, res.sets, c.name);
            lib.docs.push(nd);
            last = nd;
          }
        }
        out.innerHTML = '';
        if (!added) { out.appendChild(el('p', 'tb-bad', 'Nothing could be imported: no legal Pokémon found in that text.')); }
        if (warnings.length) {
          out.appendChild(el('p', null, 'Left out or changed (nothing was guessed):'));
          const ul = el('ul', 'tb-problems');
          for (const w of warnings) ul.appendChild(el('li', null, w));
          out.appendChild(ul);
        }
        if (last) {
          saveLib(lib);
          switchTo(last);
          if (!warnings.length) dlg.close();
          toast(`Imported ${added} Pokémon.`);
        }
      };
      asTeam.addEventListener('click', () => run('team'));
      asBox.addEventListener('click', () => run('box'));
      intoCur.addEventListener('click', () => run('into'));
      const row = el('div', 'tb-row');
      row.append(asTeam, asBox, intoCur);
      d.append(ta, row, out);
      ta.focus();
    });
  });

  return {
    // Re-read the saved library: the Draft tab may have added a box since this tab was last open.
    show() {
      if (!ix) return;
      lib = loadLib();
      lib.docs = lib.docs.filter((d) => ix.formatById.has(d.format));
      if (!lib.docs.length) lib.docs.push(newDoc('team', ix.tb.formats[0].id));
      doc = lib.docs.find((d) => d.id === lib.current) || lib.docs[0];
      lib.current = doc.id;
      sel = doc.sets.length ? 0 : -1;
      renderAll();
    },
  };
}

export default { id: 'teambuilder', mount: mountTeambuilder };
