// Draft tab (header tool): a points draft board for Reg M-D. One board per browser (localStorage), nothing leaves the
// device except a read-only snapshot link the user chooses to share. Rules and analysis live in lib/draft.js.
import { plural } from '../lib/plural.js';
import { indexData, toID } from '../lib/teambuilder.js';
import {
  resolveEntries, ownerOf, picksOf, budgetOf, statusOf, blockReason, matchPasted, encodeBoard, decodeBoard,
  typeChart, gapCheck, speedOf, entryUsage, partnersOf, synergy, draftSet, showdownText, rosterText, bestAvailable,
  wishNext, moveItem, parseTags, allTags, noteMatches, compareRows, draftOrder,
  fixUsageKeys, backupOf, readBackup, hitsType, answers, entrySetUsage, teamCardData,
} from '../lib/draft.js';
import { drawTeamCard } from './draft-card.js';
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
    wishlist: [], notes: {}, order: { snake: true, offset: 0 },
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
  let query = '', typeFilter = '', tagFilter = '', tab = 'pool', sideTab = 'mine', partnerOf = '';
  let hitType = '', answerOf = ''; // coverage filters (not saved)
  let usedMoves = new Map(); // entry id -> Set of move names real Reg M-D sheets use (names the best move in a reason)
  let cmp = []; // entry ids picked for side-by-side compare (not saved)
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
    st.wishlist = (Array.isArray(st.wishlist) ? st.wishlist : []).filter((id) => byId.has(id));
    if (!st.notes || typeof st.notes !== 'object') st.notes = {};
    for (const id of Object.keys(st.notes)) if (!byId.has(id)) delete st.notes[id];
    st.order = { snake: st.order?.snake !== false, offset: Number(st.order?.offset) || 0 };
    const q = new URLSearchParams(location.search).get('board');
    if (q) {
      shared = decodeBoard(q, byId);
      if (!shared) toast('That share link could not be read.', { type: 'error' });
    }
    loading.remove();
    renderAll();
    ctx.loadTeams(lg.format).then((d) => {
      teams = fixUsageKeys(ix, f, d?.teams || []);
      usage = entryUsage(teams, entries);
      usedMoves = new Map();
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
  const usedOf = (e) => {
    if (!teams.length) return null;
    if (!usedMoves.has(e.id)) usedMoves.set(e.id, new Set(entrySetUsage(teams, e).moves.keys()));
    return usedMoves.get(e.id);
  };
  const spriteKey = (e) => (e.mega ? e.megaNames[0] : e.species[0]);
  const activePlan = () => st.plans.find((p) => p.id === st.activePlan) || st.plans[0];

  function take(e, pid) {
    if (readOnly() || ownerOf(st.board, e.id)) return;
    const reason = blockReason(picksOf(st.board, pid, byId), e);
    if (reason) { toast(`${playerName(pid)} can't take ${e.label}: ${reason.replace(/^You have/, 'has')}.`, { type: 'error' }); return; }
    const b = budgetOf(st.board, pid, byId);
    const warn = !b.slotsLeft ? `roster already has ${b.count} of ${st.board.roster}` : e.points > b.maxNext ? `${playerName(pid)} could no longer fill the roster at 1 point a slot` : '';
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
    let msg = 'Undone.';
    if (h.op === 'take') { st.board.picks = st.board.picks.filter((x) => x.e !== h.e); msg = `Undone: ${byId.get(h.e)?.label} is back in the pool.`; }
    else if (h.op === 'release') {
      const owner = ownerOf(st.board, h.e);
      if (owner) msg = `Can't undo: ${byId.get(h.e)?.label} now belongs to ${playerName(owner)}.`;
      else { st.board.picks.push({ e: h.e, p: h.p, t: h.t }); msg = `Undone: ${byId.get(h.e)?.label} is back with ${playerName(h.p)}.`; }
    } else if (h.op === 'bulk') { st.board.picks = st.board.picks.filter((x) => !h.list.includes(x.e)); msg = `Undone: ${h.list.length} pasted picks removed.`; }
    save(); renderAll();
    toast(msg, msg.startsWith("Can't") ? { type: 'error' } : undefined);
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
  function toggleWish(e) {
    const on = st.wishlist.includes(e.id);
    st.wishlist = on ? st.wishlist.filter((x) => x !== e.id) : [...st.wishlist, e.id];
    save(); renderAll();
    if (!on) toast(`${e.label} is #${st.wishlist.length} on your wishlist.`);
  }
  function toggleCmp(e) {
    if (cmp.includes(e.id)) cmp = cmp.filter((x) => x !== e.id);
    else if (cmp.length >= 4) { toast('Compare up to 4 at a time.', { type: 'error' }); return; }
    else cmp = [...cmp, e.id];
    renderPool();
  }
  const nextWish = () => (readOnly() ? null : wishNext(st.wishlist, st.board, me(), byId));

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
      '☆ adds a Pokémon to your ordered wishlist; the first one still open to you is marked Next. ✎ keeps a note and tags, ⇄ picks up to 4 to compare side by side.',
      'Super effective vs and Answers filter the pool by real movepools and types; each row says why it matches.',
      'Board sets the draft order (snake or straight) and shows who is on the clock.',
      'Team card saves a picture of a roster to post in the group chat.',
      'Everything stays in this browser. Share board makes a read-only link of the picks; Backup saves the whole board as a file to move it to another device.',
    ]) ol.appendChild(el('li', null, t));
    howto.append(head, ol);
  }

  function renderBanner() {
    banner.innerHTML = '';
    if (!shared) return;
    banner.append(el('p', null, `Shared board, read only: ${plural(shared.picks.length, 'pick')} by ${plural(shared.players.length, 'player')}.${shared.dropped ? ` ${plural(shared.dropped, 'unknown pick was', 'unknown picks were')} left out.` : ''}`));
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
      if (bud.over) stats.appendChild(stat(`pick${bud.over === 1 ? '' : 's'} over ${b.roster}`, bud.over, 'bad'));
      stats.append(
        stat('points left', bud.left, bud.left < bud.slotsLeft || bud.left < 0 ? 'bad' : ''),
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
      const info = el('div', 'dr-bar__info');
      const clock = clockOf();
      if (clock) {
        const c = el('p', `dr-clock${clock.cur?.pid === me() ? ' dr-clock--you' : ''}`);
        c.textContent = clock.cur ? `On the clock: ${playerName(clock.cur.pid)}${clock.cur.pid === me() ? ' (you)' : ''} · round ${clock.cur.round}, pick ${clock.cur.n}` : 'Draft order complete.';
        info.appendChild(c);
      }
      const nw = nextWish();
      if (nw) {
        const w = el('p', 'dr-nextwish');
        w.append(el('span', null, `Next on your wishlist: ${nw.label} (${nw.points})`));
        const tk = btn('Take', 'tb-btn tb-btn--primary tb-btn--small', `Take ${nw.label} (${nw.points} points)`);
        tk.textContent = 'Take';
        tk.addEventListener('click', () => take(nw, me()));
        w.appendChild(tk);
        info.appendChild(w);
      } else if (st.wishlist.length) info.appendChild(el('p', 'dr-nextwish tb-muted', 'Nothing on your wishlist is still open to you.'));
      const bud = budgetOf(b, me(), byId);
      if (bud.over) info.appendChild(el('p', 'tb-bad dr-small', `You have ${plural(bud.count, 'pick')} but the roster is now ${b.roster}. Release ${bud.over} to fit, or switch back to ${plural(bud.count, 'pick')}.`));
      if (info.children.length) bar.appendChild(info);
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
      const backup = btn('Backup', 'tb-btn', 'Save the whole board to a file, or restore one');
      backup.textContent = 'Backup';
      backup.addEventListener('click', openBackup);
      acts.append(players, paste, share, backup, und, reset);
    }
  }

  const TABS = [['pool', 'Pool'], ['mine', 'My team'], ['wish', 'Wishlist'], ['plans', 'Plans'], ['board', 'Board']];
  function renderTabs() {
    tabs.innerHTML = '';
    for (const [id, label] of TABS) {
      if (readOnly() && (id === 'mine' || id === 'plans' || id === 'wish')) continue;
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
    for (const [v, l] of [['cost', 'By cost (tiers)'], ['usage', 'By usage'], ['value', 'Bargains (a guide)'], ['az', 'A to Z']]) sortSel.appendChild(Object.assign(el('option', null, l), { value: v }));
    sortSel.value = st.sort;
    const hide = btn(st.hideTaken ? 'Taken: hidden' : 'Taken: greyed', 'tb-toggle', 'Grey out or hide taken Pokémon');
    hide.textContent = st.hideTaken ? 'Taken: hidden' : 'Taken: greyed';
    hide.setAttribute('aria-pressed', String(st.hideTaken));
    head.append(search, typeSel, sortSel);
    const tags = readOnly() ? [] : allTags(st.notes);
    if (tagFilter && !tags.includes(tagFilter)) tagFilter = '';
    let tagSel = null;
    if (tags.length) {
      tagSel = el('select', 'tb-select');
      tagSel.setAttribute('aria-label', 'Tag');
      tagSel.appendChild(Object.assign(el('option', null, 'Any tag'), { value: '' }));
      for (const t of tags) tagSel.appendChild(Object.assign(el('option', null, `#${t}`), { value: t }));
      tagSel.value = tagFilter;
      head.appendChild(tagSel);
    }
    head.appendChild(hide);
    pool.appendChild(head);
    // Coverage filters: "super effective vs a type" and "answers a Pokémon", from real movepools and types.
    const cov = el('div', 'dr-pool__head dr-cov');
    const hitSel = el('select', 'tb-select');
    hitSel.setAttribute('aria-label', 'Has a move super effective vs');
    hitSel.appendChild(Object.assign(el('option', null, 'Super effective vs…'), { value: '' }));
    for (const t of Object.keys(TYPE_COLORS)) hitSel.appendChild(Object.assign(el('option', null, `Super effective vs ${t}`), { value: t }));
    hitSel.value = hitType;
    const ans = el('input', 'tb-input dr-ans');
    ans.type = 'search';
    ans.placeholder = 'Answers… (a Pokémon)';
    ans.setAttribute('aria-label', 'Answers this Pokémon: resists its STAB types or hits it super effectively');
    ans.setAttribute('list', 'dr-ans-list');
    ans.value = byId.get(answerOf)?.label || '';
    const dl = el('datalist');
    dl.id = 'dr-ans-list';
    for (const e of [...entries].sort((a, b) => a.label.localeCompare(b.label))) dl.appendChild(Object.assign(el('option'), { value: e.label }));
    cov.append(hitSel, ans, dl);
    pool.appendChild(cov);
    if (cmp.length) {
      const cb = el('div', 'tb-row dr-cmpbar');
      cb.append(el('span', 'dr-small', `Compare: ${cmp.map((id) => byId.get(id).label).join(', ')}`));
      const go = btn(`Compare ${cmp.length}`, 'tb-btn tb-btn--primary tb-btn--small', 'Show the picked Pokémon side by side');
      go.textContent = `Compare ${cmp.length}`;
      go.disabled = cmp.length < 2;
      go.addEventListener('click', openCompare);
      const clr = btn('Clear', 'tb-btn tb-btn--small', 'Clear the compare picks');
      clr.textContent = 'Clear';
      clr.addEventListener('click', () => { cmp = []; renderPool(); });
      cb.append(go, clr);
      pool.appendChild(cb);
    }
    const hint = el('p', 'tb-hint dr-sorthint');
    const count = el('p', 'tb-count');
    const list = el('div', 'dr-list');
    list.setAttribute('role', 'list');
    pool.append(hint, count, list);
    const draw = () => {
      list.innerHTML = '';
      const qq = toID(query);
      const notes = readOnly() ? {} : st.notes;
      let rows = entries.filter((e) => (!qq || e.id.includes(qq) || e.species.some((n) => toID(n).includes(qq)) || noteMatches(notes[e.id], qq, toID))
        && (!typeFilter || e.types.includes(typeFilter))
        && (!tagFilter || (notes[e.id]?.tags || []).includes(tagFilter)));
      if (st.hideTaken) rows = rows.filter((e) => !ownerOf(board(), e.id) || ownerOf(board(), e.id) === me());
      const reasons = new Map();
      const target = byId.get(answerOf);
      let both = 0;
      if (hitType || target) {
        rows = rows.filter((e) => {
          const why = [];
          if (hitType) { const h = hitsType(ix, e, f, hitType, usedOf(e)); if (!h) return false; why.push(h.reason); }
          if (target) {
            const a = answers(ix, e, target, f, usedOf(e));
            if (!a) return false;
            if (a.resists && a.hit) both++;
            why.push(a.reason);
          }
          reasons.set(e.id, why.join(' · '));
          return true;
        });
      }
      const u = (e) => usePct(e) || 0;
      if (st.sort === 'usage') rows.sort((a, b) => u(b) - u(a) || b.points - a.points);
      else if (st.sort === 'value') rows.sort((a, b) => u(b) / b.points - u(a) / a.points || a.points - b.points);
      else if (st.sort === 'az') rows.sort((a, b) => a.label.localeCompare(b.label));
      else rows.sort((a, b) => b.points - a.points || u(b) - u(a) || a.label.localeCompare(b.label));
      const open = rows.filter((e) => !ownerOf(board(), e.id)).length;
      count.textContent = `${rows.length} shown · ${open} still available${target ? ` · ${both} both resist ${target.label}'s STAB types and hit it super effectively` : ''}`;
      hint.hidden = st.sort !== 'value';
      hint.textContent = st.sort === 'value' ? `A guide only: share of Reg M-D tournament teams divided by points. It ignores roles, sets and your own team${teams.length ? '' : ' (usage is still loading)'}.` : '';
      let tier = null;
      for (const e of rows) {
        if (st.sort === 'cost' && e.points !== tier) {
          tier = e.points;
          const h = el('div', 'dr-tier', `${tier} point${tier === 1 ? '' : 's'}`);
          h.setAttribute('role', 'presentation');
          list.appendChild(h);
        }
        list.appendChild(poolRow(e, { reason: reasons.get(e.id) || '' }));
      }
      if (!rows.length) list.appendChild(el('p', 'tb-empty', 'Nothing matches. Clear the search or a filter.'));
    };
    hitSel.addEventListener('change', () => { hitType = hitSel.value; draw(); });
    const pickAnswer = () => {
      const v = toID(ans.value);
      const e = v ? entries.find((x) => toID(x.label) === v || x.id === v) : null;
      if (!v) { if (answerOf) { answerOf = ''; draw(); } return; }
      if (e && e.id !== answerOf) { answerOf = e.id; draw(); }
    };
    ans.addEventListener('input', pickAnswer);
    ans.addEventListener('change', pickAnswer);
    search.addEventListener('input', () => { query = search.value; draw(); });
    typeSel.addEventListener('change', () => { typeFilter = typeSel.value; draw(); });
    tagSel?.addEventListener('change', () => { tagFilter = tagSel.value; draw(); });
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
    const wishPos = readOnly() ? -1 : st.wishlist.indexOf(e.id);
    const isNext = wishPos >= 0 && nextWish() === e;
    if (isNext) r.classList.add('dr-row--next');
    const note = readOnly() ? null : st.notes[e.id];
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
    if (isNext) sub.appendChild(el('span', 'dr-flag dr-flag--next', 'Next on your wishlist'));
    else if (wishPos >= 0) sub.appendChild(el('span', 'dr-flag dr-flag--wish', `Wishlist #${wishPos + 1}`));
    if (inPlan) sub.appendChild(el('span', 'dr-flag dr-flag--plan', `In ${activePlan().name}`));
    if (e.mega) sub.appendChild(el('span', 'dr-flag', `Holds ${e.stone}`));
    if (e.note) sub.appendChild(el('span', 'dr-flag', e.note));
    if (reason) sub.appendChild(el('span', 'dr-reason', reason));
    for (const t of note?.tags || []) sub.appendChild(el('span', 'dr-tag', `#${t}`));
    info.appendChild(sub);
    if (note?.text) info.appendChild(el('p', 'dr-note', note.text));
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
      const wi = btn(wishPos >= 0 ? '★' : '☆', 'tb-btn tb-btn--small tb-btn--icon dr-wishbtn', wishPos >= 0 ? `Remove ${e.label} from your wishlist` : `Add ${e.label} to your wishlist`);
      wi.setAttribute('aria-pressed', String(wishPos >= 0));
      wi.addEventListener('click', () => toggleWish(e));
      acts.appendChild(wi);
      if (!compact) {
        const nb = btn('✎', 'tb-btn tb-btn--small tb-btn--icon', `Note and tags for ${e.label}`);
        if (note) nb.classList.add('dr-has');
        nb.addEventListener('click', () => openNote(e));
        const cb = btn('⇄', 'tb-btn tb-btn--small tb-btn--icon', cmp.includes(e.id) ? `Remove ${e.label} from compare` : `Pick ${e.label} to compare`);
        cb.setAttribute('aria-pressed', String(cmp.includes(e.id)));
        cb.addEventListener('click', () => toggleCmp(e));
        acts.append(nb, cb);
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
    else if (which === 'wish') renderWish();
    else if (which === 'plans') renderPlans();
    else renderBoard();
  }

  function sub(label) { const h = el('h3', 'dr-h', label); side.appendChild(h); return h; }

  function renderWish() {
    sub('Wishlist');
    side.appendChild(el('p', 'tb-hint', 'Your targets in order. ☆ in the pool adds one. The first one still open to you is marked Next, here, in the pool and in the bar above.'));
    const nw = nextWish();
    if (!st.wishlist.length) { side.appendChild(el('p', 'tb-empty', 'Empty. Tap ☆ on Pokémon in the pool.')); return; }
    const list = el('div', 'dr-list');
    st.wishlist.forEach((id, i) => {
      const e = byId.get(id);
      const r = poolRow(e, { compact: true });
      r.querySelector('.dr-row__name').prepend(el('span', 'dr-wishnum', `${i + 1}.`));
      const a = r.querySelector('.dr-row__acts');
      const up = btn('↑', 'tb-btn tb-btn--small tb-btn--icon', `Move ${e.label} up`);
      up.disabled = i === 0;
      up.addEventListener('click', () => { st.wishlist = moveItem(st.wishlist, i, -1); save(); renderAll(); });
      const dn = btn('↓', 'tb-btn tb-btn--small tb-btn--icon', `Move ${e.label} down`);
      dn.disabled = i === st.wishlist.length - 1;
      dn.addEventListener('click', () => { st.wishlist = moveItem(st.wishlist, i, 1); save(); renderAll(); });
      a.prepend(up, dn);
      list.appendChild(r);
    });
    side.appendChild(list);
    const spent = st.wishlist.map((id) => byId.get(id)).filter((e) => statusOf(st.board, e, me(), byId).state === 'open').reduce((acc, e) => acc + e.points, 0);
    side.appendChild(el('p', 'tb-muted', `${nw ? `Next: ${nw.label}. ` : 'Nothing here is open to you right now. '}Still open on the list: ${spent} points in total, ${budgetOf(st.board, me(), byId).left} left in your budget.`));
    const row = el('div', 'tb-row');
    const clr = btn('Clear taken', 'tb-btn', 'Remove entries other players took');
    clr.textContent = 'Clear taken';
    clr.addEventListener('click', () => {
      st.wishlist = st.wishlist.filter((id) => { const o = ownerOf(st.board, id); return !o || o === me(); });
      save(); renderAll();
    });
    row.appendChild(clr);
    side.appendChild(row);
  }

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
    const card = btn('Team card', 'tb-btn', 'A picture of these picks to post in the group chat');
    card.textContent = 'Team card';
    card.addEventListener('click', () => openTeamCard(name, list));
    wrap.append(roster, sd, card);
    return wrap;
  }

  // Team card: a PNG of a roster (names, types, points, total). Text only: Pokémon sprites belong to their owners
  // and are only shown from Showdown's server, never copied into a file.
  function openTeamCard(name, list) {
    openDialog(`Team card · ${name}`, (body) => {
      const data = teamCardData(name, list, board().budget);
      const cs = getComputedStyle(document.documentElement);
      const canvas = drawTeamCard(data, (v, d) => cs.getPropertyValue(v).trim() || d, TYPE_COLORS, getComputedStyle(document.body).fontFamily);
      const url = canvas.toDataURL('image/png');
      const img = el('img', 'dr-cardimg');
      img.src = url;
      img.alt = `Team card: ${data.rows.map((r) => `${r.label} (${r.points})`).join(', ')}; ${data.spent} of ${data.budget} points`;
      const file = `${toID(name) || 'team'}-draft.png`;
      const row = el('div', 'tb-row');
      const dl = btn('Download PNG', 'tb-btn tb-btn--primary');
      dl.addEventListener('click', () => { const a = el('a'); a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove(); });
      row.appendChild(dl);
      if (navigator.canShare) {
        canvas.toBlob((blob) => {
          const f2 = blob && new File([blob], file, { type: 'image/png' });
          if (!f2 || !navigator.canShare({ files: [f2] })) return;
          const sh = btn('Share', 'tb-btn');
          sh.addEventListener('click', () => navigator.share({ files: [f2], title: `${name}'s draft` }).catch(() => {}));
          row.appendChild(sh);
        }, 'image/png');
      }
      body.append(el('p', 'tb-hint', 'Names, types and points of the picks, most expensive first. On a phone you can also press and hold the picture to save it.'), img, row);
    });
  }

  // Backup: the whole board (players, picks, roster, budget), plans, wishlist, notes and order as one file.
  function openBackup() {
    openDialog('Backup and restore', (body) => {
      body.appendChild(el('p', 'tb-hint', 'Save this board as a file to move it to another phone or computer, then restore it there. The file holds your players, picks, plans, wishlist, notes and draft order. It stays on your device: nothing is uploaded.'));
      const row = el('div', 'tb-row');
      const save1 = btn('Download backup', 'tb-btn tb-btn--primary');
      save1.addEventListener('click', () => {
        const text = JSON.stringify(backupOf(st), null, 1);
        const a = el('a');
        a.href = `data:application/json;charset=utf-8,${encodeURIComponent(text)}`;
        a.download = `metalens-draft-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        toast('Backup saved.');
      });
      const input = el('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.hidden = true;
      const load = btn('Restore from file', 'tb-btn');
      load.addEventListener('click', () => input.click());
      const out = el('div', 'dr-paste-out');
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        if (file.size > 2_000_000) { out.textContent = 'That file is too big to be a draft backup.'; return; }
        const r = readBackup(await file.text(), byId);
        if (!r) { out.textContent = 'That file is not a MetaLens draft backup.'; return; }
        const summary = `${plural(r.board.players.length, 'player')}, ${plural(r.board.picks.length, 'pick')}, ${plural(r.plans.length, 'plan')}, ${r.wishlist.length} on the wishlist, ${plural(Object.keys(r.notes).length, 'note')}`;
        if (!confirm(`Replace this board with the backup${r.saved ? ` from ${r.saved.slice(0, 10)}` : ''}?\n${summary}.`)) return;
        Object.assign(st, { board: r.board, plans: r.plans.length ? r.plans : [{ id: uid(), name: 'Plan A', ids: [] }], wishlist: r.wishlist, notes: r.notes, order: r.order, history: [] });
        st.activePlan = st.plans.some((p) => p.id === r.activePlan) ? r.activePlan : st.plans[0].id;
        save(); renderAll();
        toast(`Restored: ${summary}.${r.dropped ? ` ${plural(r.dropped, 'unknown item was', 'unknown items were')} left out.` : ''}`, { duration: 7000 });
        dlg.close();
      });
      row.append(save1, load, input);
      body.append(row, out);
    });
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
    body.appendChild(el('p', 'tb-hint', `${dataLine(teams.length)} % = share of the ${plural(p.n, 'team')} with ${byId.get(partnerOf).label}.`));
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
    const planOver = list.length > st.board.roster || spent > st.board.budget;
    nameRow.append(name, el('span', planOver ? 'tb-bad' : 'tb-muted', `${spent} / ${st.board.budget} points · ${list.length} / ${st.board.roster} slots${planOver ? ' (over: remove some)' : ''}`));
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
  function clockOf() {
    const b = board();
    if (b.players.length < 2) return null;
    const order = draftOrder(b.players.map((p) => p.id), b.roster, st.order.snake);
    const i = Math.min(Math.max(b.picks.length + st.order.offset, 0), order.length);
    return { order, i, cur: order[i] || null };
  }
  function renderOrder() {
    const clock = clockOf();
    sub('Draft order');
    if (!clock) { side.appendChild(el('p', 'tb-hint', 'Add your league mates under Players to set a draft order.')); return; }
    side.appendChild(el('p', 'tb-hint', `${st.order.snake ? 'Snake: the order reverses every round.' : 'Straight: the same order every round.'} The next pick is counted from the picks on this board; use Back or Skip if you enter picks out of order.`));
    const row = el('div', 'tb-row');
    const seg = el('div', 'segmented');
    for (const [v, l] of [[true, 'Snake'], [false, 'Straight']]) {
      const t = btn(l, 'tb-toggle');
      t.setAttribute('aria-pressed', String(st.order.snake === v));
      t.addEventListener('click', () => { st.order.snake = v; save(); renderAll(); });
      seg.appendChild(t);
    }
    const back = btn('Back a pick', 'tb-btn tb-btn--small', 'Move the clock back one pick');
    back.textContent = 'Back a pick';
    back.disabled = clock.i <= 0;
    back.addEventListener('click', () => { st.order.offset--; save(); renderAll(); });
    const skip = btn('Skip', 'tb-btn tb-btn--small', 'Move the clock on one pick');
    skip.textContent = 'Skip';
    skip.disabled = !clock.cur;
    skip.addEventListener('click', () => { st.order.offset++; save(); renderAll(); });
    row.append(seg, back, skip);
    if (st.order.offset) {
      const rs = btn('Reset', 'tb-btn tb-btn--small', 'Count the clock from the picks again');
      rs.textContent = 'Reset';
      rs.addEventListener('click', () => { st.order.offset = 0; save(); renderAll(); });
      row.appendChild(rs);
    }
    side.appendChild(row);
    const ol = el('ol', 'dr-order');
    st.board.players.forEach((p, i) => {
      const li = el('li', clock.cur?.pid === p.id ? 'dr-order__cur' : null);
      li.append(el('span', null, p.name + (p.id === me() ? ' (you)' : '')));
      const up = btn('↑', 'tb-btn tb-btn--small tb-btn--icon', `Move ${p.name} earlier`);
      up.disabled = i === 0;
      up.addEventListener('click', () => { st.board.players = moveItem(st.board.players, i, -1); save(); renderAll(); });
      const dn = btn('↓', 'tb-btn tb-btn--small tb-btn--icon', `Move ${p.name} later`);
      dn.disabled = i === st.board.players.length - 1;
      dn.addEventListener('click', () => { st.board.players = moveItem(st.board.players, i, 1); save(); renderAll(); });
      li.append(up, dn);
      ol.appendChild(li);
    });
    side.appendChild(ol);
    if (clock.cur) {
      const next = clock.order.slice(clock.i, clock.i + 6);
      const ul = el('ul', 'dr-upnext');
      for (const x of next) ul.appendChild(el('li', x === clock.cur ? 'dr-order__cur' : null, `Pick ${x.n} (round ${x.round}): ${playerName(x.pid)}${x.pid === me() ? ' (you)' : ''}`));
      side.appendChild(ul);
      const mine = clock.order.slice(clock.i).find((x) => x.pid === me());
      if (mine) side.appendChild(el('p', 'tb-muted', mine === clock.cur ? 'You are on the clock.' : `Your next pick: pick ${mine.n}, ${plural(mine.n - clock.cur.n, 'pick')} away.`));
    }
  }

  function renderBoard() {
    const b = board();
    if (!readOnly()) renderOrder();
    sub('Drafted by player');
    const grid = el('div', 'dr-players');
    for (const p of b.players) {
      const card = el('div', 'dr-player');
      const bud = budgetOf(b, p.id, byId);
      const h = el('div', 'dr-player__head');
      h.append(el('strong', null, p.name + (p.id === me() ? ' (you)' : '')), el('span', bud.over || bud.left < 0 ? 'tb-bad' : 'tb-muted', `${bud.spent} pts · ${bud.count}/${b.roster}${bud.over ? ` (${bud.over} over)` : ''} · ${bud.left} left`));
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
      d.appendChild(el('summary', null, `${plural(unmatched.length, 'name')} not matched, ${illegal.length} not legal in Reg M-D`));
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

  function openNote(e) {
    openDialog(`Note · ${e.label}`, (body) => {
      const n = st.notes[e.id] || { text: '', tags: [] };
      body.appendChild(el('p', 'tb-hint', 'Saved only in this browser. Tags are comma separated; filter the pool by them, and search finds note text too.'));
      const ta = el('textarea', 'tb-input dr-paste');
      ta.rows = 4;
      ta.maxLength = 300;
      ta.value = n.text;
      ta.setAttribute('aria-label', `Note for ${e.label}`);
      const tg = el('input', 'tb-input dr-tagsin');
      tg.value = n.tags.join(', ');
      tg.placeholder = 'Tags, e.g. trick room, backup, scary';
      tg.setAttribute('aria-label', 'Tags');
      const used = allTags(st.notes);
      if (used.length) {
        const chips = el('div', 'tb-row');
        for (const t of used) {
          const c = btn(`#${t}`, 'tb-btn tb-btn--small', `Add tag ${t}`);
          c.addEventListener('click', () => { tg.value = parseTags(`${tg.value},${t}`).join(', '); });
          chips.appendChild(c);
        }
        body.append(ta, tg, chips);
      } else body.append(ta, tg);
      const row = el('div', 'tb-row');
      const ok = btn('Save', 'tb-btn tb-btn--primary');
      ok.addEventListener('click', () => {
        const text = ta.value.trim().slice(0, 300);
        const tags = parseTags(tg.value);
        if (text || tags.length) st.notes[e.id] = { text, tags }; else delete st.notes[e.id];
        save(); dlg.close(); renderAll();
      });
      const del = btn('Delete note', 'tb-btn tb-btn--danger');
      del.disabled = !st.notes[e.id];
      del.addEventListener('click', () => { delete st.notes[e.id]; save(); dlg.close(); renderAll(); });
      row.append(ok, del);
      body.appendChild(row);
      ta.focus();
    });
  }

  function openCompare() {
    const list = cmp.map((id) => byId.get(id)).filter(Boolean);
    openDialog('Compare', (body) => {
      const tbl = el('table', 'dr-table dr-compare dr-cmp');
      const hr = el('tr');
      hr.appendChild(el('th', null, ''));
      for (const e of list) {
        const th = el('th');
        const img = ctx.sprite(spriteKey(e), { size: 'sm' });
        th.append(img, el('div', null, e.label));
        hr.appendChild(th);
      }
      const thead = el('thead'); thead.appendChild(hr);
      const tb = el('tbody');
      for (const r of compareRows(list, usage)) {
        const tr = el('tr');
        tr.appendChild(el('th', null, r.label));
        r.cells.forEach((c, i) => tr.appendChild(el('td', `dr-small${r.best === i ? ' dr-best' : ''}`, c)));
        tb.appendChild(tr);
      }
      tbl.append(thead, tb);
      const scroll = el('div', 'dr-scroll');
      scroll.appendChild(tbl);
      body.append(el('p', 'tb-hint', `Base stats and Lv50 Speed from Pokémon Showdown data; Megas use the Mega's stats. Highest number in bold. ${teams.length ? `Usage: share of ${teams.length.toLocaleString('en-US')} Reg M-D tournament teams.` : ''}`), scroll);
      if (!readOnly()) {
        const row = el('div', 'tb-row');
        for (const e of list) {
          const s = stateOf(e);
          if (s.state !== 'open' && s.state !== 'over') continue;
          const tk = btn(`Take ${e.label}`, 'tb-btn tb-btn--small', `Take ${e.label} (${e.points} points)`);
          tk.addEventListener('click', () => { dlg.close(); take(e, me()); });
          row.appendChild(tk);
        }
        if (row.children.length) body.appendChild(row);
      }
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
          row.append(inp, el('span', 'tb-muted', plural(count, 'pick')), rm);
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
