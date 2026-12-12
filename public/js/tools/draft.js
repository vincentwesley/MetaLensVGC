// Draft tab (header tool): a points draft board for Reg M-D. One board per browser (localStorage), nothing leaves the
// device except a read-only snapshot link the user chooses to share. Rules and analysis live in lib/draft.js.
import { indexData, toID } from '../lib/teambuilder.js';
import {
  resolveEntries, ownerOf, picksOf, budgetOf, statusOf, blockReason, matchPasted, encodeBoard, decodeBoard,
  typeChart, gapCheck, speedOf, entryUsage, partnersOf, synergy, draftSet, showdownText, rosterText, bestAvailable,
} from '../lib/draft.js';
import { TYPE_COLORS } from '../lib/types.js';
import { toast } from '../ui/toast.js';
import { copyText } from '../ui/clipboard.js';

const STORE_KEY = 'metalens.draft.v1';
const TB_KEY = 'metalens.teambuilder.v1';
const FORMAT = 'M-D';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const btn = (label, cls = 'tb-btn', title) => {
  const b = el('button', cls, label);
  b.type = 'button';
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  return b;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const pctTxt = (x) => (x == null ? '' : x > 0 && x < 0.1 ? '<0.1%' : `${x.toFixed(1)}%`);
const typeBadge = (t) => {
  const b = el('span', 'dr-type', t);
  b.style.setProperty('--type', TYPE_COLORS[t] || 'var(--muted)');
  return b;
};

function defaultState(preset) {
  return {
    v: 1,
    board: { players: [{ id: 'p1', name: 'Me' }], me: 'p1', picks: [], roster: preset.roster, budget: preset.budget },
    history: [], plans: [{ id: uid(), name: 'Plan A', ids: [] }], activePlan: null,
    hideTaken: false, sort: 'cost', howto: true,
  };
}
function loadState(preset) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (raw?.v === 1 && raw.board?.players?.length) return { ...defaultState(preset), ...raw };
  } catch { /* corrupt or blocked storage: start fresh */ }
  return defaultState(preset);
}

export function mountDraft(root, ctx) {
  root.innerHTML = '';
  const wrap = el('div', 'tb dr');
  root.appendChild(wrap);
  const loading = el('p', 'tb-loading', 'Loading the draft board…');
  wrap.appendChild(loading);

  let ix, f, preset, entries = [], byId = new Map(), unmatched = [], illegal = [];
  let st, usage = new Map(), teams = [], shared = null; // shared = read-only board from a link
  let query = '', typeFilter = '', tab = 'pool', sideTab = 'mine', partnerOf = '';
  const dlg = el('dialog', 'tb-dialog');

  Promise.all([ctx.loadTeambuilder(), ctx.loadDraftLeague()]).then(([tb, lg]) => {
    ix = indexData(tb);
    f = ix.formatById.get(FORMAT);
    preset = lg;
    ({ entries, unmatched, illegal } = resolveEntries(ix, lg.entries, f));
    byId = new Map(entries.map((e) => [e.id, e]));
    st = loadState(preset);
    st.board.picks = st.board.picks.filter((p) => byId.has(p.e));
    st.plans.forEach((p) => { p.ids = p.ids.filter((id) => byId.has(id)); });
    if (!st.plans.length) st.plans.push({ id: uid(), name: 'Plan A', ids: [] });
    if (!st.plans.some((p) => p.id === st.activePlan)) st.activePlan = st.plans[0].id;
    const q = new URLSearchParams(location.search).get('board');
    if (q) {
      shared = decodeBoard(q, byId);
      if (!shared) toast('That share link could not be read.', { type: 'error' });
    }
    loading.remove();
    renderAll();
    ctx.loadTeams(lg.format).then((d) => {
      teams = d?.teams || [];
      usage = entryUsage(teams, entries);
      renderAll();
    }).catch(() => { /* no usage: lists show no % */ });
  }).catch((err) => { loading.textContent = `Could not load the draft board: ${err.message}`; });

  // ---- state helpers -------------------------------------------------------------------------------------------
  const board = () => shared || st.board;
  const readOnly = () => Boolean(shared);
  const me = () => (shared ? null : st.board.me);
  const playerName = (pid) => board().players.find((p) => p.id === pid)?.name || 'Someone';
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch { toast('Could not save in this browser (storage full or blocked).', { type: 'error' }); }
    }, 150);
  }
  const usePct = (e) => usage.get(e.id)?.pct;
  const spriteKey = (e) => (e.mega ? e.megaNames[0] : e.species[0]);
  const activePlan = () => st.plans.find((p) => p.id === st.activePlan) || st.plans[0];

  function take(e, pid) {
    if (readOnly() || ownerOf(st.board, e.id)) return;
    const reason = blockReason(picksOf(st.board, pid, byId), e);
    if (reason) { toast(`${playerName(pid)} can't take ${e.label}: ${reason.replace(/^You have/, 'has')}.`, { type: 'error' }); return; }
    const b = budgetOf(st.board, pid, byId);
    const warn = !b.slotsLeft ? 'roster already full' : e.points > b.maxNext ? `${playerName(pid)} could no longer fill the roster at 1 point a slot` : '';
    st.board.picks.push({ e: e.id, p: pid, t: Date.now() });
    st.history.push({ op: 'take', e: e.id, p: pid, t: Date.now() });
    save(); renderAll();
    toast(`${e.label} → ${playerName(pid)}${warn ? ` (warning: ${warn})` : ''}`, { type: warn ? 'error' : 'info', duration: 6000, action: { label: 'Undo', onClick: undo } });
  }
  function release(entryId) {
    const i = st.board.picks.findIndex((x) => x.e === entryId);
    if (i < 0) return;
    const [x] = st.board.picks.splice(i, 1);
    st.history.push({ op: 'release', e: x.e, p: x.p, t: Date.now() });
    save(); renderAll();
    toast(`${byId.get(x.e)?.label} is back in the pool.`, { duration: 6000, action: { label: 'Undo', onClick: undo } });
  }
  function undo() {
    const h = st.history.pop();
    if (!h) return;
    if (h.op === 'take') st.board.picks = st.board.picks.filter((x) => x.e !== h.e);
    else if (h.op === 'release' && !ownerOf(st.board, h.e)) st.board.picks.push({ e: h.e, p: h.p, t: h.t });
    else if (h.op === 'bulk') st.board.picks = st.board.picks.filter((x) => !h.list.includes(x.e));
    save(); renderAll();
    toast('Undone.');
  }
  function togglePlan(e) {
    const plan = activePlan();
    if (plan.ids.includes(e.id)) { plan.ids = plan.ids.filter((x) => x !== e.id); save(); renderAll(); return; }
    const inPlan = plan.ids.map((id) => byId.get(id));
    const why = blockReason(inPlan, e);
    if (why) { toast(`${plan.name}: ${why.replace(/^You have/, 'already has')}.`, { type: 'error' }); return; }
    const spent = inPlan.reduce((a, x) => a + x.points, 0);
    const slotsLeft = st.board.roster - inPlan.length;
    if (slotsLeft <= 0) { toast(`${plan.name} is full (${st.board.roster} slots).`, { type: 'error' }); return; }
    if (e.points > st.board.budget - spent - (slotsLeft - 1)) { toast(`${plan.name}: ${e.label} (${e.points}) would leave too few points to fill the plan.`, { type: 'error' }); return; }
    plan.ids.push(e.id);
    save(); renderAll();
  }

  // ---- layout --------------------------------------------------------------------------------------------------
  const howto = el('section', 'card dr-howto');
  const banner = el('div', 'card dr-banner');
  const bar = el('div', 'card dr-bar');
  const barActs = el('div', 'tb-row dr-acts');
  const tabs = el('div', 'segmented dr-tabs');
  tabs.setAttribute('role', 'tablist');
  const main = el('div', 'dr-main');
  const pool = el('section', 'card dr-pool');
  const side = el('section', 'card dr-side');
  const sourceLine = el('p', 'tb-source');
  main.append(pool, side);

  function renderAll() {
    if (!ix) return;
    wrap.innerHTML = '';
    if (st.howto && !shared) wrap.appendChild(howto);
    if (shared) wrap.appendChild(banner);
    wrap.append(bar, barActs, tabs, main, sourceLine, dlg);
    wrap.dataset.tab = tab;
    renderHowto(); renderBanner(); renderBar(); renderTabs(); renderPool(); renderSide(); renderSource();
  }

  function renderHowto() {
    howto.innerHTML = '';
    const head = el('div', 'dr-howto__head');
    head.append(el('h3', 'dr-h', 'How to use the draft board'));
    const x = btn('Got it', 'tb-btn tb-btn--small', 'Hide these tips');
    x.addEventListener('click', () => { st.howto = false; save(); renderAll(); });
    head.appendChild(x);
    const ol = el('ol', 'dr-howto__list');
    for (const t of [
      'Add your league mates under Players, then tap Take on a Pokémon when you draft it (the small menu gives it to someone else).',
      'Taken Pokémon grey out with the owner\'s name. Striped ones are blocked for you: you already own a form of that species.',
      'The budget bar shows points left and the most you can spend on your next pick while still filling your roster.',
      'My team checks your picks: partners from real tournament teams, synergy, weaknesses, speed and missing roles.',
      'Plans let you sketch teams A, B and C within the budget, compare them, and send one to the Teambuilder.',
      'Everything stays in this browser. Share board makes a read-only link of the picks.',
    ]) ol.appendChild(el('li', null, t));
    howto.append(head, ol);
  }

  function renderBanner() {
    banner.innerHTML = '';
    if (!shared) return;
    banner.append(el('p', null, `Shared board, read only: ${shared.picks.length} picks by ${shared.players.length} players.${shared.dropped ? ` ${shared.dropped} unknown picks were left out.` : ''}`));
    const row = el('div', 'tb-row');
    const copy = btn('Copy to my board', 'tb-btn tb-btn--primary');
    copy.addEventListener('click', () => {
      if (st.board.picks.length && !confirm('Replace your board with this one? Your plans stay.')) return;
      st.board = { players: shared.players.map((p) => ({ ...p })), me: shared.players[0].id, picks: shared.picks.map((p) => ({ ...p, t: Date.now() })), roster: shared.roster, budget: shared.budget };
      st.history = [];
      closeShared();
      toast('Copied. Pick who you are under Players.');
    });
    const close = btn('Back to my board');
    close.addEventListener('click', closeShared);
    row.append(copy, close);
    banner.appendChild(row);
  }
  function closeShared() {
    shared = null;
    const u = new URL(location.href);
    u.searchParams.delete('board');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    save(); renderAll();
  }

  function renderBar() {
    bar.innerHTML = '';
    barActs.innerHTML = '';
    const b = board();
    const row = el('div', 'dr-bar__row');
    if (!readOnly()) {
      const who = el('select', 'tb-select');
      who.setAttribute('aria-label', 'You are');
      for (const p of b.players) { const o = el('option', null, p.name); o.value = p.id; who.appendChild(o); }
      who.value = st.board.me;
      who.addEventListener('change', () => { st.board.me = who.value; save(); renderAll(); });
      const lab = el('label', 'dr-who');
      lab.append(el('span', 'tb-field__label', 'You are'), who);
      row.appendChild(lab);
      const bud = budgetOf(b, me(), byId);
      const stats = el('div', 'dr-budget');
      stats.setAttribute('aria-live', 'polite');
      const stat = (label, value, tone) => { const s = el('div', `dr-stat${tone ? ` dr-stat--${tone}` : ''}`); s.append(el('span', 'dr-stat__v', String(value)), el('span', 'dr-stat__l', label)); return s; };
      stats.append(
        stat('points left', bud.left, bud.left < bud.slotsLeft ? 'bad' : ''),
        stat(`of ${b.roster} slots left`, bud.slotsLeft),
        stat('avg per slot', bud.slotsLeft ? bud.avg.toFixed(1) : '—'),
        stat('next pick up to', bud.slotsLeft ? Math.max(0, bud.maxNext) : '—', bud.slotsLeft && bud.maxNext < 1 ? 'bad' : ''),
      );
      row.appendChild(stats);
      const ros = el('div', 'segmented dr-roster');
      ros.setAttribute('role', 'radiogroup');
      ros.setAttribute('aria-label', 'Roster size');
      for (const n of [10, 9]) {
        const r = btn(`${n} picks`, 'tb-toggle');
        r.setAttribute('aria-pressed', String(b.roster === n));
        r.addEventListener('click', () => { st.board.roster = n; save(); renderAll(); });
        ros.appendChild(r);
      }
      row.appendChild(ros);
    } else {
      row.appendChild(el('p', 'tb-muted', `Budget ${b.budget} points, ${b.roster} picks each.`));
    }
    bar.appendChild(row);
    if (!readOnly()) {
      const acts = barActs;
      const players = btn('Players');
      players.addEventListener('click', openPlayers);
      const paste = btn('Paste a list', 'tb-btn', 'Mark a pasted list of names as taken');
      paste.textContent = 'Paste a list';
      paste.addEventListener('click', openPaste);
      const share = btn('Share board', 'tb-btn', 'Copy a read-only link of this board');
      share.textContent = 'Share board';
      share.addEventListener('click', async () => {
        const u = new URL(location.href);
        u.searchParams.set('board', encodeBoard(st.board));
        u.hash = '#tool=draft';
        toast((await copyText(u.toString())) ? 'Read-only link copied.' : 'Copy failed.');
      });
      const und = btn('Undo', 'tb-btn', 'Undo the last pick or release');
      und.textContent = 'Undo';
      und.disabled = !st.history.length;
      und.addEventListener('click', undo);
      const reset = btn('Clear board', 'tb-btn tb-btn--danger', 'Remove every pick (players and plans stay)');
      reset.textContent = 'Clear board';
      reset.addEventListener('click', () => {
        if (!st.board.picks.length || !confirm('Remove every pick from this board? Players and plans stay.')) return;
        st.board.picks = []; st.history = [];
        save(); renderAll();
      });
      acts.append(players, paste, share, und, reset);
    }
  }

  const TABS = [['pool', 'Pool'], ['mine', 'My team'], ['plans', 'Plans'], ['board', 'Board']];
  function renderTabs() {
    tabs.innerHTML = '';
    for (const [id, label] of TABS) {
      if (readOnly() && (id === 'mine' || id === 'plans')) continue;
      const t = btn(label, 'tb-toggle dr-tab');
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(tab === id || (tab === 'pool' && false)));
      t.setAttribute('aria-pressed', String(tab === id));
      t.addEventListener('click', () => { tab = id; if (id !== 'pool') sideTab = id; renderAll(); });
      tabs.appendChild(t);
    }
  }

  // ---- pool ----------------------------------------------------------------------------------------------------
  function renderPool() {
    pool.innerHTML = '';
    const head = el('div', 'dr-pool__head');
    const search = el('input', 'tb-input dr-search');
    search.type = 'search';
    search.placeholder = 'Search the pool…';
    search.setAttribute('aria-label', 'Search the pool');
    search.value = query;
    const typeSel = el('select', 'tb-select');
    typeSel.setAttribute('aria-label', 'Type');
    typeSel.appendChild(Object.assign(el('option', null, 'Any type'), { value: '' }));
    for (const t of Object.keys(TYPE_COLORS)) typeSel.appendChild(Object.assign(el('option', null, t), { value: t }));
    typeSel.value = typeFilter;
    const sortSel = el('select', 'tb-select');
    sortSel.setAttribute('aria-label', 'Sort');
    for (const [v, l] of [['cost', 'By cost (tiers)'], ['usage', 'By usage'], ['value', 'Usage per point'], ['az', 'A to Z']]) sortSel.appendChild(Object.assign(el('option', null, l), { value: v }));
    sortSel.value = st.sort;
    const hide = btn(st.hideTaken ? 'Taken: hidden' : 'Taken: greyed', 'tb-toggle', 'Grey out or hide taken Pokémon');
    hide.textContent = st.hideTaken ? 'Taken: hidden' : 'Taken: greyed';
    hide.setAttribute('aria-pressed', String(st.hideTaken));
    head.append(search, typeSel, sortSel, hide);
    pool.appendChild(head);
    const count = el('p', 'tb-count');
    const list = el('div', 'dr-list');
    list.setAttribute('role', 'list');
    pool.append(count, list);
    const draw = () => {
      list.innerHTML = '';
      const qq = toID(query);
      let rows = entries.filter((e) => (!qq || e.id.includes(qq) || e.species.some((n) => toID(n).includes(qq)))
        && (!typeFilter || e.types.includes(typeFilter)));
      if (st.hideTaken) rows = rows.filter((e) => !ownerOf(board(), e.id) || ownerOf(board(), e.id) === me());
      const u = (e) => usePct(e) || 0;
      if (st.sort === 'usage') rows.sort((a, b) => u(b) - u(a) || b.points - a.points);
      else if (st.sort === 'value') rows.sort((a, b) => u(b) / b.points - u(a) / a.points || a.points - b.points);
      else if (st.sort === 'az') rows.sort((a, b) => a.label.localeCompare(b.label));
      else rows.sort((a, b) => b.points - a.points || u(b) - u(a) || a.label.localeCompare(b.label));
      const open = rows.filter((e) => !ownerOf(board(), e.id)).length;
      count.textContent = `${rows.length} shown · ${open} still available`;
      let tier = null;
      for (const e of rows) {
        if (st.sort === 'cost' && e.points !== tier) {
          tier = e.points;
          const h = el('div', 'dr-tier', `${tier} point${tier === 1 ? '' : 's'}`);
          h.setAttribute('role', 'presentation');
          list.appendChild(h);
        }
        list.appendChild(poolRow(e));
      }
      if (!rows.length) list.appendChild(el('p', 'tb-empty', 'Nothing matches. Clear the search or type filter.'));
    };
    search.addEventListener('input', () => { query = search.value; draw(); });
    typeSel.addEventListener('change', () => { typeFilter = typeSel.value; draw(); });
    sortSel.addEventListener('change', () => { st.sort = sortSel.value; save(); draw(); });
    hide.addEventListener('click', () => { st.hideTaken = !st.hideTaken; save(); renderPool(); });
    draw();
  }

  function stateOf(e) {
    if (readOnly()) {
      const o = ownerOf(board(), e.id);
      return o ? { state: 'taken', by: o } : e.legal ? { state: 'open' } : { state: 'illegal', reason: 'Not legal in Reg M-D' };
    }
    return statusOf(board(), e, me(), byId);
  }

  function poolRow(e, { compact = false, reason = '' } = {}) {
    const s = stateOf(e);
    const r = el('div', `dr-row dr-row--${s.state}`);
    r.setAttribute('role', 'listitem');
    const inPlan = !readOnly() && activePlan().ids.includes(e.id);
    if (inPlan) r.classList.add('dr-row--planned');
    const img = ctx.sprite(spriteKey(e), { size: 'sm' });
    img.classList.add('dr-row__sprite');
    const info = el('div', 'dr-row__info');
    const name = el('span', 'dr-row__name', e.label);
    const types = el('span', 'dr-row__types');
    for (const t of e.types) types.appendChild(typeBadge(t));
    const line = el('div', 'dr-row__line');
    line.append(name, types);
    info.appendChild(line);
    const sub = el('div', 'dr-row__sub');
    const u = usePct(e);
    if (u != null) sub.appendChild(el('span', 'dr-use', u > 0 ? `${pctTxt(u)} of teams` : 'Not on any Reg M-D team yet'));
    if (s.state === 'taken') sub.appendChild(el('span', 'dr-flag dr-flag--taken', `Taken · ${playerName(s.by)}`));
    if (s.state === 'mine') sub.appendChild(el('span', 'dr-flag dr-flag--mine', 'Yours'));
    if (s.state === 'blocked') sub.appendChild(el('span', 'dr-flag dr-flag--blocked', `Blocked for you · ${s.reason}`));
    if (s.state === 'over') sub.appendChild(el('span', 'dr-flag dr-flag--over', s.reason));
    if (s.state === 'illegal') sub.appendChild(el('span', 'dr-flag dr-flag--blocked', s.reason));
    if (inPlan) sub.appendChild(el('span', 'dr-flag dr-flag--plan', `In ${activePlan().name}`));
    if (e.mega) sub.appendChild(el('span', 'dr-flag', `Holds ${e.stone}`));
    if (e.note) sub.appendChild(el('span', 'dr-flag', e.note));
    if (reason) sub.appendChild(el('span', 'dr-reason', reason));
    info.appendChild(sub);
    const pts = el('span', 'dr-pts', String(e.points));
    pts.title = `${e.points} points`;
    const acts = el('div', 'dr-row__acts');
    if (!readOnly()) {
      if (s.state === 'mine') {
        const rel = btn('Release', 'tb-btn tb-btn--small', `Put ${e.label} back in the pool`);
        rel.textContent = 'Release';
        rel.addEventListener('click', () => release(e.id));
        acts.appendChild(rel);
      } else if (s.state === 'taken') {
        if (!compact) {
          const rel = btn('Release', 'tb-btn tb-btn--small', `Put ${e.label} back in the pool`);
          rel.textContent = 'Release';
          rel.addEventListener('click', () => release(e.id));
          acts.appendChild(rel);
        }
      } else {
        const tk = btn('Take', 'tb-btn tb-btn--primary tb-btn--small', `Take ${e.label} (${e.points} points)`);
        tk.textContent = 'Take';
        tk.disabled = s.state === 'blocked' || s.state === 'illegal';
        tk.addEventListener('click', () => take(e, me()));
        acts.appendChild(tk);
        if (board().players.length > 1 && !compact) {
          const give = el('select', 'tb-select dr-give');
          give.setAttribute('aria-label', `Give ${e.label} to another player`);
          give.appendChild(Object.assign(el('option', null, 'Other…'), { value: '' }));
          for (const p of board().players) {
            if (p.id === me()) continue;
            const why = blockReason(picksOf(board(), p.id, byId), e);
            const o = el('option', null, why ? `${p.name} (blocked)` : p.name);
            o.value = p.id;
            o.disabled = Boolean(why);
            give.appendChild(o);
          }
          give.addEventListener('change', () => { if (give.value) take(e, give.value); });
          acts.appendChild(give);
        }
      }
      if (!compact) {
        const pl = btn(inPlan ? '−Plan' : '+Plan', 'tb-btn tb-btn--small', inPlan ? `Remove from ${activePlan().name}` : `Add to ${activePlan().name}`);
        pl.textContent = inPlan ? '−Plan' : '+Plan';
        pl.addEventListener('click', () => togglePlan(e));
        acts.appendChild(pl);
      }
    }
    const det = btn('i', 'tb-btn tb-btn--small tb-btn--icon', `Details of ${e.label}`);
    det.addEventListener('click', () => ctx.openDetails(spriteKey(e), FORMAT));
    acts.appendChild(det);
    r.append(img, info, pts, acts);
    return r;
  }

  // ---- side panels ---------------------------------------------------------------------------------------------
  function renderSide() {
    side.innerHTML = '';
    const which = readOnly() ? 'board' : (tab === 'pool' ? sideTab : tab);
    side.dataset.panel = which;
    if (which === 'mine') renderMine();
    else if (which === 'plans') renderPlans();
    else renderBoard();
  }

  function sub(label) { const h = el('h3', 'dr-h', label); side.appendChild(h); return h; }

  function renderMine() {
    const mine = picksOf(st.board, me(), byId);
    sub(`My team · ${playerName(me())}`);
    if (!mine.length) side.appendChild(el('p', 'tb-empty', 'No picks yet. Tap Take in the pool when you draft a Pokémon.'));
    const list = el('div', 'dr-list');
    for (const e of mine) list.appendChild(poolRow(e, { compact: true }));
    side.appendChild(list);
    if (mine.length) {
      const row = el('div', 'tb-row');
      const send = btn('Send to Teambuilder', 'tb-btn tb-btn--primary', 'Open your picks as a box in the Teambuilder');
      send.textContent = 'Send to Teambuilder';
      send.addEventListener('click', () => sendToTeambuilder(mine, `Draft: ${playerName(me())}`));
      row.append(send, copyButtons(mine, playerName(me())));
      side.appendChild(row);
    }
    renderBest();
    analysis(mine, 'mine');
  }

  // Copy roster (plain text with points) and Showdown text (most common sets from Reg M-D sheets).
  function copyButtons(list, name) {
    const wrap = document.createDocumentFragment();
    const roster = btn('Copy roster', 'tb-btn', 'Copy the picks with their points as text');
    roster.addEventListener('click', async () => {
      toast((await copyText(rosterText(name, list, board().budget))) ? 'Roster copied.' : 'Copy failed.');
    });
    const sd = btn('Copy Showdown text', 'tb-btn', 'Copy the picks as Showdown text with the most common sets');
    sd.addEventListener('click', async () => {
      toast((await copyText(showdownText(ix, list, f, teams))) ? 'Showdown text copied: most common item, ability and moves from Reg M-D sheets. Add Stat Points and natures yourself.' : 'Copy failed.', { duration: 6000 });
    });
    wrap.append(roster, sd);
    return wrap;
  }

  // Best available: what you could take right now, most used first.
  function renderBest() {
    const b = board();
    if (budgetOf(b, me(), byId).slotsLeft < 1) return;
    const rows = bestAvailable(entries, b, me(), byId, usage, 8);
    if (!rows.length) return;
    sub('Best available for you');
    side.appendChild(el('p', 'tb-hint', `Not taken, not blocked for you and within your budget, most used first (${teams.length ? `share of ${teams.length.toLocaleString('en-US')} Reg M-D tournament teams` : 'no usage data loaded'}).`));
    const list = el('div', 'dr-list');
    for (const e of rows) list.appendChild(poolRow(e, { compact: true }));
    side.appendChild(list);
  }

  // Analysis tabs over a list of entries (my picks or a plan).
  const ANALYSIS = [['partners', 'Partners'], ['synergy', 'Synergy'], ['types', 'Type chart'], ['speed', 'Speed'], ['gaps', 'Gaps']];
  const anaTab = { mine: 'partners', plan: 'types' };
  function analysis(list, key, host = side) {
    if (!list.length) return;
    const seg = el('div', 'segmented dr-ana-tabs');
    seg.setAttribute('role', 'tablist');
    seg.setAttribute('aria-label', 'Analysis');
    const body = el('div', 'dr-ana');
    for (const [id, label] of ANALYSIS) {
      const t = btn(label, 'tb-toggle');
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(anaTab[key] === id));
      t.setAttribute('aria-pressed', String(anaTab[key] === id));
      t.addEventListener('click', () => { anaTab[key] = id; renderSide(); });
      seg.appendChild(t);
    }
    host.append(seg, body);
    const which = anaTab[key];
    if (which === 'partners') renderPartners(list, body);
    else if (which === 'synergy') renderSynergy(list, body);
    else if (which === 'types') renderTypes(list, body);
    else if (which === 'speed') renderSpeed(list, body);
    else renderGaps(list, body);
  }

  const dataLine = (n) => `From ${n.toLocaleString('en-US')} Reg M-D tournament teams (MetaLens, updated ${ctx.generated || '—'}).`;

  function renderPartners(list, body) {
    if (!teams.length) { body.appendChild(el('p', 'tb-empty', 'No Reg M-D tournament teams loaded yet, so there are no partner numbers.')); return; }
    const withData = list.filter((e) => (usage.get(e.id)?.n || 0) > 0);
    if (!withData.length) { body.appendChild(el('p', 'tb-empty', 'None of these picks are on a Reg M-D tournament team yet.')); return; }
    if (!withData.some((e) => e.id === partnerOf)) partnerOf = withData[0].id;
    const sel = el('select', 'tb-select');
    sel.setAttribute('aria-label', 'Partners of');
    for (const e of withData) sel.appendChild(Object.assign(el('option', null, e.label), { value: e.id }));
    sel.value = partnerOf;
    sel.addEventListener('change', () => { partnerOf = sel.value; renderSide(); });
    const lab = el('label', 'tb-field');
    lab.append(el('span', 'tb-field__label', 'Most often on the same team as'), sel);
    body.appendChild(lab);
    const p = partnersOf(teams, byId.get(partnerOf), entries, 10);
    body.appendChild(el('p', 'tb-hint', `${dataLine(teams.length)} % = share of the ${p.n} teams with ${byId.get(partnerOf).label}.`));
    const ul = el('div', 'dr-list');
    for (const r of p.rows) ul.appendChild(poolRow(r.entry, { compact: true, reason: `${pctTxt(r.pct)} together` }));
    body.appendChild(ul);
  }

  function renderSynergy(list, body) {
    const cands = entries.filter((e) => {
      const s = stateOf(e);
      return s.state === 'open' && !list.includes(e);
    });
    const rows = synergy(ix, list, cands, f)
      .sort((a, b) => b.fit - a.fit || (usePct(b.entry) || 0) - (usePct(a.entry) || 0)).slice(0, 15);
    body.appendChild(el('p', 'tb-hint', 'Pokémon still open to you (not taken, not blocked, within budget) that work with these picks. Reasons quote the move or ability text from the game data.'));
    if (!rows.length) { body.appendChild(el('p', 'tb-empty', 'No open Pokémon match a synergy rule with these picks.')); return; }
    const ul = el('div', 'dr-list');
    for (const r of rows) {
      const why = r.reasons.map((x) => reasonText(x)).join(' ');
      ul.appendChild(poolRow(r.entry, { compact: true, reason: why }));
    }
    body.appendChild(ul);
  }
  function reasonText(x) {
    const m = x.match, p = x.partner;
    const what = (mm) => (mm.kind === 'stats' ? mm.text : `${mm.name}${mm.text ? ` ("${mm.text.replace(/\.$/, '')}")` : ''}`);
    return x.role === 'abuser'
      ? `${x.rule.label}: ${x.with.label} brings ${p.name || 'it'}; this one uses it with ${what(m)}.`
      : `${x.rule.label}: brings ${what(m)} for ${x.with.label}.`;
  }

  function renderTypes(list, body) {
    const rows = typeChart(list);
    body.appendChild(el('p', 'tb-hint', 'Weak = takes more than neutral damage from that attacking type. Mega entries use the Mega\'s types. An immunity ability counts only when it is the only ability.'));
    const tbl = el('table', 'dr-table');
    const thead = el('thead');
    const hr = el('tr');
    for (const h of ['Attack', 'Weak', 'Resist', 'Weak picks']) hr.appendChild(el('th', null, h));
    thead.appendChild(hr);
    const tb = el('tbody');
    for (const r of rows) {
      const tr = el('tr');
      if (r.weak >= 3 && r.resist === 0) tr.className = 'dr-bad';
      const c = el('td');
      c.appendChild(typeBadge(r.type));
      tr.append(c, el('td', null, String(r.weak)), el('td', null, String(r.resist)),
        el('td', 'dr-small', r.cells.map((x, i) => (x.x > 1 ? `${list[i].label}${x.x >= 4 ? ' ×4' : ''}` : null)).filter(Boolean).join(', ')));
      tb.appendChild(tr);
    }
    tbl.append(thead, tb);
    body.appendChild(tbl);
  }

  function renderSpeed(list, body) {
    const bench = entries.filter((e) => !list.includes(e) && usePct(e) != null)
      .sort((a, b) => (usePct(b) || 0) - (usePct(a) || 0)).slice(0, 15);
    body.appendChild(el('p', 'tb-hint', 'Lv50 Speed: neutral nature with 0 Stat Points, and the fastest (32 Stat Points, +Speed nature). Grey rows are the 15 most-used Pokémon in Reg M-D teams.'));
    const rows = [...list.map((e) => ({ e, mine: true })), ...bench.map((e) => ({ e, mine: false }))]
      .map((x) => ({ ...x, s: speedOf(x.e) })).sort((a, b) => b.s.max - a.s.max || b.s.neutral - a.s.neutral);
    const tbl = el('table', 'dr-table');
    const hr = el('tr');
    for (const h of ['Pokémon', 'Base', 'Neutral 0', 'Max']) hr.appendChild(el('th', null, h));
    const thead = el('thead'); thead.appendChild(hr);
    const tb = el('tbody');
    for (const x of rows) {
      const tr = el('tr', x.mine ? 'dr-mine' : 'dr-bench');
      tr.append(el('td', null, x.e.label), el('td', null, String(x.s.base)), el('td', null, String(x.s.neutral)), el('td', null, String(x.s.max)));
      tb.appendChild(tr);
    }
    tbl.append(thead, tb);
    body.appendChild(tbl);
  }

  function renderGaps(list, body) {
    body.appendChild(el('p', 'tb-hint', 'Roles VGC teams usually want, and which picks can bring them (learnset or ability).'));
    const ul = el('ul', 'dr-gaps');
    for (const g of gapCheck(ix, list, f)) {
      const li = el('li', g.by.length ? 'dr-gap dr-gap--ok' : 'dr-gap dr-gap--miss');
      li.append(el('span', 'dr-gap__mark', g.by.length ? '✓' : '○'), el('span', 'dr-gap__label', g.label), el('span', 'dr-small', g.by.length ? g.by.join(', ') : 'missing'));
      ul.appendChild(li);
    }
    body.appendChild(ul);
  }

  // ---- plans ---------------------------------------------------------------------------------------------------
  let compare = false;
  function renderPlans() {
    sub('Plans');
    side.appendChild(el('p', 'tb-hint', `Sketch rosters within ${st.board.budget} points and ${st.board.roster} slots. +Plan in the pool adds to the open plan.`));
    const row = el('div', 'tb-row');
    for (const p of st.plans) {
      const t = btn(p.name, 'tb-toggle');
      t.setAttribute('aria-pressed', String(p.id === st.activePlan && !compare));
      t.addEventListener('click', () => { st.activePlan = p.id; compare = false; save(); renderAll(); });
      row.appendChild(t);
    }
    if (st.plans.length < 5) {
      const add = btn('+ New plan');
      add.addEventListener('click', () => {
        const name = `Plan ${String.fromCharCode(65 + st.plans.length)}`;
        const p = { id: uid(), name, ids: [] };
        st.plans.push(p); st.activePlan = p.id; compare = false; save(); renderAll();
      });
      row.appendChild(add);
    }
    if (st.plans.length > 1) {
      const cmp = btn('Compare', 'tb-toggle');
      cmp.setAttribute('aria-pressed', String(compare));
      cmp.addEventListener('click', () => { compare = !compare; renderSide(); });
      row.appendChild(cmp);
    }
    side.appendChild(row);
    if (compare) { renderCompare(); return; }
    const plan = activePlan();
    const list = plan.ids.map((id) => byId.get(id));
    const name = el('input', 'tb-input');
    name.value = plan.name;
    name.setAttribute('aria-label', 'Plan name');
    name.addEventListener('change', () => { plan.name = name.value.trim().slice(0, 30) || plan.name; save(); renderAll(); });
    const spent = list.reduce((a, e) => a + e.points, 0);
    const nameRow = el('div', 'tb-row');
    nameRow.append(name, el('span', 'tb-muted', `${spent} / ${st.board.budget} points · ${list.length} / ${st.board.roster} slots`));
    side.appendChild(nameRow);
    const ul = el('div', 'dr-list');
    for (const e of list) {
      const r = poolRow(e, { compact: true });
      const rm = btn('Remove', 'tb-btn tb-btn--small', `Remove ${e.label} from ${plan.name}`);
      rm.textContent = 'Remove';
      rm.addEventListener('click', () => togglePlan(e));
      r.querySelector('.dr-row__acts').prepend(rm);
      ul.appendChild(r);
    }
    side.appendChild(ul);
    if (!list.length) side.appendChild(el('p', 'tb-empty', 'Empty. Tap +Plan on Pokémon in the pool.'));
    const acts = el('div', 'tb-row');
    const send = btn('Send to Teambuilder', 'tb-btn tb-btn--primary', `Open ${plan.name} as a box in the Teambuilder`);
    send.textContent = 'Send to Teambuilder';
    send.disabled = !list.length;
    send.addEventListener('click', () => sendToTeambuilder(list, plan.name));
    const del = btn('Delete plan', 'tb-btn tb-btn--danger');
    del.disabled = st.plans.length < 2;
    del.addEventListener('click', () => {
      if (!confirm(`Delete ${plan.name}?`)) return;
      st.plans = st.plans.filter((p) => p !== plan); st.activePlan = st.plans[0].id; save(); renderAll();
    });
    acts.append(send, del);
    side.appendChild(acts);
    analysis(list, 'plan');
  }

  function renderCompare() {
    const tbl = el('table', 'dr-table dr-compare');
    const hr = el('tr');
    hr.appendChild(el('th', null, ''));
    for (const p of st.plans) hr.appendChild(el('th', null, p.name));
    const thead = el('thead'); thead.appendChild(hr);
    const tb = el('tbody');
    const rowOf = (label, fn) => {
      const tr = el('tr');
      tr.appendChild(el('th', null, label));
      for (const p of st.plans) tr.appendChild(el('td', 'dr-small', fn(p.ids.map((id) => byId.get(id)))));
      tb.appendChild(tr);
    };
    rowOf('Points', (l) => `${l.reduce((a, e) => a + e.points, 0)} / ${st.board.budget}`);
    rowOf('Slots', (l) => `${l.length} / ${st.board.roster}`);
    rowOf('Pokémon', (l) => l.map((e) => e.label).join(', ') || '—');
    rowOf('Taken already', (l) => l.filter((e) => { const o = ownerOf(st.board, e.id); return o && o !== me(); }).map((e) => e.label).join(', ') || 'none');
    rowOf('Shared weaknesses', (l) => typeChart(l).filter((r) => r.weak >= 3 && r.resist === 0).map((r) => r.type).join(', ') || 'none');
    rowOf('Missing roles', (l) => (l.length ? gapCheck(ix, l, f).filter((g) => !g.by.length).map((g) => g.label).join(', ') || 'none' : '—'));
    tbl.append(thead, tb);
    const scroll = el('div', 'dr-scroll');
    scroll.appendChild(tbl);
    side.appendChild(scroll);
  }

  // ---- board (drafted by player) + history ---------------------------------------------------------------------
  function renderBoard() {
    const b = board();
    sub('Drafted by player');
    const grid = el('div', 'dr-players');
    for (const p of b.players) {
      const card = el('div', 'dr-player');
      const bud = budgetOf(b, p.id, byId);
      const h = el('div', 'dr-player__head');
      h.append(el('strong', null, p.name + (p.id === me() ? ' (you)' : '')), el('span', 'tb-muted', `${bud.spent} pts · ${bud.count}/${b.roster} · ${bud.left} left`));
      card.appendChild(h);
      const ul = el('ul', 'dr-player__list');
      for (const e of picksOf(b, p.id, byId)) {
        const li = el('li');
        li.append(el('span', null, e.label), el('span', 'dr-pts dr-pts--small', String(e.points)));
        if (!readOnly()) {
          const x = btn('✕', 'tb-btn tb-btn--small tb-btn--icon', `Release ${e.label}`);
          x.addEventListener('click', () => release(e.id));
          li.appendChild(x);
        }
        ul.appendChild(li);
      }
      if (!ul.children.length) ul.appendChild(el('li', 'tb-muted', 'No picks'));
      card.appendChild(ul);
      const picks = picksOf(b, p.id, byId);
      if (picks.length) {
        const acts = el('div', 'tb-row dr-player__acts');
        const scout = btn('Scout', 'tb-btn tb-btn--small', `Type chart, speed and roles of ${p.name}'s picks`);
        scout.addEventListener('click', () => openScout(p.name, picks));
        acts.append(scout, copyButtons(picks, p.name));
        for (const x of acts.querySelectorAll('.tb-btn')) x.classList.add('tb-btn--small');
        card.appendChild(acts);
      }
      grid.appendChild(card);
    }
    side.appendChild(grid);
    if (readOnly()) return;
    sub('Pick history');
    const hist = el('ol', 'dr-history');
    for (const h of st.history.slice(-30).reverse()) {
      const e = byId.get(h.e);
      const when = new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const text = h.op === 'take' ? `${playerName(h.p)} took ${e?.label}` : h.op === 'release' ? `${e?.label} released by ${playerName(h.p)}` : `Pasted list: ${h.list.length} marked taken`;
      hist.appendChild(el('li', null, `${when} · ${text}`));
    }
    if (!hist.children.length) hist.appendChild(el('li', 'tb-muted', 'Nothing yet.'));
    side.appendChild(hist);
  }

  function renderSource() {
    sourceLine.textContent = '';
    sourceLine.append(`League list: ${preset.source}, ${entries.length} entries, ${preset.budget}-point budget. Legal data: Pokémon Showdown (MIT). Usage and partners: MetaLens Reg M-D tournament team sheets. Boards are saved only in this browser.`);
    if (unmatched.length || illegal.length) {
      const d = el('details', 'dr-unmatched');
      d.appendChild(el('summary', null, `${unmatched.length} names not matched, ${illegal.length} not legal in Reg M-D`));
      if (unmatched.length) d.appendChild(el('p', null, `Not matched (left out, never guessed): ${unmatched.map((u) => `${u.label} (${u.points})`).join(', ')}`));
      if (illegal.length) d.appendChild(el('p', null, `Not legal in Reg M-D: ${illegal.map((u) => u.label).join(', ')}`));
      sourceLine.appendChild(d);
    }
  }

  // ---- dialogs -------------------------------------------------------------------------------------------------
  function openDialog(title, fill) {
    dlg.innerHTML = '';
    const head = el('div', 'tb-dialog__head');
    head.append(el('h3', 'dr-h', title));
    const x = btn('✕', 'tb-btn tb-btn--icon', 'Close');
    x.addEventListener('click', () => dlg.close());
    head.appendChild(x);
    const body = el('div', 'tb-dialog__body');
    dlg.append(head, body);
    fill(body);
    if (!dlg.open) dlg.showModal();
  }

  // Opponent scouting: the same type chart, speed and role checks, for anyone's picks.
  function openScout(name, picks) {
    openDialog(`Scout · ${name}`, (body) => {
      body.appendChild(el('p', 'tb-hint', `${picks.length} ${picks.length === 1 ? 'pick' : 'picks'}: ${picks.map((e) => e.label).join(', ')}.`));
      body.appendChild(el('h4', 'dr-h dr-h--small', 'Type chart'));
      renderTypes(picks, body);
      body.appendChild(el('h4', 'dr-h dr-h--small', 'Speed'));
      renderSpeed(picks, body);
      body.appendChild(el('h4', 'dr-h dr-h--small', 'Roles'));
      renderGaps(picks, body);
    });
  }

  function openPlayers() {
    openDialog('Players', (body) => {
      const draw = () => {
        body.innerHTML = '';
        body.appendChild(el('p', 'tb-hint', 'Everyone in your league. Picks are saved per player on this board.'));
        for (const p of st.board.players) {
          const row = el('div', 'tb-row');
          const inp = el('input', 'tb-input');
          inp.value = p.name;
          inp.setAttribute('aria-label', 'Player name');
          inp.addEventListener('change', () => { p.name = inp.value.trim().slice(0, 40) || p.name; save(); renderAll(); });
          const count = picksOf(st.board, p.id, byId).length;
          const rm = btn('Remove', 'tb-btn tb-btn--small tb-btn--danger', count ? 'Release their picks first' : `Remove ${p.name}`);
          rm.textContent = 'Remove';
          rm.disabled = count > 0 || st.board.players.length < 2;
          rm.addEventListener('click', () => {
            st.board.players = st.board.players.filter((x) => x !== p);
            if (st.board.me === p.id) st.board.me = st.board.players[0].id;
            save(); renderAll(); draw();
          });
          row.append(inp, el('span', 'tb-muted', `${count} picks`), rm);
          body.appendChild(row);
        }
        const add = el('div', 'tb-row');
        const inp = el('input', 'tb-input');
        inp.placeholder = 'New player name';
        inp.setAttribute('aria-label', 'New player name');
        const b = btn('Add player', 'tb-btn tb-btn--primary');
        const go = () => {
          const n = inp.value.trim().slice(0, 40);
          if (!n || st.board.players.length >= 24) return;
          st.board.players.push({ id: uid(), name: n });
          save(); renderAll(); draw();
          body.querySelector('input[placeholder="New player name"]')?.focus();
        };
        b.addEventListener('click', go);
        inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); });
        add.append(inp, b);
        body.appendChild(add);
      };
      draw();
    });
  }

  function openPaste() {
    openDialog('Paste a list', (body) => {
      body.appendChild(el('p', 'tb-hint', 'One name per line (or comma separated), spelled as on the league list or as in Showdown. Names that match exactly are marked taken; anything else is listed back, never guessed.'));
      const ta = el('textarea', 'tb-input dr-paste');
      ta.rows = 8;
      ta.setAttribute('aria-label', 'Names to mark as taken');
      const who = el('select', 'tb-select');
      who.setAttribute('aria-label', 'Taken by');
      for (const p of st.board.players) who.appendChild(Object.assign(el('option', null, p.name), { value: p.id }));
      const go = btn('Mark as taken', 'tb-btn tb-btn--primary');
      const out = el('div', 'dr-paste-out');
      go.addEventListener('click', () => {
        const { matched, unknown } = matchPasted(ta.value, entries);
        const pid = who.value;
        const done = [], skipped = [];
        for (const e of matched) {
          if (ownerOf(st.board, e.id)) { skipped.push(`${e.label} (already taken)`); continue; }
          const why = blockReason(picksOf(st.board, pid, byId), e);
          if (why) { skipped.push(`${e.label} (${why})`); continue; }
          st.board.picks.push({ e: e.id, p: pid, t: Date.now() });
          done.push(e.id);
        }
        if (done.length) st.history.push({ op: 'bulk', list: done, t: Date.now() });
        save(); renderAll();
        out.innerHTML = '';
        out.appendChild(el('p', null, `Marked ${done.length} as taken by ${playerName(pid)}.`));
        if (skipped.length) out.appendChild(el('p', null, `Skipped: ${skipped.join(', ')}`));
        if (unknown.length) out.appendChild(el('p', 'tb-bad', `Not on the league list (check the spelling): ${unknown.join(', ')}`));
      });
      const row = el('div', 'tb-row');
      const lab = el('label', 'tb-field');
      lab.append(el('span', 'tb-field__label', 'Taken by'), who);
      row.append(lab, go);
      body.append(ta, row, out);
      ta.focus();
    });
  }

  // ---- Teambuilder hand-off ------------------------------------------------------------------------------------
  function sendToTeambuilder(list, name) {
    let lib;
    try { lib = JSON.parse(localStorage.getItem(TB_KEY) || 'null'); } catch { lib = null; }
    if (!lib || !Array.isArray(lib.docs)) lib = { v: 1, docs: [], current: null };
    let filled = 0;
    const sets = list.map((e) => {
      const r = draftSet(ix, e, f, teams);
      if (r.filled) filled++;
      return r.set;
    });
    const doc = { id: uid(), kind: 'box', format: FORMAT, name: name.slice(0, 40), sets, updated: Date.now() };
    lib.docs.push(doc);
    lib.current = doc.id;
    try { localStorage.setItem(TB_KEY, JSON.stringify(lib)); } catch { toast('Could not save the box in this browser.', { type: 'error' }); return; }
    ctx.store.set({ tool: 'teambuilder' });
    toast(`${name} is in the Teambuilder as a box. Megas are locked to their stones. ${filled} of ${sets.length} start on the most common Reg M-D set (Stat Points and natures are yours to add).`, { duration: 7000 });
  }

  return { show() { if (ix) renderAll(); } };
}

export default { id: 'draft', mount: mountDraft };
