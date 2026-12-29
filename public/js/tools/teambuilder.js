// Teambuilder tool (header mode "Teambuilder"): Showdown-style team of 6 or box of any size, per format, with one
// Showdown-style Pokémon list (chip search bar, sortable columns, one row per Pokémon) and an optional Draft mode
// on top (tools/tb-draft.js: unlocked by a league code; draft points, Pick ▾ menu of players, budgets, plans).
// Legal data: data/teambuilder.json (Pokémon Showdown's own data, see scripts/build-teambuilder.js).
// Usage beside each choice: MetaLens tournament sheets for the format's regulation (real counts only).
// Teams, boxes and list settings are saved in this browser (localStorage) on every change and when the page is
// hidden or closed; nothing leaves the device.
import {
  indexData, legalPool, legalMoves, legalItems, legalAbilities, megaOfSet, STAPLES, blankSet,
  setStats, checkSet, checkTeam, exportTeam, importText, speciesUsage, setUsage, popularSet, toID, STAT_LABELS, parseSpInput, markNature, sortDocs,
} from '../lib/teambuilder.js';
import { speciesRows, entryRows, rowTest, sortRows, sectionsOf, chipGroups, CHIP_LABEL, STAT_SORTS } from '../lib/pokelist.js';
import { readJSON, rawOf, mergeDocs, makeSaver, keepUnreadable, nearFull, askToKeep, clearsAfterAWeek, weekNote } from '../lib/persist.js';
import { plural } from '../lib/plural.js';
import { NATURES } from '../lib/stats.js';
import { usage } from '../lib/aggregate.js';
import { typePill } from '../ui/meta.js';
import { copyText } from '../ui/clipboard.js';
import { toast } from '../ui/toast.js';
import { chipSearch } from '../ui/chipsearch.js';
import { confirmDialog } from '../ui/confirm.js';
import { openMenu } from '../ui/menu.js';
import { onPageLeave } from '../ui/page-leave.js';
import { createDraft } from './tb-draft.js';

const STORE_KEY = 'metalens.teambuilder.v1';
const SHOWN = 80;
const TEAM_MAX = 6;
const FIELDS = ['species', 'item', 'ability', 'move0', 'move1', 'move2', 'move3', 'nature']; // Enter moves along this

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
const phone = () => matchMedia('(max-width: 899px)').matches;

function natureLabel(n) {
  const v = NATURES[n];
  if (!v || v.plus == null) return `${n} (neutral)`;
  return `${n} (+${STAT_LABELS[v.plus]} −${STAT_LABELS[v.minus]})`;
}

// ---- saved library ----------------------------------------------------------------------------------------------
const UI_DEFAULTS = { sel: -1, focus: 'species', sort: 'use', dir: 1, chips: [], q: '', ptab: 'team' };
function loadLib() {
  const raw = readJSON(localStorage, STORE_KEY);
  const ok = raw && Array.isArray(raw.docs);
  // A save this version can't read is copied aside before the empty library below is ever written over it.
  if (!ok && keepUnreadable(localStorage, STORE_KEY)) {
    toast('Your saved teams could not be read, so a copy was kept in this browser and the Teambuilder started empty.', { type: 'error' });
  }
  const lib = ok ? raw : { v: 1, docs: [], current: null };
  const ui = lib.ui && typeof lib.ui === 'object' ? lib.ui : {};
  lib.ui = { ...UI_DEFAULTS, ...ui, chips: Array.isArray(ui.chips) ? ui.chips.filter((c) => c && typeof c.kind === 'string') : [] };
  return lib;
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
  let seen = null; // the saved text this tab last read or wrote; anything else in the browser is another tab's save
  const readLib = () => { const l = loadLib(); seen = rawOf(localStorage, STORE_KEY); return l; };
  let lib = readLib();
  let doc = null; // current doc
  let sel = -1; // selected slot index
  let focus = 'species'; // which chooser list shows: species | item | move0..3
  let listQuery = ''; // item / move chooser search (typed in the set editor)
  let shownAll = false;
  let kbdNext = null; // field to focus after a choice made with Enter (keyboard flow through the set)
  let draft = null;
  const usageCache = new Map(); // reg -> { teams, bySpecies: Map, n, generated } | null (no data)
  let usageNow = null;

  const fmt = () => ix.formatById.get(doc.format) || ix.tb.formats[0];
  const speciesOf = (set) => (set?.species ? ix.byId.get(toID(set.species)) : null);
  const draftOn = () => Boolean(draft?.on);
  const U = () => (draftOn() ? draft.ui : lib.ui); // list settings: separate for the draft list and the teambuilder list
  const libSaver = makeSaver(writeLib, {
    delay: 150,
    onError: () => toast('Could not save your teams in this browser (storage full or blocked). Your changes stay on this page until you close it: copy them out with Teams ▾ > Export as Showdown text > All teams and boxes.', { type: 'error', duration: 20000 }),
    isNearFull: () => nearFull(localStorage),
    onNearFull: () => toast('This browser\'s storage for MetaLens is almost full, so saving may stop working soon. Copy your teams out with Teams ▾ > Export as Showdown text > All teams and boxes.', { type: 'error', duration: 20000 }),
    onFirstWrite: () => {
      askToKeep(navigator.storage, localStorage); // keep saved teams from being cleared by the browser
      if (lib.docs.some((d) => d.sets?.some((x) => x?.species)) && weekNote(window, localStorage, 'teams')) {
        toast('This browser deletes what a site saved after 7 days without a visit (Apple\'s rule). Keep a copy of your teams.', {
          duration: 20000, action: { label: 'Copy all teams', onClick: async () => toast((await copyText(exportAll())) ? 'Copied. Paste it somewhere safe; Import brings it back.' : 'Copy failed: use Teams ▾ > Export as Showdown text.') },
        });
      }
    },
  });
  const saveUi = () => { lib.ui.sel = sel; lib.ui.focus = focus; libSaver.save(); if (draftOn()) draft.save(); };
  function touch() { doc.updated = Date.now(); saveUi(); }
  onPageLeave(() => { lib.ui.sel = sel; lib.ui.focus = focus; libSaver.save(); libSaver.flush(); draft?.flush(); });
  /**
   * Save the library. When another tab saved since this one last looked, its teams are put together with these first
   * (mergeDocs), so an out-of-date tab never wipes teams made elsewhere.
   */
  function writeLib() {
    const now = rawOf(localStorage, STORE_KEY);
    let took = false;
    if (now && now !== seen) {
      const theirs = readJSON(localStorage, STORE_KEY);
      if (Array.isArray(theirs?.docs)) {
        const all = (l) => [...(Array.isArray(l?.docs) ? l.docs : []), ...(Array.isArray(l?.parked) ? l.parked : [])];
        let last = null;
        try { last = JSON.parse(seen); } catch { /* nothing read before */ }
        const mine = all(lib);
        const docs = mergeDocs(all(last), mine, all(theirs), (d) => ({ ...d, id: uid(), name: `${d.name || 'Untitled team'} (other tab)` }));
        took = docs.length !== mine.length || docs.some((d, i) => d !== mine[i]);
        if (took) { lib.docs = docs; delete lib.parked; if (ix) adoptLib(); }
      } else keepUnreadable(localStorage, STORE_KEY);
    }
    const text = JSON.stringify(lib);
    try { localStorage.setItem(STORE_KEY, text); } catch { return false; }
    seen = text;
    if (took) renderAll();
    return true;
  }
  // Another tab changed the saved teams: take its version unless this tab has unsaved changes (writeLib puts both together).
  const takeSaved = () => {
    if (!ix || libSaver.pending || rawOf(localStorage, STORE_KEY) === seen) return;
    lib = readLib();
    adoptLib();
    renderAll();
  };
  window.addEventListener('storage', (ev) => { if (ev.key === STORE_KEY) takeSaved(); });
  // Back / Forward can bring the page back as it was left; it heard nothing of other tabs' saves meanwhile.
  window.addEventListener('pageshow', (ev) => { if (ev.persisted) takeSaved(); });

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
  const bDoc = btn('Teams ▾', 'tb-btn', 'New team or box, duplicate, import, export, delete');
  bDoc.setAttribute('aria-haspopup', 'menu');
  const bDraft = btn('Draft board', 'tb-btn tb-draftbtn', 'Draft mode: league code, draft points, picks and budgets');
  const lbl = (text, ctl) => { const l = el('label', 'tb-field'); l.append(el('span', 'tb-field__label', text), ctl); return l; };
  const barRow = el('div', 'tb-bar__row');
  const barActs = el('div', 'tb-bar__acts');
  barActs.append(bDoc, bDraft);
  barRow.append(lbl('Format', formatSel), lbl('Team or box', docSel), lbl('Name', nameIn), barActs);
  bar.append(barRow);

  const join = el('section', 'card dr-join');
  join.setAttribute('aria-label', 'Join a draft league');
  const strip = el('div', 'card dr-strip');
  const tabs = el('div', 'tb-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Teambuilder views');
  const main = el('div', 'tb-main');
  const panel = el('div', 'tb-panel');
  const roster = el('div', 'card tb-roster');
  const editor = el('div', 'card tb-editor');
  const dside = el('div', 'card dr-side');
  panel.append(roster, editor, dside);
  const list = el('div', 'card tb-list');
  main.append(panel, list);
  const sourceLine = el('div', 'tb-source');

  // one dialog on <body> (import / export), never inside a re-rendered node
  const dlg = el('dialog', 'tb-dialog');
  dlg.setAttribute('aria-labelledby', 'tb-dlg-title');
  document.body.appendChild(dlg);

  const host = {
    get ix() { return ix; },
    refresh: () => renderAll(),
    /** After a league code opens the board: land on the league list, not the Team tab. */
    joined() { lib.ui.ptab = phone() ? 'list' : 'picks'; saveUi(); },
    selectedSlot: () => (doc?.sets[sel] ? sel : -1),
    addBox(name, sets) {
      const d = newDoc('box', 'M-D', sets, name);
      lib.docs.push(d);
      switchTo(d);
      setTab('team');
    },
    putInTeam(e) {
      const set = draft.draftSetOf(e).set;
      if (doc.sets[sel]) { doc.sets[sel] = set; }
      else {
        if (doc.kind === 'team' && doc.sets.length >= TEAM_MAX) { toast('This team is full (6). Select a slot to replace, or make a box.', { type: 'error' }); return; }
        doc.sets.push(set);
        sel = doc.sets.length - 1;
      }
      focus = 'item';
      if (doc.format !== draft.FORMAT) toast(`${doc.name} is set to ${fmt().label}; draft picks are checked against Reg M-D.`);
      touch();
      setTab('team');
      toast(`${e.label} is in slot ${sel + 1} of ${doc.name}.`);
    },
  };

  // ---- boot ----------------------------------------------------------------------------------------------------
  ctx.loadTeambuilder().then(async (tb) => {
    ix = indexData(tb);
    try { draft = createDraft(ctx, host); await draft.ready; } catch (err) { console.warn('[teambuilder] draft mode unavailable:', err); draft = null; }
    loading.remove();
    wrap.append(join, bar, strip, tabs, main, sourceLine);
    for (const f of tb.formats) {
      const o = el('option', null, f.label);
      o.value = f.id;
      formatSel.appendChild(o);
    }
    adoptLib();
    if (ctx.consumeDraftLink?.() && draft && !draftOn()) draft.enable(); // locked: asks for the code first
    renderAll();
  }).catch((err) => {
    loading.textContent = `Could not load the Teambuilder data: ${err.message}`;
  });

  /** Make the loaded library usable: known formats only, a current doc, the saved slot and chooser. */
  function adoptLib() {
    // Teams in a format this version doesn't offer, or not shaped like a saved team, are parked in the save, never
    // deleted, and come back with the format (or a version that reads them).
    ({ docs: lib.docs, parked: lib.parked } = sortDocs(lib.docs, lib.parked, (f) => ix.formatById.has(f)));
    if (!lib.parked.length) delete lib.parked;
    doc = lib.docs.find((d) => d.id === lib.current) || lib.docs[0];
    if (!doc) { doc = newDoc('team', ix.tb.formats[0].id); lib.docs.push(doc); }
    lib.current = doc.id;
    sel = Number.isInteger(lib.ui.sel) && lib.ui.sel < doc.sets.length ? lib.ui.sel : (doc.sets.length ? 0 : -1);
    focus = typeof lib.ui.focus === 'string' && /^(species|item|move[0-3])$/.test(lib.ui.focus) ? lib.ui.focus : 'species';
  }

  function renderSource() {
    const src = ix.tb.source;
    sourceLine.textContent = '';
    const p = el('p');
    p.append(
      'Legal Pokémon, moves, items and abilities: ',
      Object.assign(el('a', null, 'Pokémon Showdown'), { href: `${src.repo}/tree/${src.commit}/data`, target: '_blank', rel: 'noopener' }),
      ` data (MIT), commit ${src.commit.slice(0, 7)} of ${src.date}, read with the rules of each format. Usage: MetaLens tournament team sheets. Teams are saved only in this browser${clearsAfterAWeek(window) ? ', which deletes them after 7 days without a visit (Apple\'s rule): keep a copy with Export' : ''}.`,
    );
    sourceLine.appendChild(p);
    if (draftOn()) { const q = el('p'); q.appendChild(draft.sourceText()); sourceLine.appendChild(q); }
  }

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
  // Items a set may hold: the legal list, narrowed by Draft league locks (lock = must hold, ban = can't hold).
  function itemsFor(s, set) {
    const all = legalItems(ix, s, fmt());
    if (set.lock) return all.filter((i) => i.name === set.lock);
    return set.ban?.length ? all.filter((i) => !set.ban.includes(i.name)) : all;
  }
  // A new slot starts on the ability most players run, when the sheets say (Showdown starts on the first one).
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
    return `Most used first, from ${usageNow.n.toLocaleString('en-US')} Reg ${fmt().reg} tournament teams (MetaLens, updated ${usageNow.generated || '—'}).`;
  }

  // ---- render --------------------------------------------------------------------------------------------------
  function renderAll() {
    if (!ix) return;
    ensureUsage();
    const tab = curTab();
    wrap.dataset.ptab = tab;
    wrap.dataset.draft = draftOn() ? 'on' : 'off';
    renderBar();
    // locked: one obvious way in, on the page itself (never a hint at the code)
    join.hidden = !draft || draft.unlocked;
    if (!join.hidden && !join.contains(document.activeElement)) draft.renderJoin(join);
    strip.hidden = !draftOn();
    if (draftOn()) draft.renderStrip(strip);
    renderTabs(tab);
    const teamView = tab === 'team' || tab === 'list';
    roster.hidden = !teamView;
    editor.hidden = !teamView;
    dside.hidden = teamView;
    if (teamView) { renderRoster(); renderEditor(); } else draft.renderPanel(tab, dside);
    renderList();
    renderSource();
  }

  /** The open tab; draft tabs only exist in draft mode. On a wide screen the list is always shown, so "list" = team. */
  function curTab() {
    let t = lib.ui.ptab;
    const draftTabs = draftOn() ? draft.TABS.map(([id]) => id) : [];
    if (!['list', 'team', ...draftTabs].includes(t)) t = 'team';
    if (draftOn() && draft.shared && t === 'team') t = 'board';
    return t;
  }
  function setTab(t) {
    lib.ui.ptab = t;
    if (t === 'list') focus = 'species';
    saveUi();
    renderAll();
    if (phone()) wrap.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
  function renderTabs(cur) {
    tabs.textContent = '';
    const all = [['list', 'Pokémon'], ['team', doc.kind === 'box' ? 'Box' : 'Team'], ...(draftOn() ? draft.TABS : [])];
    for (const [id, label] of all) {
      const t = btn(label, `tb-tab tb-tab--${id}`);
      t.setAttribute('role', 'tab');
      const on = id === cur || (cur === 'list' && id === 'team' && !phone());
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      t.addEventListener('click', () => setTab(id));
      t.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        const vis = [...tabs.querySelectorAll('.tb-tab')].filter((x) => x.offsetParent);
        const i = vis.indexOf(t) + (ev.key === 'ArrowRight' ? 1 : -1);
        vis[(i + vis.length) % vis.length]?.focus();
      });
      tabs.appendChild(t);
    }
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
    bDraft.hidden = !draft || !draft.unlocked; // locked: the Join card above is the way in
    bDraft.setAttribute('aria-pressed', String(draftOn()));
    bDraft.textContent = draftOn() ? 'Leave draft board' : 'Draft board';
    // draft day: the strip is the one header; the team bar shows only on the Team tab
    bar.hidden = draftOn() && curTab() !== 'team';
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
      : probs.length + slotProblems ? plural(probs.length + slotProblems, 'problem') : `Legal in ${f.label}`;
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
      li.setAttribute('aria-label', `Slot ${i + 1}: ${set.species || 'empty'}. Edit`);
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
      if (n) txt.append(el('span', 'tb-slot__warn', plural(n, 'problem')));
      li.append(sprite, txt);
      li.addEventListener('click', () => { sel = i; focus = set.species ? (focus === 'species' ? 'item' : focus) : 'species'; saveUi(); renderRoster(); renderEditor(); renderList(); scrollTo(editor); });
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
      kbdNext = 'species';
      touch();
      renderRoster(); renderEditor(); renderList();
    });
    body.appendChild(add);
    if (doc.sets.length) {
      const bulk = el('div', 'tb-row');
      const copyTeam = btn('Copy as Showdown text');
      copyTeam.addEventListener('click', async () => toast((await copyText(exportTeam(doc.sets, f))) ? 'Copied in Showdown format.' : 'Copy failed: use Export.'));
      bulk.append(copyTeam);
      body.appendChild(bulk);
    }
    roster.appendChild(body);
  }

  function scrollTo(node) {
    if (phone()) node.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  const nextField = (name) => FIELDS[FIELDS.indexOf(name) + 1] || null;
  function fieldInput(field, value, placeholder, onFocus, onCommit, valid, onType) {
    const inp = el('input', 'tb-input');
    inp.dataset.field = field;
    inp.type = 'text';
    inp.value = value || '';
    inp.placeholder = placeholder;
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.addEventListener('focus', () => { onFocus(); inp.select(); });
    inp.addEventListener('input', () => { if (onType) onType(inp.value); else { listQuery = inp.value; shownAll = false; renderList(); } });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        // Enter takes the highlighted / first row of the list and moves on to the next field (Showdown's flow)
        const first = list.querySelector('[data-pick][aria-selected="true"]') || list.querySelector('[data-pick]');
        kbdNext = nextField(field);
        if (first && inp.value.trim() && inp.value !== (value || '')) first.click();
        else { const n = kbdNext; kbdNext = null; editor.querySelector(`[data-field="${n}"]`)?.focus(); }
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
    renderEditorBody();
    if (kbdNext) {
      const n = kbdNext;
      kbdNext = null;
      const t = editor.querySelector(`[data-field="${n}"]`);
      if (t && !t.disabled) t.focus(); else editor.querySelector(`[data-field="${nextField(n)}"]`)?.focus();
    }
  }
  function renderEditorBody() {
    editor.innerHTML = '';
    const f = fmt();
    const set = doc.sets[sel];
    const head = el('div', 'card__head');
    head.append(el('h3', null, 'Set'));
    editor.appendChild(head);
    const body = el('div', 'card__body tb-ed');
    editor.appendChild(body);
    if (!set) {
      body.append(el('p', 'tb-empty', doc.sets.length
        ? `Tap a slot ${phone() ? 'above' : 'on the left'} to edit it.`
        : `Press + Add Pokémon, or ${phone() ? 'open the Pokémon tab' : 'pick one from the list'} and tap a row.`));
      return;
    }
    const s = speciesOf(set);
    // species
    const top = el('div', 'tb-ed__top');
    const spBtn = btn('', 'tb-ed__species');
    spBtn.setAttribute('aria-label', 'Change Pokémon');
    const mega = s ? megaOfSet(s, set.item) : null;
    spBtn.append(ctx.sprite(mega ? mega.name : (s?.name || ''), { size: 'md' }), el('span', null, set.species || 'Choose a Pokémon'));
    spBtn.addEventListener('click', () => { focus = 'species'; saveUi(); renderList(); editor.querySelector('[data-field="species"]')?.focus(); });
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
    const rm = btn('Remove', 'tb-btn tb-btn--danger', 'Remove this slot (Undo brings it back)');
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
    const grid = el('div', 'tb-ed__grid');
    body.appendChild(grid);
    // species: typing searches the Pokémon list; Enter takes the first row
    const spIn = fieldInput('species', set.species, 'Type a Pokémon', () => { if (focus !== 'species') { focus = 'species'; renderList(); } },
      () => {}, () => undefined, (v) => { if (focus !== 'species') focus = 'species'; U().q = v; csFor().set({ q: v }); shownAll = false; renderList(); });
    spIn.setAttribute('aria-label', 'Pokémon');
    grid.appendChild(lbl('Pokémon', spIn));
    if (!s) return;

    // item
    const items = itemsFor(s, set);
    const itemIn = fieldInput('item', set.item, 'Item (none)', () => { focus = 'item'; listQuery = ''; renderList(); },
      (v) => { set.item = v; touch(); renderRoster(); renderEditor(); renderList(); },
      (v) => { if (!v.trim()) return ''; const it = items.find((i) => toID(i.name) === toID(v)); return it ? it.name : undefined; });
    itemIn.setAttribute('aria-label', 'Item');
    if (set.lock) { itemIn.disabled = true; itemIn.title = `League rule: drafted as a Mega, it holds ${set.lock}`; }
    grid.appendChild(lbl(set.lock ? 'Item (league: locked)' : 'Item', itemIn));
    // ability
    const abSel = el('select', 'tb-select');
    abSel.setAttribute('aria-label', 'Ability');
    abSel.dataset.field = 'ability';
    abSel.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); editor.querySelector('[data-field="move0"]')?.focus(); } });
    for (const a of legalAbilities(s, f)) {
      const su = setsFor(s.name);
      const share = su?.abilities.get(a);
      const o = el('option', null, a);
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
      const mi = fieldInput(`move${i}`, set.moves[i], `Move ${i + 1}`, () => { focus = `move${i}`; listQuery = ''; renderList(); },
        (v) => { const m = [...set.moves]; m[i] = v; set.moves = m.filter((x, j) => x || j < m.length - 1); while (set.moves.length && !set.moves[set.moves.length - 1]) set.moves.pop(); touch(); renderRoster(); renderEditor(); renderList(); },
        (v) => { if (!v.trim()) return ''; const mv = moves.find((m) => toID(m.name) === toID(v)); return mv ? mv.name : undefined; });
      mi.setAttribute('aria-label', `Move ${i + 1}`);
      grid.appendChild(lbl(`Move ${i + 1}`, mi));
    }

    // nature + stat points
    const natSel = el('select', 'tb-select');
    natSel.setAttribute('aria-label', 'Nature');
    natSel.dataset.field = 'nature';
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
    const spTip = el('p', 'tb-sp__tip', 'Tip: type + or − after a number, like 32+, to set the nature from that stat.');
    const reset = btn('Reset', 'tb-btn tb-btn--small');
    reset.addEventListener('click', () => { set.sp = [0, 0, 0, 0, 0, 0]; touch(); renderEditor(); renderRoster(); });
    spHead.appendChild(reset);
    spBox.appendChild(spHead);
    spBox.appendChild(spTip);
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
      num.type = 'text'; num.autocomplete = 'off'; num.spellcheck = false; num.value = String(set.sp[i]);
      num.setAttribute('aria-label', i ? `${STAT_LABELS[i]} Stat Points (add + or − to set the nature)` : `${STAT_LABELS[i]} Stat Points`);
      const out = el('output', 'tb-sp__final', String(stats[i]));
      out.title = `Level ${f.level} stat`;
      const bar = el('span', 'tb-sp__bar');
      bar.setAttribute('aria-hidden', 'true');
      const fill = el('span', 'tb-sp__fill');
      bar.appendChild(fill);
      const paint = (v) => { fill.style.width = `${Math.min(100, Math.round(v * 100 / 220))}%`; fill.style.setProperty('--hue', String(Math.min(360, Math.floor(v * 180 / 357)))); };
      paint(stats[i]);
      const apply = (raw, live) => {
        let v = Math.max(0, Math.min(f.sp.max, Math.round(Number(raw) || 0)));
        const others = set.sp.reduce((a, b, j) => a + (j === i ? 0 : b), 0);
        v = Math.min(v, Math.max(0, f.sp.total - others)); // never past the total
        set.sp[i] = v;
        range.value = String(v); if (!live) num.value = String(v);
        const now = setStats(s, set).stats[i];
        out.textContent = String(now); paint(now);
        const t = set.sp.reduce((a, b) => a + b, 0);
        spHead.children[1].textContent = `${f.sp.total - t} of ${f.sp.total} left · max ${f.sp.max} per stat · Lv ${f.level}`;
        touch();
      };
      range.addEventListener('input', () => { apply(range.value, false); });
      num.addEventListener('input', () => {
        const { sp, mark } = parseSpInput(num.value);
        if (mark && i) {
          const nature = markNature(set.nature, i, mark);
          if (!Number.isNaN(sp)) apply(sp, true);
          if (nature !== set.nature) { set.nature = nature; touch(); }
          renderRoster(); renderEditor();
          editor.querySelector(`.tb-sp__row[data-stat="${i}"] .tb-sp__num`)?.focus();
          return;
        }
        if (!Number.isNaN(sp)) apply(sp, true);
      });
      num.addEventListener('change', () => { const { sp } = parseSpInput(num.value); apply(Number.isNaN(sp) ? set.sp[i] : sp, false); renderRoster(); });
      range.addEventListener('change', () => renderRoster());
      row.dataset.stat = String(i);
      row.append(name, base, range, num, out, bar);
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
    const tab = curTab();
    const mode = (tab === 'list' && phone()) || !set || !s || focus === 'species' ? 'species' : focus;
    list.classList.toggle('tb-list--chooser', mode !== 'species');
    if (mode === 'species') return renderPool(set);
    if (mode === 'item') return renderItems(set, s);
    return renderMoves(set, s, Number(mode.slice(4)));
  }

  function listHead(title, extra) {
    const head = el('div', 'card__head');
    head.append(el('h3', null, title));
    if (extra !== false) head.appendChild(el('span', 'card__meta', extra || usageLine()));
    list.appendChild(head);
  }

  // The search bar: one per list (teambuilder / draft), kept between renders so typing never loses focus.
  const searches = {};
  let rowsNow = [];
  function csFor() {
    const key = draftOn() ? 'draft' : 'tb';
    if (searches[key]) return searches[key];
    const ui = () => U();
    searches[key] = chipSearch({
      placeholder: key === 'draft' ? 'Search, or filter: type, move, ability, "weak to", "answers"…' : 'Search, or filter: type, move, ability, "weak to"…',
      label: 'Search Pokémon or add a filter',
      q: ui().q, chips: ui().chips,
      groups: () => chipGroups(ix, key === 'draft' ? ix.formatById.get(draft.FORMAT) : fmt(), rowsNow, { extra: key === 'draft' ? draft.extraGroups() : [] }),
      chipLabel: (c) => (key === 'draft' && draft.chipLabel(c)) || [CHIP_LABEL[c.kind] || c.kind, chipText(c)],
      onChange: ({ q, chips }) => { const u = ui(); u.q = q; u.chips = chips; shownAll = false; saveUi(); drawPool?.(); },
    });
    return searches[key];
  }
  function chipText(c) {
    if (c.kind === 'move') return ix.moveById.get(c.value)?.name || c.value;
    if (c.kind === 'staple') return STAPLES.find((x) => x.id === c.value)?.label || c.value;
    return String(c.value);
  }

  const STAT_COLS = STAT_SORTS.map((k, i) => [k, STAT_LABELS[i]]);
  let drawPool = null;
  function renderPool(set) {
    const dm = draftOn();
    const f = dm ? ix.formatById.get(draft.FORMAT) : fmt();
    const pool = dm ? null : legalPool(ix, f.id);
    const u = U();
    rowsNow = dm
      ? entryRows(ix, draft.entries, (e) => draft.usePct(e) ?? null)
      : speciesRows(ix, f, pool, (n) => (usageNow ? (usageNow.bySpecies.get(n)?.pct || 0) * 100 : null));
    const hasUsage = dm ? rowsNow.some((r) => r.use != null) : Boolean(usageNow); // still drives the Usage sort's sections
    // Vin (2026-12-12): no usage % in the list. The Usage sort stays (most used first, from the same sheets).
    listHead(dm ? 'League list · Reg M-D' : `Pokémon in ${f.label}`, false);
    const body = el('div', 'card__body pl');
    list.appendChild(body);
    const cs = csFor();
    cs.set({ q: u.q, chips: u.chips });
    body.appendChild(cs.el);

    // sort + show
    const ctl = el('div', 'pl-ctl');
    const sortSeg = el('div', 'segmented pl-sortseg');
    sortSeg.setAttribute('role', 'group');
    sortSeg.setAttribute('aria-label', 'Sort by');
    const sorts = dm ? [['pts', 'Points'], ['use', 'Usage'], ['name', 'A–Z']] : [['use', 'Usage'], ['name', 'A–Z']];
    const sortGrp = el('div', 'pl-ctl__grp');
    sortGrp.appendChild(el('span', 'pl-ctl__label', 'Sort'));
    for (const [v, l] of sorts) {
      const b = btn(l, 'tb-toggle');
      b.setAttribute('aria-pressed', String(u.sort === v));
      b.addEventListener('click', () => { u.sort = v; u.dir = 1; saveUi(); renderList(); });
      sortSeg.appendChild(b);
    }
    sortGrp.appendChild(sortSeg);
    ctl.appendChild(sortGrp);
    if (dm) {
      const showSeg = el('div', 'segmented');
      showSeg.setAttribute('role', 'group');
      showSeg.setAttribute('aria-label', 'Show');
      const showGrp = el('div', 'pl-ctl__grp');
      showGrp.appendChild(el('span', 'pl-ctl__label', 'Show'));
      for (const [v, l, t] of [['all', 'All', 'Every entry on the league list'], ['avail', 'Not taken', 'Hide entries other players picked'], ['open', 'Open to me', 'Only entries you can pick now: not taken, not blocked, within budget']]) {
        const b = btn(l, 'tb-toggle', t);
        b.setAttribute('aria-pressed', String(u.show === v));
        b.addEventListener('click', () => { u.show = v; shownAll = false; saveUi(); renderList(); });
        showSeg.appendChild(b);
      }
      showGrp.appendChild(showSeg);
      ctl.appendChild(showGrp);
    }
    body.appendChild(ctl);

    const count = el('p', 'tb-count');
    count.setAttribute('aria-live', 'polite');
    body.appendChild(count);

    // column headers (wide screens): tap to sort, tap again to flip
    const headRow = el('div', 'pl-row pl-row--head');
    const hgrid = el('div', 'pl-grid');
    const cols = [['', '', 'pl-c-sprite'], ['name', 'Pokémon', 'pl-c-name'], ['type', 'Types', 'pl-c-types'], ['ability', 'Abilities', 'pl-c-ab'], ['', 'Hidden', 'pl-c-hid'],
      ...STAT_COLS.map(([k, l]) => [k, l, 'pl-c-st']), ['bst', 'BST', 'pl-c-bst'], ...(dm ? [['pts', 'Pts', 'pl-c-pts']] : [])];
    for (const [k, l, cls] of cols) {
      const c = el('span', `pl-h ${cls}`);
      if (k) {
        const b = btn(l, 'pl-sort', `Sort by ${l}`);
        const on = u.sort === k;
        // A span can't carry aria-sort (only a column header can), so the sort state is read out from the button itself.
        if (on) {
          c.classList.add('pl-h--on');
          const asc = (u.dir === 1) === ['name', 'type', 'ability'].includes(k);
          b.append(el('span', 'pl-sort__arrow', u.dir === 1 ? ' ▾' : ' ▴'), el('span', 'sr-only', asc ? ', sorted ascending' : ', sorted descending'));
        }
        b.addEventListener('click', () => { if (u.sort === k) u.dir = -u.dir; else { u.sort = k; u.dir = 1; } saveUi(); renderList(); });
        c.appendChild(b);
      } else c.textContent = l;
      hgrid.appendChild(c);
    }
    headRow.append(hgrid, el('span', `pl-acts${dm ? ' pl-acts--draft' : ''}`));
    body.appendChild(headRow);

    const rowsEl = el('div', 'pl-rows');
    rowsEl.setAttribute('role', 'list');
    // Show all and the empty state sit after the list: a list may only hold list items.
    const afterEl = el('div', 'pl-after');
    body.append(rowsEl, afterEl);

    drawPool = () => {
      const uu = U();
      const test = rowTest(ix, f, uu.chips, uu.q, dm ? draft.extraTests : {});
      const rows = rowsNow.filter((r) => { r.reason = ''; return test(r) && (!dm || draft.showTest(r.entry)); });
      const sorted = sortRows(rows, uu.sort, uu.dir);
      const secs = sectionsOf(sorted, uu.sort, { hasUsage });
      const filters = uu.chips.length + (uu.q ? 1 : 0);
      count.textContent = `${sorted.length} of ${rowsNow.length} ${dm ? 'entries' : 'Pokémon'}${filters ? ` · ${plural(filters, 'filter')} on` : ''}`
        + (dm ? '' : set ? ` · tap a row to put it in slot ${sel + 1}, + adds a new slot` : ' · tap a row to add it');
      rowsEl.innerHTML = '';
      afterEl.innerHTML = '';
      const shown = shownAll ? sorted : sorted.slice(0, SHOWN);
      let last = null;
      shown.forEach((r, i) => {
        if (secs[i] && secs[i] !== last) {
          const sec = el('div', 'pl-sec', secs[i]);
          sec.setAttribute('role', 'listitem');
          rowsEl.appendChild(sec);
          last = secs[i];
        }
        rowsEl.appendChild(dm ? draftRow(r) : poolRow(r, set));
      });
      if (sorted.length > shown.length) {
        const more = btn(`Show all ${sorted.length}`, 'tb-btn tb-more');
        more.addEventListener('click', () => { shownAll = true; drawPool(); });
        afterEl.appendChild(more);
      }
      if (!sorted.length) {
        const empty = el('div', 'tb-empty');
        empty.append(el('p', null, dm && uu.show !== 'all' ? 'Nothing here matches. Try Show: All.' : 'Nothing matches every filter.'));
        if (filters) {
          const c = btn('Clear search and filters', 'tb-btn tb-btn--small');
          c.addEventListener('click', () => { uu.q = ''; uu.chips = []; saveUi(); renderList(); });
          empty.appendChild(c);
        }
        afterEl.appendChild(empty);
      }
    };
    drawPool();
  }

  /** The shared cells of a list row: sprite, name, types, abilities, hidden ability, base stats, BST, use, points. */
  function rowCells(r, grid, { flags = [], onName = null } = {}) {
    const spr = ctx.sprite(r.mega ? r.entry.megaNames[0] : r.s?.name || r.species[0], { size: 'sm' });
    spr.classList.add('pl-c-sprite');
    const name = el('span', 'pl-c-name');
    const nm = onName ? btn('', 'pl-name dr-namelink', `Details for ${r.label}`) : el('span', 'pl-name');
    if (onName) nm.addEventListener('click', onName);
    const dash = !r.entry && r.s?.base ? r.label.indexOf('-') : -1;
    if (dash > 0) nm.append(r.label.slice(0, dash), el('small', null, r.label.slice(dash)));
    else nm.textContent = r.label;
    name.appendChild(nm);
    if (r.megas.length) name.appendChild(el('span', 'tb-badge', `Mega ${r.megas.map((m) => m.replace(`${r.label}-Mega`, '').replace(/^-/, '') || '').filter(Boolean).join(' / ') || ''}`.trim()));
    if (flags.length) { const fl = el('span', 'pl-flags'); fl.append(...flags); name.appendChild(fl); }
    const types = el('span', 'pl-c-types');
    for (const t of r.types) types.appendChild(typePill(t));
    const ab = el('span', 'pl-c-ab', r.shown.join(' / '));
    const hid = el('span', 'pl-c-hid', r.hidden);
    if (r.hidden) hid.title = 'Hidden ability';
    grid.append(spr, name, types, ab, hid);
    r.bs.forEach((v, i) => {
      const c = el('span', `pl-c-st${v >= 120 ? ' pl-hi' : v < 60 ? ' pl-lo' : ''}`);
      c.append(el('small', null, STAT_LABELS[i]), String(v));
      grid.appendChild(c);
    });
    const b = el('span', 'pl-c-bst');
    b.append(el('small', null, 'BST'), String(r.bst));
    b.title = `Base stat total ${r.bst}`;
    grid.append(b);
    if (r.points != null) {
      const p = el('span', 'pl-c-pts', String(r.points));
      p.title = `${r.points} draft points`;
      grid.appendChild(p);
    }
  }

  function poolRow(r, set) {
    const f = fmt();
    const s = r.s;
    const row = el('div', 'pl-row');
    row.setAttribute('role', 'listitem');
    const pick = btn('', 'pl-grid pl-pick');
    pick.dataset.pick = s.name;
    pick.setAttribute('aria-label', set ? `Put ${s.name} in slot ${sel + 1}` : `Add ${s.name}`);
    rowCells(r, pick);
    pick.addEventListener('click', () => {
      if (set) {
        if (set.species !== s.name) Object.assign(set, newSet(s));
        focus = 'item';
      } else {
        if (doc.kind === 'team' && doc.sets.length >= TEAM_MAX) { toast('A team has at most 6 Pokémon. Make a box for a bigger pool.'); return; }
        doc.sets.push(newSet(s));
        sel = doc.sets.length - 1;
        focus = 'item';
      }
      listQuery = '';
      if (U().q && toID(U().q) && toID(s.name).includes(toID(U().q))) { U().q = ''; csFor().set({ q: '' }); } // a name search is done once picked
      if (!kbdNext && !phone()) kbdNext = 'item';
      touch();
      if (curTab() === 'list') setTab('team'); else { renderRoster(); renderEditor(); renderList(); scrollTo(editor); }
    });
    const acts = el('span', 'pl-acts');
    const add = btn('+', 'tb-btn tb-btn--icon', `Add ${s.name} as a new slot`);
    add.setAttribute('aria-label', `Add ${s.name} as a new slot`);
    add.addEventListener('click', () => {
      if (doc.kind === 'team' && doc.sets.length >= TEAM_MAX) { toast('A team has at most 6 Pokémon. Make a box for a bigger pool.'); return; }
      doc.sets.push(newSet(s));
      touch(); renderRoster(); renderTabs(curTab());
      toast(`Added ${s.name} to ${doc.name}.`);
    });
    const info = btn('i', 'tb-btn tb-btn--icon', `Open ${s.name} in the deep dive`);
    info.setAttribute('aria-label', `Details for ${s.name}`);
    info.addEventListener('click', () => ctx.openDetails(s.name, f.reg));
    acts.append(add, info);
    row.append(pick, acts);
    return row;
  }

  function draftRow(r) {
    const e = r.entry;
    const row = el('div', `pl-row ${draft.rowClass(e)}`);
    row.setAttribute('role', 'listitem');
    const grid = el('div', 'pl-grid');
    rowCells(r, grid, { flags: draft.flagsFor(e, r.reason), onName: () => ctx.openDetails(r.mega ? e.megaNames[0] : e.species[0], fmt().reg) });
    const acts = el('span', 'pl-acts pl-acts--draft');
    acts.appendChild(draft.actionsFor(e));
    row.append(grid, acts);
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
    listHead(`Items for ${s.name}`, su ? `Most used first, from ${su.n.toLocaleString('en-US')} Reg ${f.reg} tournament sheets with ${s.name}` : 'No tournament sheets with it in this regulation');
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
        r.append(name, el('span', 'tb-irow__desc', it.desc || ''));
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
    listHead(`Moves ${s.name} can learn (slot ${slot + 1})`, su ? `Most used first, from ${su.n.toLocaleString('en-US')} Reg ${f.reg} tournament sheets with ${s.name}` : 'No tournament sheets with it in this regulation');
    const body = el('div', 'card__body');
    list.appendChild(body);
    const q = searchBox('Search moves…');
    body.appendChild(q);
    const rowsEl = el('div', 'tb-rows');
    body.appendChild(rowsEl);
    const moves = legalMoves(ix, s, f);
    const head = el('div', 'tb-mrow tb-mrow--head');
    for (const h of ['Move', 'Type', 'Cat', 'Pow', 'Acc', 'PP']) head.appendChild(el('span', null, h));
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
          el('span', 'tb-mrow__desc', `${m.prio ? `Priority ${m.prio > 0 ? '+' : ''}${m.prio}. ` : ''}${m.desc || ''}`));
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
    saveUi();
    renderAll();
  }
  formatSel.addEventListener('change', () => {
    doc.format = formatSel.value;
    touch();
    renderAll();
  });
  docSel.addEventListener('change', () => { const d = lib.docs.find((x) => x.id === docSel.value); if (d) switchTo(d); });
  nameIn.addEventListener('change', () => { doc.name = nameIn.value.trim().slice(0, 60) || doc.name; touch(); renderBar(); renderTabs(curTab()); });
  bDoc.addEventListener('click', () => openMenu(bDoc, [
    { label: 'New team', sub: 'Up to 6 Pokémon', onClick: () => { const d = newDoc('team', doc.format); lib.docs.push(d); switchTo(d); } },
    { label: 'New box', sub: 'Any number: a shortlist or a pool', onClick: () => { const d = newDoc('box', doc.format); lib.docs.push(d); switchTo(d); } },
    { label: `Duplicate ${doc.name}`, onClick: () => { const d = newDoc(doc.kind, doc.format, JSON.parse(JSON.stringify(doc.sets)), `${doc.name} (copy)`); lib.docs.push(d); switchTo(d); toast('Duplicated.'); } },
    { divider: true },
    { label: 'Import from Showdown text', onClick: openImport },
    { label: 'Export as Showdown text', onClick: openExport },
    { divider: true },
    { label: `Delete ${doc.name}`, danger: true, onClick: deleteDoc },
  ], { label: 'Teams and boxes' }));
  bDraft.addEventListener('click', () => {
    if (!draft) return;
    if (draftOn()) {
      draft.disable();
      toast('Left the draft board. Your picks stay saved: press Draft board to open it again.');
      return;
    }
    lib.ui.ptab = phone() ? 'list' : 'picks';
    saveUi();
    draft.enable();
  });
  async function deleteDoc() {
    const gone = doc;
    const n = gone.sets.filter((x) => x.species).length;
    const ok = await confirmDialog({
      title: `Delete ${gone.name}?`,
      body: n ? `It has ${plural(n, 'Pokémon', 'Pokémon')}. You can undo this right after.` : 'It is empty.',
      ok: `Delete ${gone.kind === 'box' ? 'box' : 'team'}`,
    });
    if (!ok) return;
    const at = lib.docs.indexOf(gone);
    if (at < 0) return;
    lib.docs.splice(at, 1);
    if (!lib.docs.length) lib.docs.push(newDoc('team', gone.format));
    switchTo(lib.docs[0]);
    toast(`Deleted ${gone.name}.`, { duration: 8000, action: { label: 'Undo', onClick: () => { lib.docs.splice(at, 0, gone); switchTo(gone); } } });
  }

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
    if (!dlg.open) dlg.showModal();
  }

  /** Every saved team and box as one Showdown backup. */
  function exportAll() {
    return lib.docs.map((x) => {
      const xf = ix.formatById.get(x.format) || fmt();
      return `=== [${xf.formatid}] ${x.kind === 'box' ? 'Box: ' : ''}${x.name} ===\n\n${exportTeam(x.sets, xf)}`;
    }).join('\n');
  }

  function openExport() {
    const f = fmt();
    openDialog(`Export ${doc.name}`, (d) => {
      const ta = el('textarea', 'tb-textarea');
      ta.readOnly = true;
      ta.value = exportTeam(doc.sets, f);
      ta.setAttribute('aria-label', 'Showdown text');
      const all = btn('All teams and boxes', 'tb-btn', 'Every saved team and box, with === [format] name === headers (Showdown backup format)');
      all.addEventListener('click', () => {
        ta.value = exportAll();
      });
      const copy = btn('Copy', 'tb-btn tb-btn--primary');
      copy.addEventListener('click', async () => toast((await copyText(ta.value)) ? 'Copied.' : 'Copy failed: select the text and copy it.'));
      const row = el('div', 'tb-row');
      row.append(copy, all);
      d.append(el('p', 'tb-muted', 'Showdown team format: Stat Points go on the EVs line, as Showdown\'s Champions formats store them.'), ta, row);
      ta.focus(); ta.select();
    });
  }

  function openImport() {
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
          if (parts[0].trim()) chunks.push({ name: 'Imported', format: f.id, text: parts[0] }); // Pokémon above the first header
          for (let i = 1; i < parts.length; i += 2) {
            const m = parts[i].match(/^\[([^\]]+)\]\s*(.*)$/);
            // Showdown marks its boxes "[format-box]"; its best-of-3 formats have the same rules and end in "bo3"
            const xf = m ? ix.tb.formats.find((x) => x.formatid === m[1].replace(/-box$/, '').replace(/bo3$/, '')) : null;
            const nm = (m ? m[2] : parts[i]).replace(/^Box:\s*/, '').slice(0, 60);
            chunks.push({ name: nm || 'Imported', box: /^Box:/.test(m ? m[2] : parts[i]) || /-box$/.test(m?.[1] || ''), format: xf ? xf.id : f.id, text: parts[i + 1] || '' });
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
          saveUi();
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
  }

  return {
    // Back on the tab: an old #tool=draft link turns the draft board on.
    show() {
      if (!ix) return;
      if (ctx.consumeDraftLink?.() && draft && !draftOn()) { lib.ui.ptab = phone() ? 'list' : 'picks'; draft.enable(); }
      renderAll();
    },
  };
}

export default { id: 'teambuilder', mount: mountTeambuilder };
