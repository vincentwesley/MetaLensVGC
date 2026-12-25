// Draft mode of the Teambuilder (v1.19.0): a points draft board for Reg M-D layered on the Teambuilder's Pokémon
// list. Off by default and locked: only a league code (any capitals; league-templates.json holds only its hash) unlocks it.
// One board per browser (localStorage metalens.draft.v1), saved on every change and on leaving the page; nothing
// leaves the device except a read-only snapshot link or a backup file the user chooses to make. Rules and analysis:
// lib/draft.js. The Teambuilder (tools/teambuilder.js) owns the list and the layout; this module gives it the
// rows, each row's draft column and actions, the strip above the list and the side panels.
import { plural } from '../lib/plural.js';
import { toID } from '../lib/teambuilder.js';
import {
  resolveEntries, ownerOf, picksOf, budgetOf, statusOf, matchPasted, encodeBoard, decodeBoard,
  typeChart, gapCheck, speedOf, entryUsage, partnersOf, synergy, draftSet, showdownText, rosterText, bestAvailable,
  wishNext, moveItem, parseTags, allTags, noteMatches, compareRows, draftOrder, blockReason,
  fixUsageKeys, backupOf, readBackup, extrasOf, putExtras, hitsType, answers, entrySetUsage, teamCardData,
  findTemplate, templateById, boardFromTemplate, removePlayer, migrateDraft, draftReadable, pickProblem, HISTORY_MAX,
} from '../lib/draft.js';
import { readJSON, writeJSON, rawOf, makeSaver, keepUnreadable, nearFull, askToKeep, clearsAfterAWeek, weekNote } from '../lib/persist.js';
import { drawTeamCard } from './draft-card.js';
import { TYPE_COLORS, TYPES } from '../lib/types.js';
import { toast } from '../ui/toast.js';
import { copyText } from '../ui/clipboard.js';
import { confirmDialog } from '../ui/confirm.js';
import { openMenu } from '../ui/menu.js';

export const DRAFT_KEY = 'metalens.draft.v1';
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
  if (title) b.title = title;
  return b;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const pctTxt = (x) => (x == null ? '' : x > 0 && x < 0.1 ? '<0.1%' : `${x.toFixed(1)}%`);
const clone = (x) => JSON.parse(JSON.stringify(x));
export const typeBadge = (t) => {
  const b = el('span', 'dr-type', t);
  b.style.setProperty('--type', TYPE_COLORS[t] || 'var(--muted)');
  return b;
};

/**
 * host: { ix, refresh(), addBox(name, sets), putInTeam(entry), selectedSlot() -> number (-1 = none) }
 */
export function createDraft(ctx, host) {
  const ix = host.ix;
  const f = ix.formatById.get(FORMAT);
  let preset, templates = { templates: [] }, entries = [], byId = new Map(), unmatched = [], illegal = [];
  let st = null, usage = new Map(), teams = [], shared = null;
  let partnerOf = '', compare = false;
  let usedMoves = new Map();
  let cmp = []; // compare picks (not saved)
  const anaTab = { mine: 'partners', plan: 'types' };
  const dlg = el('dialog', 'tb-dialog dr-dialog');
  dlg.setAttribute('aria-labelledby', 'dr-dlg-title');
  document.body.appendChild(dlg); // outside every re-rendered node, so an open dialog never gets stuck

  const saver = makeSaver(() => writeJSON(localStorage, DRAFT_KEY, st), {
    delay: 120,
    // Stays up long enough to read, and offers the one thing that keeps the board safe: a backup file.
    onError: () => toast('Could not save the draft board in this browser (storage full or blocked). Your changes stay on this page until you close it, so download a backup now.', {
      type: 'error', duration: 20000, action: { label: 'Download backup', onClick: downloadBackup },
    }),
    isNearFull: () => nearFull(localStorage),
    onNearFull: () => toast('This browser\'s storage for MetaLens is almost full, so saving may stop working soon. Download a backup of the draft board to keep a copy.', {
      type: 'error', duration: 20000, action: { label: 'Download backup', onClick: downloadBackup },
    }),
    onFirstWrite: () => {
      askToKeep(navigator.storage, localStorage); // keep the board from being cleared by the browser
      if (st.board?.picks?.length && weekNote(window, localStorage, 'board')) {
        toast('This browser deletes what a site saved after 7 days without a visit (Apple\'s rule). Keep a backup of the draft board.', {
          duration: 20000, action: { label: 'Download backup', onClick: downloadBackup },
        });
      }
    },
  });
  const save = () => saver.save();
  const changed = () => { save(); host.refresh(); };

  const ready = Promise.all([ctx.loadDraftLeague(), ctx.loadLeagueTemplates().catch(() => ({ templates: [] }))]).then(([lg, tp]) => {
    preset = lg;
    templates = tp || { templates: [] };
    ({ entries, unmatched, illegal } = resolveEntries(ix, lg.entries, f));
    byId = new Map(entries.map((e) => [e.id, e]));
    st = loadDraft();
    forgetSavedCode();
    const q = new URLSearchParams(location.search).get('board');
    if (q) {
      shared = decodeBoard(q, byId);
      if (shared) st.enabled = true; else toast('That share link could not be read.', { type: 'error' });
    }
    ctx.loadTeams(lg.format).then((d) => {
      teams = fixUsageKeys(ix, f, d?.teams || []);
      usage = entryUsage(teams, entries);
      usedMoves = new Map();
      if (st?.league && (st.enabled || shared)) host.refresh(); // only the open board shows these
    }).catch(() => { /* no usage: lists show no % */ });
    // Another tab of this site changed the board: take its version (the last write wins either way).
    window.addEventListener('storage', (ev) => {
      // Keep this tab's version while it has a change waiting to be saved (it is written next anyway).
      if (ev.key !== DRAFT_KEY || !ev.newValue || saver.pending) return;
      st = loadDraft();
      forgetSavedCode();
      host.refresh();
      toast('The draft board was updated in another tab.');
    });
    // Back / Forward can bring the page back as it was left, without the picks other tabs saved meanwhile: read them, so
    // the next pick here doesn't write the old board over them.
    window.addEventListener('pageshow', (ev) => {
      if (!ev.persisted || saver.pending || !rawOf(localStorage, DRAFT_KEY)) return;
      st = loadDraft();
      forgetSavedCode();
      host.refresh();
    });
  });

  /** The saved board, brought up to date. A save that can't be read is copied aside first, never written over. */
  function loadDraft() {
    const raw = readJSON(localStorage, DRAFT_KEY);
    if (!draftReadable(raw) && keepUnreadable(localStorage, DRAFT_KEY)) {
      toast('Your saved draft board could not be read, so a copy was kept in this browser and a new board was started.', { type: 'error' });
    }
    return migrateDraft(raw, preset, byId, uid);
  }

  /**
   * Boards saved before v1.22.0 kept the typed league code, and 1.19 saved the code as the league's name too. Keep the
   * board unlocked, keep neither string, and look the league up by hash to store its id instead.
   */
  function forgetSavedCode() {
    const lg = st?.league;
    if (!lg || !templates?.templates?.length || templateById(templates, lg.id)) return; // no list loaded: try next time
    const old = typeof lg.code === 'string' ? lg.code : (typeof lg.name === 'string' ? lg.name : '');
    if (lg.code !== undefined || lg.name !== 'League draft' || lg.id !== null) {
      st.league = { id: null, name: 'League draft' };
      save();
    }
    if (!old) return;
    findTemplate(templates, old).then((tpl) => {
      if (tpl && st.league && !st.league.id) { st.league = { id: tpl.id, name: tpl.name }; save(); host.refresh(); }
    }).catch(() => {});
  }

  // ---- state helpers -------------------------------------------------------------------------------------------
  const board = () => shared || st.board;
  const readOnly = () => Boolean(shared);
  const me = () => (shared ? null : st.board.me);
  const playerName = (pid) => board().players.find((p) => p.id === pid)?.name || 'Someone';
  const usePct = (e) => usage.get(e.id)?.pct;
  const usedOf = (e) => {
    if (!teams.length) return null;
    if (!usedMoves.has(e.id)) usedMoves.set(e.id, new Set(entrySetUsage(teams, e).moves.keys()));
    return usedMoves.get(e.id);
  };
  const spriteKey = (e) => (e.mega ? e.megaNames[0] : e.species[0]);
  /** A Pokémon's name as a button that opens its deep dive (usage, sets, full movepool). */
  const nameLink = (e, cls = '') => {
    const b = btn(e.label, `dr-namelink ${cls}`.trim(), `Details for ${e.label}`);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); ctx.openDetails(spriteKey(e), FORMAT); });
    return b;
  };
  const activePlan = () => st.plans.find((p) => p.id === st.activePlan) || st.plans[0];
  const pushHistory = (h) => { st.history.push(h); if (st.history.length > HISTORY_MAX) st.history.splice(0, st.history.length - HISTORY_MAX); return h; };
  // A toast's Undo undoes the change it reports, never a later one: with two toasts up, the older one's Undo would
  // otherwise take back the newest pick instead.
  const undoOf = (h) => ({ label: 'Undo', onClick: () => undo(h) });
  const nextWish = () => (readOnly() || !me() ? null : wishNext(st.wishlist, st.board, me(), byId));

  function stateOf(e) {
    if (readOnly() || !me()) {
      const o = ownerOf(board(), e.id);
      return o ? { state: 'taken', by: o } : e.legal ? { state: 'open' } : { state: 'illegal', reason: 'Not legal in Reg M-D' };
    }
    return statusOf(board(), e, me(), byId);
  }
  /** Can this player take the entry now? null = yes, else the reason in a few words. */
  function cantTake(e, pid) { return pickProblem(st.board, e, pid, byId); }

  function take(e, pid) {
    if (readOnly() || ownerOf(st.board, e.id)) return;
    const why = cantTake(e, pid);
    if (why) { toast(`${playerName(pid)} can't pick ${e.label}: ${why}.`, { type: 'error' }); return; }
    const { warn } = statusOf(st.board, e, pid, byId);
    st.board.picks.push({ e: e.id, p: pid, t: Date.now() });
    const h = pushHistory({ op: 'take', e: e.id, p: pid, t: Date.now() });
    changed();
    toast(`${e.label} → ${pid === me() ? 'you' : playerName(pid)}${warn ? `. Heads up: ${warn}.` : ''}`, { duration: warn ? 9000 : 6000, action: undoOf(h) });
  }
  function reassign(e, pid) {
    const x = st.board.picks.find((p) => p.e === e.id);
    if (!x || x.p === pid) return;
    const others = { ...st.board, picks: st.board.picks.filter((p) => p !== x) };
    const why = pickProblem(others, e, pid, byId);
    if (why) { toast(`${playerName(pid)} can't have ${e.label}: ${why}.`, { type: 'error' }); return; }
    const h = pushHistory({ op: 'move', e: e.id, from: x.p, p: pid, t: Date.now() });
    x.p = pid;
    changed();
    toast(`${e.label} is now ${pid === me() ? 'yours' : `${playerName(pid)}'s`}.`, { duration: 6000, action: undoOf(h) });
  }
  async function unpick(e) {
    const x = st.board.picks.find((p) => p.e === e.id);
    if (!x) return;
    const ok = await confirmDialog({ title: `Unpick ${e.label}?`, body: `${e.label} goes back to the pool and ${x.p === me() ? 'you get' : `${playerName(x.p)} gets`} ${plural(e.points, 'point')} back.`, ok: 'Unpick' });
    if (!ok) return;
    const i = st.board.picks.indexOf(x);
    if (i < 0) return;
    st.board.picks.splice(i, 1);
    const h = pushHistory({ op: 'release', e: x.e, p: x.p, t: Date.now() });
    changed();
    toast(`${e.label} is back in the pool.`, { duration: 6000, action: undoOf(h) });
  }
  // Board-wide changes (remove a player, clear the board, apply a league code) keep the whole board for Undo.
  function boardChange(label, next, extras = null) {
    // extras: the plans, wishlist, notes and order a restore replaced, so Undo brings those back too.
    const h = pushHistory({ op: 'board', prev: clone(st.board), label, t: Date.now(), ...(extras ? { extras } : {}) });
    st.board = next;
    changed();
    toast(`${label}.`, { duration: 8000, action: undoOf(h) });
  }
  /** Undo the newest change, or `target` (a toast's own change) only while it is still the newest. */
  function undo(target) {
    if (target && st.history.at(-1) !== target) {
      toast('Can\u2019t undo that one: the board has changed since. Use Undo on the newest change, or the Undo button by the board, to step back.', { type: 'error' });
      return;
    }
    const h = st.history.pop();
    if (!h) return;
    let msg = 'Undone.';
    const lab = (id) => byId.get(id)?.label;
    if (h.op === 'take') { st.board.picks = st.board.picks.filter((x) => x.e !== h.e); msg = `Undone: ${lab(h.e)} is back in the pool.`; }
    else if (h.op === 'release') {
      const owner = ownerOf(st.board, h.e);
      if (owner) msg = `Can't undo: ${lab(h.e)} now belongs to ${playerName(owner)}.`;
      else { st.board.picks.push({ e: h.e, p: h.p, t: h.t }); msg = `Undone: ${lab(h.e)} is back with ${playerName(h.p)}.`; }
    } else if (h.op === 'move') {
      const x = st.board.picks.find((p) => p.e === h.e);
      if (x) { x.p = h.from; msg = `Undone: ${lab(h.e)} is back with ${playerName(h.from)}.`; }
    } else if (h.op === 'bulk') { st.board.picks = st.board.picks.filter((x) => !h.list.includes(x.e)); msg = `Undone: ${h.list.length} pasted picks removed.`; }
    else if (h.op === 'board') { st.board = h.prev; if (h.extras) putExtras(st, h.extras); msg = `Undone: ${h.label.charAt(0).toLowerCase()}${h.label.slice(1)}.`; }
    changed();
    toast(msg, msg.startsWith("Can't") ? { type: 'error' } : undefined);
  }
  function togglePlan(e) {
    const plan = activePlan();
    if (plan.ids.includes(e.id)) { plan.ids = plan.ids.filter((x) => x !== e.id); changed(); return; }
    const inPlan = plan.ids.map((id) => byId.get(id));
    const why = blockReason(inPlan, e);
    if (why) { toast(`${plan.name}: ${why.replace(/^You have/, 'already has')}.`, { type: 'error' }); return; }
    const spent = inPlan.reduce((a, x) => a + x.points, 0);
    const slotsLeft = st.board.roster - inPlan.length;
    if (slotsLeft <= 0) { toast(`${plan.name} is full (${st.board.roster} slots).`, { type: 'error' }); return; }
    if (e.points > st.board.budget - spent - (slotsLeft - 1)) { toast(`${plan.name}: ${e.label} (${e.points}) would leave too few points to fill the plan.`, { type: 'error' }); return; }
    plan.ids.push(e.id);
    changed();
    toast(`${e.label} added to ${plan.name}.`);
  }
  function toggleWish(e) {
    const on = st.wishlist.includes(e.id);
    st.wishlist = on ? st.wishlist.filter((x) => x !== e.id) : [...st.wishlist, e.id];
    changed();
    toast(on ? `${e.label} is off your wishlist.` : `${e.label} is #${st.wishlist.length} on your wishlist.`);
  }
  function toggleCmp(e) {
    if (cmp.includes(e.id)) cmp = cmp.filter((x) => x !== e.id);
    else if (cmp.length >= 4) { toast('Compare up to 4 at a time.', { type: 'error' }); return; }
    else cmp = [...cmp, e.id];
    host.refresh();
    if (cmp.length >= 2) toast(`${cmp.length} picked to compare.`, { action: { label: 'Compare now', onClick: openCompare } });
  }

  // ---- row: the draft column and actions -------------------------------------------------------------------------
  /** Pick menu: who is picking. You first, then everyone else; anyone who can't take it is shown greyed with why. */
  function pickMenu(e, anchor) {
    const items = [{ heading: `Who is picking ${e.label} (${e.points})?` }];
    const order = [...st.board.players].sort((a, b) => (a.id === me() ? -1 : b.id === me() ? 1 : 0));
    for (const p of order) {
      const why = cantTake(e, p.id);
      const bud = budgetOf(st.board, p.id, byId);
      const tight = !why && statusOf(st.board, e, p.id, byId).warn ? ' · tight for the other slots' : '';
      items.push({
        label: p.id === me() ? `${p.name} (you)` : p.name,
        sub: why || `${bud.left} points left · ${bud.slotsLeft} ${bud.slotsLeft === 1 ? 'slot' : 'slots'}${tight}`,
        disabled: Boolean(why), current: p.id === me(),
        onClick: () => take(e, p.id),
      });
    }
    if (!me()) items.push({ divider: true }, { label: 'Tell me who you are', sub: 'Your picks, budget and plans follow you', onClick: openWhoAmI });
    openMenu(anchor, items, { label: `Pick ${e.label}` });
  }
  function ownerMenu(e, anchor) {
    const owner = ownerOf(st.board, e.id);
    const others = { ...st.board, picks: st.board.picks.filter((p) => p.e !== e.id) };
    // Unpick sits first so nobody scrolls 13 names on a phone to find it (it still asks to confirm).
    const items = [{ heading: `${e.label}: picked by ${owner === me() ? 'you' : playerName(owner)}` }, { label: 'Unpick (back to the pool)', danger: true, onClick: () => unpick(e) }, { divider: true }, { heading: 'Change who picked it' }];
    for (const p of [...st.board.players].sort((a, b) => (a.id === me() ? -1 : b.id === me() ? 1 : 0))) {
      if (p.id === owner) continue;
      const why = blockReason(picksOf(others, p.id, byId), e);
      items.push({ label: p.id === me() ? `${p.name} (you)` : p.name, sub: why ? why.replace(/^You have (.+?):.*/, 'has $1') : '', disabled: Boolean(why), onClick: () => reassign(e, p.id) });
    }
    openMenu(anchor, items, { label: `${e.label} picked` });
  }
  function moreMenu(e, anchor) {
    const plan = activePlan();
    const inPlan = plan.ids.includes(e.id);
    const wished = st.wishlist.includes(e.id);
    const slot = host.selectedSlot();
    const items = [
      { label: slot >= 0 ? `Put in team slot ${slot + 1}` : 'Add to my team', sub: 'In the Team tab, with the league item rule', onClick: () => host.putInTeam(e) },
      { label: wished ? 'Remove from wishlist' : 'Add to wishlist', onClick: () => toggleWish(e) },
      { label: inPlan ? `Remove from ${plan.name}` : `Add to ${plan.name}`, onClick: () => togglePlan(e) },
      { label: st.notes[e.id] ? 'Edit note and tags' : 'Note and tags', onClick: () => openNote(e) },
      { label: cmp.includes(e.id) ? 'Remove from compare' : 'Compare (up to 4)', onClick: () => toggleCmp(e) },
      { label: 'Details', sub: 'Usage, sets and teammates', onClick: () => ctx.openDetails(spriteKey(e), FORMAT) },
    ];
    if (readOnly()) items.splice(0, 5);
    openMenu(anchor, items, { label: `${e.label} actions` });
  }

  /** The row's main action: Pick (a menu of players) or the picker's name (a menu to change or unpick). */
  function actionsFor(e) {
    const wrap = el('div', 'dr-acts2');
    const s = stateOf(e);
    if (!readOnly()) {
      if (s.state === 'taken' || s.state === 'mine') {
        const who = s.state === 'mine' ? 'You' : playerName(s.by);
        const b = btn(`${who} ▾`, `tb-btn tb-btn--small dr-picked${s.state === 'mine' ? ' dr-picked--mine' : ''}`, `Picked by ${who}: change who or unpick`);
        b.setAttribute('aria-haspopup', 'menu');
        b.setAttribute('aria-label', `${e.label} picked by ${who}. Change or unpick`);
        b.addEventListener('click', () => ownerMenu(e, b));
        wrap.appendChild(b);
      } else if (s.state === 'illegal') {
        wrap.appendChild(btn('Not legal', 'tb-btn tb-btn--small', 'Not legal in Reg M-D')).disabled = true;
      } else {
        const b = btn('Pick ▾', 'tb-btn tb-btn--small tb-btn--primary dr-pick', `Pick ${e.label}: choose who is picking`);
        b.setAttribute('aria-haspopup', 'menu');
        b.setAttribute('aria-label', `Pick ${e.label} (${e.points} points): choose who is picking`);
        b.addEventListener('click', () => pickMenu(e, b));
        wrap.appendChild(b);
      }
    }
    const more = btn('⋯', 'tb-btn tb-btn--small tb-btn--icon', `More for ${e.label}`);
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-label', `More for ${e.label}: wishlist, plan, note, compare, team, details`);
    more.addEventListener('click', () => moreMenu(e, more));
    wrap.appendChild(more);
    return wrap;
  }

  /** Small flags under a row's name: picked by, blocked for you, wishlist, plan, note tags. */
  function flagsFor(e, reason = '') {
    const out = [];
    const s = stateOf(e);
    // taken / yours: the row's picker button already names who picked it
    if (s.state === 'blocked') out.push(['blocked', `Blocked: you have ${s.reason.replace(/^You have (.+?):.*/, '$1')}`]);
    if (s.state === 'over') out.push(['over', s.reason.startsWith('Roster') ? s.reason : `Over your budget (up to ${Math.max(0, budgetOf(st.board, me(), byId).maxNext)})`]);
    if (s.warn) out.push(['over', 'Tight: may leave too few points for your other slots']);
    if (s.state === 'illegal') out.push(['blocked', s.reason]);
    if (!readOnly()) {
      const wp = st.wishlist.indexOf(e.id);
      if (wp >= 0) out.push([nextWish() === e ? 'next' : 'wish', nextWish() === e ? 'Next on your wishlist' : `Wishlist #${wp + 1}`]);
      if (activePlan().ids.includes(e.id)) out.push(['plan', `In ${activePlan().name}`]);
      for (const t of st.notes[e.id]?.tags || []) out.push(['tag', `#${t}`]);
      if (cmp.includes(e.id)) out.push(['plan', 'Compare']);
    }
    if (e.mega) out.push(['', `Holds ${e.stone}`]);
    if (e.note) out.push(['', e.note]);
    if (reason) out.push(['reason', reason]);
    return out.map(([k, t]) => el('span', `dr-flag${k ? ` dr-flag--${k}` : ''}`, t));
  }
  const rowClass = (e) => `dr-row--${stateOf(e).state}`;

  // ---- list filters only draft mode has ---------------------------------------------------------------------------
  const extraTests = {
    hits: (r, c) => { const h = hitsType(ix, r.entry, f, c.value, usedOf(r.entry)); return h ? (r.reason = h.reason, true) : false; },
    answers: (r, c) => { const t = byId.get(c.value); const a = t && answers(ix, r.entry, t, f, usedOf(r.entry)); return a ? (r.reason = a.reason, true) : false; },
    tag: (r, c) => (st.notes[r.entry.id]?.tags || []).includes(c.value),
    note: (r, c) => noteMatches(st.notes[r.entry.id], toID(c.value), toID),
  };
  const extraGroups = () => [
    { kind: 'hits', title: 'Hits super effectively', items: TYPES.map((t) => ({ value: t, label: `Hits ${t} super effectively` })), limit: 2 },
    { kind: 'answers', title: 'Answers (resists its STAB or hits it 2×)', items: entries.map((e) => ({ value: e.id, label: `Answers ${e.label}` })), limit: 3 },
    ...(readOnly() ? [] : [{ kind: 'tag', title: 'Your tags', items: allTags(st.notes).map((t) => ({ value: t, label: `#${t}` })), limit: 4 }]),
  ];
  const chipLabel = (c) => (c.kind === 'answers' ? ['Answers', byId.get(c.value)?.label || c.value] : c.kind === 'hits' ? ['Hits 2×', c.value] : c.kind === 'tag' ? ['Tag', `#${c.value}`] : null);
  /** Show filter: all | avail (not picked) | open (open to you) */
  function showTest(e) {
    if (st.ui.show === 'avail') { const o = ownerOf(board(), e.id); return !o || o === me(); }
    if (st.ui.show === 'open') { const s = stateOf(e).state; return s === 'open' || s === 'mine'; }
    return true;
  }

  // ---- strip: budget, who you are, the clock, the board menu --------------------------------------------------------
  function clockOf() {
    const b = board();
    if (b.players.length < 2) return null;
    const order = draftOrder(b.players.map((p) => p.id), b.roster, st.order.snake);
    const i = Math.min(Math.max(b.picks.length + st.order.offset, 0), order.length);
    return { order, i, cur: order[i] || null };
  }
  function renderStrip(host2) {
    host2.innerHTML = '';
    if (shared) {
      host2.append(el('p', 'dr-strip__title', `Shared board, read only: ${plural(shared.picks.length, 'pick')} by ${plural(shared.players.length, 'player')}.${shared.dropped ? ` ${plural(shared.dropped, 'unknown pick was', 'unknown picks were')} left out.` : ''}`));
      const row = el('div', 'tb-row');
      const copy = btn('Copy to my board', 'tb-btn tb-btn--primary');
      copy.addEventListener('click', async () => {
        if (st.board?.picks?.length && !(await confirmDialog({ title: 'Replace your board with this one?', body: `Your board has ${plural(st.board.picks.length, 'pick')}; they are replaced by the shared ones. Your plans, wishlist and notes stay. You can undo this.`, ok: 'Replace my board' }))) return;
        const next = { players: shared.players.map((p) => ({ ...p })), me: '', picks: shared.picks.map((p) => ({ ...p, t: Date.now() })), roster: shared.roster, budget: shared.budget };
        closeShared();
        boardChange('Copied the shared board', next);
        openWhoAmI();
      });
      const close = btn('Back to my board');
      close.addEventListener('click', closeShared);
      row.append(copy, close);
      host2.appendChild(row);
      return;
    }
    const b = st.board;
    const top = el('div', 'dr-strip__row');
    // Name from the current template only: never a saved name (boards saved by 1.19 stored the code as their name).
    const title = el('span', 'dr-strip__title', st.league ? (templateById(templates, st.league.id)?.name || 'League draft') : 'Draft board');
    top.appendChild(title);
    // One obvious control for "who am I": a button that opens the name grid (no dropdown to hunt through).
    const meName = b.me ? playerName(b.me) : '';
    const who = btn(meName ? `You: ${meName} ▾` : 'Choose your name', `tb-btn tb-btn--small dr-strip__who${meName ? '' : ' tb-btn--primary'}`, meName ? 'Change who you are' : 'Pick your name from the players');
    who.addEventListener('click', openWhoAmI);
    top.appendChild(who);
    const acts = el('div', 'dr-strip__acts');
    const und = btn('Undo', 'tb-btn tb-btn--small', 'Undo the last change to the board');
    und.disabled = !st.history.length;
    und.addEventListener('click', () => undo());
    const menuB = btn('More ⋯', 'tb-btn tb-btn--small', 'Players, share, backup, clear, leave the draft board');
    menuB.setAttribute('aria-haspopup', 'menu');
    menuB.addEventListener('click', () => boardMenu(menuB));
    acts.append(und, menuB);
    top.appendChild(acts);
    host2.appendChild(top);
    const line = el('div', 'dr-strip__stats');
    line.setAttribute('aria-live', 'polite');
    if (b.me) {
      const bud = budgetOf(b, b.me, byId);
      const stat = (v, l, bad) => { const s = el('span', `dr-s${bad ? ' dr-s--bad' : ''}`); s.append(el('b', null, String(v)), ` ${l}`); return s; };
      line.append(
        stat(bud.left, 'points left', bud.left < 0 || bud.left < bud.slotsLeft),
        stat(`${bud.count}/${b.roster}`, 'picked'),
        stat(bud.slotsLeft ? Math.max(0, bud.maxNext) : '—', 'max next pick', bud.slotsLeft && bud.maxNext < 1),
      );
      if (bud.over) line.appendChild(stat(bud.over, `over the ${b.roster}-pick roster`, true));
    } else {
      line.append(el('span', 'dr-s', `${plural(b.players.length, 'player')} · ${b.budget} points and ${b.roster} picks each. Choose your name to see your budget.`));
    }
    const clock = clockOf();
    if (clock) {
      const you = clock.cur && clock.cur.pid === b.me;
      line.appendChild(el('span', `dr-s dr-clock${you ? ' dr-clock--you' : ''}`, clock.cur ? `On the clock: ${playerName(clock.cur.pid)}${you ? ' (you)' : ''} · pick ${clock.cur.n}` : 'Draft order complete'));
    }
    const nw = nextWish();
    if (nw) {
      const w = el('span', 'dr-s dr-nextwish');
      w.append(`Next wish: ${nw.label} (${nw.points}) `);
      const tk = btn('Pick it', 'tb-btn tb-btn--small', `Pick ${nw.label} for yourself`);
      tk.addEventListener('click', () => take(nw, b.me));
      w.appendChild(tk);
      line.appendChild(w);
    }
    host2.appendChild(line);
    if (st.howto) {
      const tip = el('div', 'dr-tip');
      tip.append(el('span', null, 'Tap Pick on a Pokémon, then choose who picked it. Tap a name to change or undo a pick. Everything saves as you go.'));
      const x = btn('Got it', 'tb-btn tb-btn--small');
      x.addEventListener('click', () => { st.howto = false; changed(); });
      tip.appendChild(x);
      host2.appendChild(tip);
    }
  }
  function boardMenu(anchor) {
    openMenu(anchor, [
      { heading: 'Your league' },
      { label: 'Change my name', sub: st.board.me ? `Now: ${playerName(st.board.me)}` : 'Not chosen yet', onClick: openWhoAmI },
      { label: 'Draft order', sub: 'Drag or tap ↑ ↓ to move players', onClick: openOrder },
      { label: 'Players and picks each', sub: `${plural(st.board.players.length, 'player')} · ${st.board.roster} picks each`, onClick: openPlayers },
      { heading: 'Save and share' },
      { label: 'Share a read-only link', sub: 'Friends see the picks; nobody can change them', onClick: shareLink },
      { label: 'Back up or restore', sub: 'Move the board to another phone', onClick: openBackup },
      { heading: 'Other' },
      { label: 'Paste a list of picks', sub: 'Catch up from a group chat', onClick: openPaste },
      { label: 'Show the tips again', onClick: () => { st.howto = true; changed(); } },
      { label: 'Use a different league code', onClick: () => openSetup() },
      { divider: true },
      { label: 'Clear every pick', danger: true, disabled: !st.board.picks.length, onClick: clearBoard },
      { label: 'Leave the draft board', sub: 'Your picks stay saved', onClick: () => { st.enabled = false; changed(); } },
    ], { label: 'More' });
  }
  async function clearBoard() {
    const n = st.board.picks.length;
    if (!n || !(await confirmDialog({ title: 'Clear every pick?', body: `All ${plural(n, 'pick')} go back to the pool. Players, plans, wishlist and notes stay. You can undo this.`, ok: 'Clear the board' }))) return;
    boardChange(`Cleared ${plural(n, 'pick')}`, { ...st.board, picks: [] });
  }
  async function shareLink() {
    const u = new URL(location.href);
    u.searchParams.set('board', encodeBoard(st.board));
    u.hash = '#tool=draft';
    toast((await copyText(u.toString())) ? 'Read-only link copied. It shows the picks as they are now.' : 'Copy failed.');
  }
  function closeShared() {
    shared = null;
    const u = new URL(location.href);
    u.searchParams.delete('board');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    changed();
  }

  // ---- side panels -------------------------------------------------------------------------------------------------
  const TABS = [['picks', 'My picks'], ['board', 'All teams'], ['plans', 'Plans'], ['wish', 'Wishlist']];
  function renderPanel(tab, side) {
    side.innerHTML = '';
    if (readOnly()) return renderBoard(side);
    if (tab !== 'picks') myPicksBar(side);
    if (tab === 'picks') renderMine(side);
    else if (tab === 'wish') renderWish(side);
    else if (tab === 'plans') renderPlans(side);
    else renderBoard(side);
  }
  const sub = (side, label) => side.appendChild(el('h3', 'dr-h', label));

  /** Your picks as a row of small pictures at the top of the All teams, Plans and Wishlist panels, so they stay in view. */
  function myPicksBar(side) {
    if (!me()) return;
    const mine = picksOf(st.board, me(), byId);
    const bar = el('div', 'dr-mybar');
    bar.setAttribute('aria-label', 'Your picks');
    bar.appendChild(el('span', 'dr-mybar__label', `My picks ${mine.length}/${board().roster}`));
    const row = el('div', 'dr-mybar__mons');
    if (!mine.length) row.appendChild(el('span', 'tb-hint', 'None yet'));
    for (const e of mine) {
      const b = btn('', 'dr-mybar__mon', `${e.label} (${e.points} pts): details`);
      b.setAttribute('aria-label', `${e.label}, ${e.points} points. Details`);
      b.appendChild(ctx.sprite(spriteKey(e), { size: 'sm' }));
      b.addEventListener('click', () => ctx.openDetails(spriteKey(e), FORMAT));
      row.appendChild(b);
    }
    bar.appendChild(row);
    side.appendChild(bar);
  }

  function miniRow(e, { reason = '', extra = null } = {}) {
    const r = el('div', `dr-row ${rowClass(e)}`);
    r.setAttribute('role', 'listitem');
    const img = ctx.sprite(spriteKey(e), { size: 'sm' });
    img.classList.add('dr-row__sprite');
    const info = el('div', 'dr-row__info');
    const line = el('div', 'dr-row__line');
    const types = el('span', 'dr-row__types');
    for (const t of e.types) types.appendChild(typeBadge(t));
    line.append(nameLink(e, 'dr-row__name'), types);
    info.appendChild(line);
    const subl = el('div', 'dr-row__sub');
    const u = usePct(e);
    if (u != null) subl.appendChild(el('span', 'dr-use', u > 0 ? `${pctTxt(u)} of teams` : 'On no Reg M-D team yet'));
    subl.append(...flagsFor(e, reason));
    info.appendChild(subl);
    const note = !readOnly() && st.notes[e.id]?.text;
    if (note) info.appendChild(el('p', 'dr-note', note));
    const pts = el('span', 'dr-pts', String(e.points));
    pts.title = `${e.points} points`;
    const acts = actionsFor(e);
    if (extra) acts.prepend(...extra);
    r.append(img, info, pts, acts);
    return r;
  }
  const miniList = (side, list, opts = () => ({})) => {
    const ul = el('div', 'dr-list');
    ul.setAttribute('role', 'list');
    for (const e of list) ul.appendChild(miniRow(e, opts(e)));
    side.appendChild(ul);
    return ul;
  };

  function renderMine(side) {
    if (!me()) {
      sub(side, 'My picks');
      side.appendChild(el('p', 'tb-empty', 'Tell me who you are on this board, and your picks, budget and checks show here.'));
      const b = btn('Tell me who you are', 'tb-btn tb-btn--primary');
      b.addEventListener('click', openWhoAmI);
      side.appendChild(b);
      return;
    }
    const mine = picksOf(st.board, me(), byId);
    sub(side, `My picks · ${playerName(me())}`);
    if (!mine.length) side.appendChild(el('p', 'tb-empty', 'No picks yet. Tap Pick on a Pokémon in the list and choose your name.'));
    miniList(side, mine);
    if (mine.length) {
      const row = el('div', 'tb-row');
      const send = btn('Make a team from these', 'tb-btn tb-btn--primary', 'Open your picks as a box in the Team tab, with the most common sets');
      send.addEventListener('click', () => sendToTeam(mine, `Draft: ${playerName(me())}`));
      row.append(send, copyButtons(mine, playerName(me())));
      side.appendChild(row);
    }
    renderBest(side);
    analysis(side, mine, 'mine');
  }

  function renderBest(side) {
    const b = board();
    if (!me() || budgetOf(b, me(), byId).slotsLeft < 1) return;
    const rows = bestAvailable(entries, b, me(), byId, usage, 6);
    if (!rows.length) return;
    sub(side, 'Best available for you');
    side.appendChild(el('p', 'tb-hint', `Not taken, not blocked for you and within your budget, most used first${teams.length ? ` (share of ${teams.length.toLocaleString('en-US')} Reg M-D tournament teams)` : ''}.`));
    miniList(side, rows);
  }

  function copyButtons(list, name) {
    const frag = document.createDocumentFragment();
    const more = btn('Copy or share ⋯', 'tb-btn', 'Copy the roster as text or Showdown text, or make a team card picture');
    more.setAttribute('aria-haspopup', 'menu');
    more.addEventListener('click', () => openMenu(more, [
      { label: 'Copy roster', sub: 'Names and points as text', onClick: async () => toast((await copyText(rosterText(name, list, board().budget))) ? 'Roster copied.' : 'Copy failed.') },
      { label: 'Copy Showdown text', sub: 'Most common sets from Reg M-D sheets', onClick: async () => toast((await copyText(showdownText(ix, list, f, teams))) ? 'Showdown text copied: most common item, ability and moves from Reg M-D sheets. Add Stat Points and natures yourself.' : 'Copy failed.', { duration: 6000 }) },
      { label: 'Team card picture', sub: 'To post in the group chat', onClick: () => openTeamCard(name, list) },
    ], { label: 'Copy or share' }));
    frag.appendChild(more);
    return frag;
  }

  const ANALYSIS = [['partners', 'Partners'], ['synergy', 'Synergy'], ['types', 'Type chart'], ['speed', 'Speed'], ['gaps', 'Gaps']];
  function analysis(side, list, key) {
    if (!list.length) return;
    sub(side, 'Checks');
    const seg = el('div', 'segmented dr-ana-tabs');
    seg.setAttribute('role', 'tablist');
    seg.setAttribute('aria-label', 'Checks');
    const body = el('div', 'dr-ana');
    for (const [id, label] of ANALYSIS) {
      const t = btn(label, 'tb-toggle');
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(anaTab[key] === id));
      t.setAttribute('aria-pressed', String(anaTab[key] === id));
      t.addEventListener('click', () => { anaTab[key] = id; host.refresh(); });
      seg.appendChild(t);
    }
    side.append(seg, body);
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
    sel.addEventListener('change', () => { partnerOf = sel.value; host.refresh(); });
    const lab = el('label', 'tb-field');
    lab.append(el('span', 'tb-field__label', 'Most often on the same team as'), sel);
    body.appendChild(lab);
    const p = partnersOf(teams, byId.get(partnerOf), entries, 10);
    body.appendChild(el('p', 'tb-hint', `${dataLine(teams.length)} % = share of the ${plural(p.n, 'team')} with ${byId.get(partnerOf).label}.`));
    miniList(body, p.rows.map((r) => r.entry), (e) => ({ reason: `${pctTxt(p.rows.find((r) => r.entry === e).pct)} together` }));
  }
  function renderSynergy(list, body) {
    const cands = entries.filter((e) => stateOf(e).state === 'open' && !list.includes(e));
    const rows = synergy(ix, list, cands, f).sort((a, b) => b.fit - a.fit || (usePct(b.entry) || 0) - (usePct(a.entry) || 0)).slice(0, 15);
    body.appendChild(el('p', 'tb-hint', 'Pokémon still open to you (not taken, not blocked, within budget) that work with these picks. Reasons quote the move or ability text from the game data.'));
    if (!rows.length) { body.appendChild(el('p', 'tb-empty', 'No open Pokémon match a synergy rule with these picks.')); return; }
    const why = new Map(rows.map((r) => [r.entry, r.reasons.map(reasonText).join(' ')]));
    miniList(body, rows.map((r) => r.entry), (e) => ({ reason: why.get(e) }));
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
    const bench = entries.filter((e) => !list.includes(e) && usePct(e) != null).sort((a, b) => (usePct(b) || 0) - (usePct(a) || 0)).slice(0, 15);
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

  function renderWish(side) {
    sub(side, 'Wishlist');
    side.appendChild(el('p', 'tb-hint', 'Your targets in order (⋯ on a Pokémon adds one). The first one still open to you is marked Next, here and above the list.'));
    if (!st.wishlist.length) { side.appendChild(el('p', 'tb-empty', 'Empty. Use ⋯ → Add to wishlist on Pokémon in the list.')); return; }
    const nw = nextWish();
    const ul = el('div', 'dr-list');
    ul.setAttribute('role', 'list');
    st.wishlist.forEach((id, i) => {
      const e = byId.get(id);
      const up = btn('↑', 'tb-btn tb-btn--small tb-btn--icon', `Move ${e.label} up`);
      up.setAttribute('aria-label', `Move ${e.label} up`);
      up.disabled = i === 0;
      up.addEventListener('click', () => { st.wishlist = moveItem(st.wishlist, i, -1); changed(); });
      const dn = btn('↓', 'tb-btn tb-btn--small tb-btn--icon', `Move ${e.label} down`);
      dn.setAttribute('aria-label', `Move ${e.label} down`);
      dn.disabled = i === st.wishlist.length - 1;
      dn.addEventListener('click', () => { st.wishlist = moveItem(st.wishlist, i, 1); changed(); });
      const r = miniRow(e, { extra: [up, dn] });
      r.querySelector('.dr-row__name').prepend(el('span', 'dr-wishnum', `${i + 1}.`));
      ul.appendChild(r);
    });
    side.appendChild(ul);
    if (me()) {
      const spent = st.wishlist.map((id) => byId.get(id)).filter((e) => statusOf(st.board, e, me(), byId).state === 'open').reduce((a, e) => a + e.points, 0);
      side.appendChild(el('p', 'tb-muted', `${nw ? `Next: ${nw.label}. ` : 'Nothing here is open to you right now. '}Still open on the list: ${spent} points in total, ${budgetOf(st.board, me(), byId).left} left in your budget.`));
    }
    const clr = btn('Remove the ones others picked', 'tb-btn');
    clr.addEventListener('click', () => {
      st.wishlist = st.wishlist.filter((id) => { const o = ownerOf(st.board, id); return !o || o === me(); });
      changed();
    });
    side.appendChild(clr);
  }

  function renderPlans(side) {
    sub(side, 'Plans');
    side.appendChild(el('p', 'tb-hint', `Sketch teams within ${st.board.budget} points and ${st.board.roster} slots. ⋯ → Add to plan on a Pokémon adds it to the open plan.`));
    const row = el('div', 'tb-row');
    for (const p of st.plans) {
      const t = btn(p.name, 'tb-toggle');
      t.setAttribute('aria-pressed', String(p.id === st.activePlan && !compare));
      t.addEventListener('click', () => { st.activePlan = p.id; compare = false; changed(); });
      row.appendChild(t);
    }
    if (st.plans.length < 5) {
      const add = btn('+ New plan');
      add.addEventListener('click', () => {
        const p = { id: uid(), name: `Plan ${String.fromCharCode(65 + st.plans.length)}`, ids: [] };
        st.plans.push(p); st.activePlan = p.id; compare = false; changed();
      });
      row.appendChild(add);
    }
    if (st.plans.length > 1) {
      const c = btn('Compare plans', 'tb-toggle');
      c.setAttribute('aria-pressed', String(compare));
      c.addEventListener('click', () => { compare = !compare; host.refresh(); });
      row.appendChild(c);
    }
    side.appendChild(row);
    if (compare) { renderPlanCompare(side); return; }
    const plan = activePlan();
    const list = plan.ids.map((id) => byId.get(id));
    const name = el('input', 'tb-input');
    name.value = plan.name;
    name.setAttribute('aria-label', 'Plan name');
    name.addEventListener('change', () => { plan.name = name.value.trim().slice(0, 30) || plan.name; changed(); });
    const spent = list.reduce((a, e) => a + e.points, 0);
    const nameRow = el('div', 'tb-row');
    const over = list.length > st.board.roster || spent > st.board.budget;
    nameRow.append(name, el('span', over ? 'tb-bad' : 'tb-muted', `${spent} / ${st.board.budget} points · ${list.length} / ${st.board.roster} slots${over ? ' (over: remove some)' : ''}`));
    side.appendChild(nameRow);
    miniList(side, list, (e) => {
      const rm = btn('Remove', 'tb-btn tb-btn--small', `Remove ${e.label} from ${plan.name}`);
      rm.addEventListener('click', () => togglePlan(e));
      return { extra: [rm] };
    });
    if (!list.length) side.appendChild(el('p', 'tb-empty', 'Empty. Use ⋯ → Add to plan on Pokémon in the list.'));
    const acts = el('div', 'tb-row');
    const send = btn('Make a team from this plan', 'tb-btn tb-btn--primary');
    send.disabled = !list.length;
    send.addEventListener('click', () => sendToTeam(list, plan.name));
    const del = btn('Delete plan', 'tb-btn tb-btn--danger');
    del.disabled = st.plans.length < 2;
    del.addEventListener('click', async () => {
      if (!(await confirmDialog({ title: `Delete ${plan.name}?`, body: list.length ? `It has ${plural(list.length, 'Pokémon', 'Pokémon')} (${spent} points). Your picks are not touched.` : 'It is empty.', ok: 'Delete plan' }))) return;
      const at = st.plans.indexOf(plan);
      st.plans = st.plans.filter((p) => p !== plan); st.activePlan = st.plans[0].id; changed();
      toast(`Deleted ${plan.name}.`, { duration: 7000, action: { label: 'Undo', onClick: () => { st.plans.splice(at, 0, plan); st.activePlan = plan.id; changed(); } } });
    });
    acts.append(send, del);
    side.appendChild(acts);
    analysis(side, list, 'plan');
  }
  function renderPlanCompare(side) {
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
    rowOf('Picked by others', (l) => l.filter((e) => { const o = ownerOf(st.board, e.id); return o && o !== me(); }).map((e) => e.label).join(', ') || 'none');
    rowOf('Shared weaknesses', (l) => typeChart(l).filter((r) => r.weak >= 3 && r.resist === 0).map((r) => r.type).join(', ') || 'none');
    rowOf('Missing roles', (l) => (l.length ? gapCheck(ix, l, f).filter((g) => !g.by.length).map((g) => g.label).join(', ') || 'none' : '—'));
    tbl.append(thead, tb);
    const scroll = el('div', 'dr-scroll');
    scroll.appendChild(tbl);
    side.appendChild(scroll);
  }

  function renderOrder(side) {
    const clock = clockOf();
    sub(side, 'Draft order');
    if (!clock) { side.appendChild(el('p', 'tb-hint', 'Add your league mates (More ⋯ → Players and picks each) to set a draft order.')); return; }
    side.appendChild(el('p', 'tb-hint', `${st.order.snake ? 'Snake: the order reverses every round.' : 'Straight: the same order every round.'} The clock counts the picks on this board; use Back or Skip if picks were entered out of order.`));
    const row = el('div', 'tb-row');
    const seg = el('div', 'segmented');
    for (const [v, l] of [[true, 'Snake'], [false, 'Straight']]) {
      const t = btn(l, 'tb-toggle');
      t.setAttribute('aria-pressed', String(st.order.snake === v));
      t.addEventListener('click', () => { st.order.snake = v; changed(); });
      seg.appendChild(t);
    }
    const back = btn('Back a pick', 'tb-btn tb-btn--small');
    back.disabled = clock.i <= 0;
    back.addEventListener('click', () => { st.order.offset--; changed(); });
    const skip = btn('Skip', 'tb-btn tb-btn--small');
    skip.disabled = !clock.cur;
    skip.addEventListener('click', () => { st.order.offset++; changed(); });
    const ord = btn('Change the order', 'tb-btn tb-btn--small tb-btn--primary', 'Move players up or down the draft order');
    ord.addEventListener('click', openOrder);
    row.append(ord, seg, back, skip);
    if (st.order.offset) {
      const rs = btn('Count from the picks again', 'tb-btn tb-btn--small');
      rs.addEventListener('click', () => { st.order.offset = 0; changed(); });
      row.appendChild(rs);
    }
    side.appendChild(row);
    if (clock.cur) {
      const ul = el('ol', 'dr-upnext');
      for (const x of clock.order.slice(clock.i, clock.i + 5)) ul.appendChild(el('li', x === clock.cur ? 'dr-order__cur' : null, `Pick ${x.n} (round ${x.round}): ${playerName(x.pid)}${x.pid === me() ? ' (you)' : ''}`));
      side.appendChild(ul);
      const mine = me() && clock.order.slice(clock.i).find((x) => x.pid === me());
      if (mine) side.appendChild(el('p', 'tb-muted', mine === clock.cur ? 'You are on the clock.' : `Your next pick: pick ${mine.n}, ${plural(mine.n - clock.cur.n, 'pick')} away.`));
    }
    const det = el('details', 'dr-orderbox');
    det.appendChild(el('summary', null, `Order of the ${plural(st.board.players.length, 'player')} (change it here)`));
    const ol = el('ol', 'dr-order');
    st.board.players.forEach((p, i) => {
      const li = el('li', clock.cur?.pid === p.id ? 'dr-order__cur' : null);
      li.append(el('span', null, p.name + (p.id === me() ? ' (you)' : '')));
      const up = btn('↑', 'tb-btn tb-btn--small tb-btn--icon', `Move ${p.name} earlier`);
      up.setAttribute('aria-label', `Move ${p.name} earlier`);
      up.disabled = i === 0;
      up.addEventListener('click', () => { st.board.players = moveItem(st.board.players, i, -1); changed(); });
      const dn = btn('↓', 'tb-btn tb-btn--small tb-btn--icon', `Move ${p.name} later`);
      dn.setAttribute('aria-label', `Move ${p.name} later`);
      dn.disabled = i === st.board.players.length - 1;
      dn.addEventListener('click', () => { st.board.players = moveItem(st.board.players, i, 1); changed(); });
      li.append(up, dn);
      ol.appendChild(li);
    });
    det.appendChild(ol);
    side.appendChild(det);
  }

  function renderBoard(side) {
    const b = board();
    if (!readOnly()) renderOrder(side);
    sub(side, 'Picks by player');
    const grid = el('div', 'dr-players');
    for (const p of b.players) {
      const card = el('details', 'dr-player');
      if (p.id === me() || b.players.length <= 4) card.open = true;
      const bud = budgetOf(b, p.id, byId);
      const h = el('summary', 'dr-player__head');
      h.append(el('strong', null, p.name + (p.id === me() ? ' (you)' : '')), el('span', bud.over || bud.left < 0 ? 'tb-bad' : 'tb-muted', `${bud.count}/${b.roster} · ${bud.left} pts left`));
      card.appendChild(h);
      const picks = picksOf(b, p.id, byId);
      const ul = el('ul', 'dr-player__list');
      for (const e of picks) {
        const li = el('li');
        const img = ctx.sprite(spriteKey(e), { size: 'sm' });
        img.classList.add('dr-player__sprite');
        const name = el('span', 'dr-player__mon');
        const types = el('span', 'dr-row__types');
        for (const t of e.types) types.appendChild(typeBadge(t));
        name.append(nameLink(e, 'dr-player__name'), types);
        li.append(img, name, el('span', 'dr-pts dr-pts--small', String(e.points)));
        if (!readOnly()) {
          const x = btn('⋯', 'tb-btn tb-btn--small tb-btn--icon', `Change who picked ${e.label}, or unpick`);
          x.setAttribute('aria-label', `${e.label}: change who picked it, or unpick`);
          x.addEventListener('click', () => ownerMenu(e, x));
          li.appendChild(x);
        }
        ul.appendChild(li);
      }
      if (!picks.length) ul.appendChild(el('li', 'tb-muted', 'No picks yet'));
      card.appendChild(ul);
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
    sub(side, 'Pick history');
    const hist = el('ol', 'dr-history');
    for (const h of st.history.slice(-30).reverse()) {
      const e = byId.get(h.e);
      const when = new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const text = h.op === 'take' ? `${playerName(h.p)} picked ${e?.label}` : h.op === 'release' ? `${e?.label} unpicked (was ${playerName(h.p)}'s)`
        : h.op === 'move' ? `${e?.label} moved from ${playerName(h.from)} to ${playerName(h.p)}` : h.op === 'board' ? h.label : `Pasted list: ${h.list.length} marked picked`;
      hist.appendChild(el('li', null, `${when} · ${text}`));
    }
    if (!hist.children.length) hist.appendChild(el('li', 'tb-muted', 'Nothing yet.'));
    side.appendChild(hist);
  }

  function sourceText() {
    const out = el('span');
    out.append(`League list: ${preset.source}, ${entries.length} entries, ${preset.budget}-point budget. Usage and partners: MetaLens Reg M-D tournament team sheets. The board is saved only in this browser${clearsAfterAWeek(window) ? ', which deletes it after 7 days without a visit (Apple\'s rule): keep a backup (More ⋯)' : ''}.`);
    if (unmatched.length || illegal.length) {
      const d = el('details', 'dr-unmatched');
      d.appendChild(el('summary', null, `${plural(unmatched.length, 'name')} not matched, ${illegal.length} not legal in Reg M-D`));
      if (unmatched.length) d.appendChild(el('p', null, `Not matched (left out, never guessed): ${unmatched.map((u) => `${u.label} (${u.points})`).join(', ')}`));
      if (illegal.length) d.appendChild(el('p', null, `Not legal in Reg M-D: ${illegal.map((u) => u.label).join(', ')}`));
      out.appendChild(d);
    }
    return out;
  }

  // ---- dialogs -----------------------------------------------------------------------------------------------------
  function openDialog(title, fill) {
    dlg.innerHTML = '';
    const head = el('div', 'tb-dialog__head');
    const h = el('h3', 'dr-h', title);
    h.id = 'dr-dlg-title';
    head.appendChild(h);
    const x = btn('✕', 'tb-btn tb-btn--icon', 'Close');
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => dlg.close());
    head.appendChild(x);
    const body = el('div', 'tb-dialog__body');
    dlg.append(head, body);
    fill(body);
    if (!dlg.open) dlg.showModal();
  }

  /** The only way in: a league code (any capitals) unlocks the draft board and loads the league's players and rules. */
  /** The league-code form, used by the Join card on the page and by the dialog. Never hints at a real code. */
  function codeForm({ onDone } = {}) {
    const row = el('form', 'tb-row dr-code');
    const inp = el('input', 'tb-input dr-code__in');
    inp.placeholder = 'Type your league code';
    inp.autocapitalize = 'characters';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('aria-label', 'League code');
    const go = el('button', 'tb-btn tb-btn--primary', 'Join');
    go.type = 'submit';
    row.append(inp, go);
    const msg = el('p', 'dr-code__msg');
    msg.setAttribute('role', 'status');
    inp.addEventListener('input', () => { msg.textContent = ''; msg.className = 'dr-code__msg'; });
    row.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      go.disabled = true;
      const tpl = await findTemplate(templates, inp.value).catch(() => null);
      go.disabled = false;
      if (!tpl) {
        msg.textContent = inp.value.trim() ? 'That code isn\'t right. Check it with your league and try again.' : 'Type your league code first.';
        msg.className = 'dr-code__msg tb-bad';
        inp.focus();
        inp.select();
        return;
      }
      // A board from before v1.22.0 that couldn't be matched yet has no id: the right code adopts it, nothing is cleared.
      const same = Boolean(st.league) && (!st.league.id || st.league.id === tpl.id);
      if (same) { st.league = { id: tpl.id, name: tpl.name }; host.joined?.(); st.enabled = true; changed(); onDone?.(); if (!st.board.me) openWhoAmI(); return; }
      const hasStuff = st.board.picks.length > 0;
      if (hasStuff && !(await confirmDialog({ title: `Replace this board with ${tpl.name}?`, body: `It loads ${plural(tpl.players.length, 'player')} (${tpl.budget} points, ${tpl.roster} picks each) and clears this board's ${plural(st.board.picks.length, 'pick')}. Plans, wishlist and notes stay. You can undo this.`, ok: 'Replace the board' }))) return;
      const next = boardFromTemplate(tpl, () => uid());
      st.enabled = true;
      st.league = { id: tpl.id, name: tpl.name };
      if (hasStuff) boardChange(`Loaded ${tpl.name}`, next);
      else { st.board = next; changed(); toast(`${tpl.name}: ${plural(tpl.players.length, 'player')} loaded.`); }
      host.joined?.();
      onDone?.();
      openWhoAmI();
    });
    return { row, msg, inp };
  }

  /** On the page while no league is unlocked: the one obvious way in. */
  function renderJoin(box) {
    box.innerHTML = '';
    const head = el('div', 'dr-join__text');
    head.append(el('h3', 'dr-join__title', 'Join a draft league'), el('p', 'tb-hint', 'In a draft league? Type the code your league gave you to open the draft board. Not in one? You can ignore this.'));
    const { row, msg } = codeForm();
    box.append(head, row, msg);
  }

  function openSetup({ intro = false } = {}) {
    openDialog(intro ? 'Join a draft league' : 'League code', (body) => {
      body.appendChild(el('p', 'tb-hint', 'Type the code your league gave you. It opens the draft board with your league\'s players, points and rules.'));
      const { row, msg, inp } = codeForm({ onDone: () => dlg.close() });
      body.append(row, msg);
      setTimeout(() => inp.focus(), 0);
    });
  }

  function openWhoAmI() {
    openDialog('Who are you?', (body) => {
      body.appendChild(el('p', 'tb-hint', 'Tap your name. Your budget and picks show at the top, and you come first when you tap Pick.'));
      const grid = el('div', 'dr-who-grid');
      for (const p of st.board.players) {
        const b = btn(p.name, `tb-btn${p.id === st.board.me ? ' tb-btn--primary' : ''}`);
        b.addEventListener('click', () => { st.board.me = p.id; changed(); dlg.close(); toast(`Hi ${p.name}. Tap Pick on a Pokémon to draft it.`); });
        grid.appendChild(b);
      }
      body.appendChild(grid);
    });
  }

  /** Draft order = the order of board.players. Touch-friendly: drag the handle, or tap Up / Down. One Undo for the lot. */
  function openOrder() {
    let saved = false;
    const remember = () => { if (!saved) { saved = pushHistory({ op: 'board', prev: clone(st.board), label: 'Changed the player order', t: Date.now() }); } };
    const move = (from, to) => {
      const ps = st.board.players;
      if (to < 0 || to >= ps.length || to === from) return;
      remember();
      const [p] = ps.splice(from, 1);
      ps.splice(to, 0, p);
      changed();
    };
    openDialog('Draft order', (body) => {
      const draw = (focusId, focusDir) => {
        body.innerHTML = '';
        body.appendChild(el('p', 'tb-hint', 'Drag a name by its handle, or tap ↑ and ↓. Pick 1 goes to the top name. It saves as you go.'));
        const ol = el('ol', 'dr-order-list');
        const ps = st.board.players;
        ps.forEach((p, i) => {
          const li = el('li', 'dr-order-row');
          li.dataset.id = p.id;
          const handle = btn('⠿', 'tb-btn tb-btn--icon dr-order-handle', `Drag ${p.name}`);
          handle.setAttribute('aria-label', `Drag ${p.name} to a new place`);
          const num = el('span', 'dr-order-num', String(i + 1));
          const name = el('span', 'dr-order-name', `${p.name}${p.id === st.board.me ? ' (you)' : ''}`);
          const up = btn('↑', 'tb-btn tb-btn--icon', `Move ${p.name} up`);
          up.setAttribute('aria-label', `Move ${p.name} up`);
          up.disabled = i === 0;
          up.addEventListener('click', () => { move(i, i - 1); draw(p.id, 'up'); });
          const down = btn('↓', 'tb-btn tb-btn--icon', `Move ${p.name} down`);
          down.setAttribute('aria-label', `Move ${p.name} down`);
          down.disabled = i === ps.length - 1;
          down.addEventListener('click', () => { move(i, i + 1); draw(p.id, 'down'); });
          // drag: pointer events, so it works by touch and mouse; the row follows the finger, drop = new place
          handle.addEventListener('pointerdown', (ev) => {
            ev.preventDefault();
            handle.setPointerCapture(ev.pointerId);
            const rows = [...ol.children];
            const startY = ev.clientY;
            li.classList.add('dr-order-row--drag');
            let target = i;
            const onMove = (e2) => {
              li.style.transform = `translateY(${e2.clientY - startY}px)`;
              target = i;
              rows.forEach((r, j) => {
                if (r === li) return;
                const b = r.getBoundingClientRect();
                const mid = b.top + b.height / 2;
                if (j < i && e2.clientY < mid) target = Math.min(target, j);
                if (j > i && e2.clientY > mid) target = Math.max(target, j);
              });
              rows.forEach((r, j) => r.classList.toggle('dr-order-row--gap', r !== li && j === target));
            };
            const onUp = () => {
              handle.removeEventListener('pointermove', onMove);
              handle.removeEventListener('pointerup', onUp);
              handle.removeEventListener('pointercancel', onUp);
              move(i, target);
              draw(p.id);
            };
            handle.addEventListener('pointermove', onMove);
            handle.addEventListener('pointerup', onUp);
            handle.addEventListener('pointercancel', onUp);
          });
          li.append(handle, num, name, up, down);
          ol.appendChild(li);
        });
        body.appendChild(ol);
        const done = btn('Done', 'tb-btn tb-btn--primary');
        done.addEventListener('click', () => dlg.close());
        body.appendChild(done);
        if (focusId && focusDir) {
          const r = ol.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
          const b = r && [...r.querySelectorAll('button')][focusDir === 'up' ? 1 : 2];
          (b && !b.disabled ? b : r?.querySelector('button'))?.focus();
        }
      };
      draw();
    });
    dlg.addEventListener('close', () => { if (saved) toast('Player order changed.', { duration: 6000, action: undoOf(saved) }); }, { once: true });
  }

  function openPlayers() {
    openDialog('Players', (body) => {
      const draw = () => {
        body.innerHTML = '';
        body.appendChild(el('p', 'tb-hint', `Everyone on this board. ${st.board.budget} points each.`));
        const ros = el('div', 'tb-row');
        ros.appendChild(el('span', 'tb-field__label', 'Picks each'));
        const seg = el('div', 'segmented');
        for (const n of [10, 9]) {
          const r = btn(`${n}`, 'tb-toggle');
          r.setAttribute('aria-pressed', String(st.board.roster === n));
          r.addEventListener('click', () => { st.board.roster = n; changed(); draw(); });
          seg.appendChild(r);
        }
        ros.appendChild(seg);
        body.appendChild(ros);
        const list = el('div', 'dr-plist');
        for (const p of st.board.players) {
          const row = el('div', 'dr-prow');
          const inp = el('input', 'tb-input');
          inp.value = p.name;
          inp.setAttribute('aria-label', `Name of ${p.name}`);
          inp.addEventListener('change', () => { p.name = inp.value.trim().slice(0, 40) || p.name; changed(); });
          const count = picksOf(st.board, p.id, byId).length;
          const rm = btn('Remove', 'tb-btn tb-btn--small tb-btn--danger', `Remove ${p.name}`);
          rm.disabled = st.board.players.length < 2;
          rm.addEventListener('click', async () => {
            const ok = await confirmDialog({
              title: `Remove ${p.name}?`,
              body: count ? `${p.name} has ${plural(count, 'pick')}. They all go back to the pool. You can undo this.` : `${p.name} has no picks yet. You can undo this.`,
              ok: `Remove ${p.name}`,
            });
            if (!ok) return;
            const r = removePlayer(st.board, p.id);
            boardChange(`Removed ${p.name}${r.released ? ` and ${plural(r.released, 'pick')}` : ''}`, r.board);
            if (dlg.open) draw();
          });
          row.append(inp, el('span', 'tb-muted dr-small', plural(count, 'pick')), rm);
          list.appendChild(row);
        }
        body.appendChild(list);
        const add = el('form', 'tb-row');
        const inp = el('input', 'tb-input');
        inp.placeholder = 'New player name';
        inp.setAttribute('aria-label', 'New player name');
        const b = el('button', 'tb-btn tb-btn--primary', 'Add player');
        b.type = 'submit';
        add.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const n = inp.value.trim().slice(0, 40);
          if (!n) return;
          if (st.board.players.length >= 24) { toast('A board holds up to 24 players.', { type: 'error' }); return; }
          st.board.players.push({ id: uid(), name: n });
          changed(); draw();
          body.querySelector('input[aria-label="New player name"]')?.focus();
        });
        add.append(inp, b);
        body.appendChild(add);
      };
      draw();
    });
  }

  function openScout(name, picks) {
    openDialog(`Scout · ${name}`, (body) => {
      body.appendChild(el('p', 'tb-hint', `${plural(picks.length, 'pick')}: ${picks.map((e) => e.label).join(', ')}.`));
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
      body.appendChild(el('p', 'tb-hint', 'Saved only in this browser. Tags are comma separated; type # or a tag name in the search to filter by it.'));
      const ta = el('textarea', 'tb-input dr-paste');
      ta.rows = 4;
      ta.maxLength = 300;
      ta.value = n.text;
      ta.setAttribute('aria-label', `Note for ${e.label}`);
      const tg = el('input', 'tb-input dr-tagsin');
      tg.value = n.tags.join(', ');
      tg.placeholder = 'Tags, e.g. trick room, backup, scary';
      tg.setAttribute('aria-label', 'Tags');
      body.append(ta, tg);
      const used = allTags(st.notes);
      if (used.length) {
        const chips = el('div', 'tb-row');
        for (const t of used) {
          const c = btn(`#${t}`, 'tb-btn tb-btn--small', `Add tag ${t}`);
          c.addEventListener('click', () => { tg.value = parseTags(`${tg.value},${t}`).join(', '); });
          chips.appendChild(c);
        }
        body.appendChild(chips);
      }
      const row = el('div', 'tb-row');
      const ok = btn('Save', 'tb-btn tb-btn--primary');
      ok.addEventListener('click', () => {
        const text = ta.value.trim().slice(0, 300);
        const tags = parseTags(tg.value);
        if (text || tags.length) st.notes[e.id] = { text, tags }; else delete st.notes[e.id];
        dlg.close(); changed();
      });
      const del = btn('Delete note', 'tb-btn tb-btn--danger');
      del.disabled = !st.notes[e.id];
      del.addEventListener('click', () => { delete st.notes[e.id]; dlg.close(); changed(); });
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
        const nm = el('div');
        nm.appendChild(nameLink(e));
        th.append(ctx.sprite(spriteKey(e), { size: 'sm' }), nm);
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
      const row = el('div', 'tb-row');
      const clr = btn('Clear compare', 'tb-btn');
      clr.addEventListener('click', () => { cmp = []; dlg.close(); host.refresh(); });
      row.appendChild(clr);
      body.appendChild(row);
    });
  }

  function openPaste() {
    openDialog('Paste a list of picks', (body) => {
      body.appendChild(el('p', 'tb-hint', 'One name per line (or comma separated), spelled as on the league list or as in Showdown. Names that match exactly are marked as picked; anything else is listed back, never guessed.'));
      const ta = el('textarea', 'tb-input dr-paste');
      ta.rows = 8;
      ta.setAttribute('aria-label', 'Names to mark as picked');
      const who = el('select', 'tb-select');
      who.setAttribute('aria-label', 'Picked by');
      for (const p of st.board.players) who.appendChild(Object.assign(el('option', null, p.name), { value: p.id }));
      if (st.board.me) who.value = st.board.me;
      const go = btn('Mark as picked', 'tb-btn tb-btn--primary');
      const out = el('div', 'dr-paste-out');
      go.addEventListener('click', () => {
        const { matched, unknown } = matchPasted(ta.value, entries);
        const pid = who.value;
        const done = [], skipped = [];
        for (const e of matched) {
          if (ownerOf(st.board, e.id)) { skipped.push(`${e.label} (already picked)`); continue; }
          // Same rules as a single Pick, checked against the picks marked so far, so a long list can't go over budget.
          const why = pickProblem(st.board, e, pid, byId);
          if (why) { skipped.push(`${e.label} (${playerName(pid)} ${why})`); continue; }
          st.board.picks.push({ e: e.id, p: pid, t: Date.now() });
          done.push(e.id);
        }
        if (done.length) pushHistory({ op: 'bulk', list: done, t: Date.now() });
        changed();
        out.innerHTML = '';
        out.appendChild(el('p', null, `Marked ${done.length} as picked by ${playerName(pid)}.`));
        if (skipped.length) out.appendChild(el('p', null, `Skipped: ${skipped.join(', ')}`));
        if (unknown.length) out.appendChild(el('p', 'tb-bad', `Not on the league list (check the spelling): ${unknown.join(', ')}`));
      });
      const row = el('div', 'tb-row');
      const lab = el('label', 'tb-field');
      lab.append(el('span', 'tb-field__label', 'Picked by'), who);
      row.append(lab, go);
      body.append(ta, row, out);
      ta.focus();
    });
  }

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

  /** Save the whole board as a file on this device (also offered when the browser can't save). */
  function downloadBackup() {
    const text = JSON.stringify(backupOf(st), null, 1);
    const a = el('a');
    a.href = `data:application/json;charset=utf-8,${encodeURIComponent(text)}`;
    a.download = `metalens-draft-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    toast('Backup saved.');
  }
  function openBackup() {
    openDialog('Backup and restore', (body) => {
      body.appendChild(el('p', 'tb-hint', 'Save this board as a file to move it to another phone or computer, then restore it there. The file holds your players, picks, plans, wishlist, notes and draft order. It stays on your device: nothing is uploaded.'));
      const row = el('div', 'tb-row');
      const save1 = btn('Download backup', 'tb-btn tb-btn--primary');
      save1.addEventListener('click', () => {
        downloadBackup();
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
        if (!(await confirmDialog({ title: `Replace this board with the backup${r.saved ? ` from ${r.saved.slice(0, 10)}` : ''}?`, body: `${summary}. Undo brings back this board with its plans, wishlist and notes.`, ok: 'Restore' }))) return;
        const before = extrasOf(st);
        Object.assign(st, { plans: r.plans.length ? r.plans : [{ id: uid(), name: 'Plan A', ids: [] }], wishlist: r.wishlist, notes: r.notes, order: r.order });
        st.activePlan = st.plans.some((p) => p.id === r.activePlan) ? r.activePlan : st.plans[0].id;
        st.enabled = true;
        if (dlg.open) dlg.close();
        boardChange('Restored a backup', r.board, before);
        toast(`Restored: ${summary}.${r.dropped ? ` ${plural(r.dropped, 'unknown item was', 'unknown items were')} left out.` : ''}`, { duration: 7000 });
      });
      row.append(save1, load, input);
      body.append(row, out);
    });
  }

  function sendToTeam(list, name) {
    let filled = 0;
    const sets = list.map((e) => { const r = draftSet(ix, e, f, teams); if (r.filled) filled++; return r.set; });
    host.addBox(name.slice(0, 40), sets);
    toast(`${name} is in the Team tab as a box. Megas are locked to their stones. ${filled} of ${sets.length} start on the most common Reg M-D set (Stat Points and natures are yours to add).`, { duration: 7000 });
  }

  return {
    renderJoin,
    ready,
    FORMAT,
    // Locked until this browser has entered a league code: no board, players or options before that, even from an old
    // #tool=draft link, a share link or a board saved by an older version.
    get on() { return Boolean(st?.league && (st.enabled || shared)); },
    get unlocked() { return Boolean(st?.league); },
    get shared() { return Boolean(shared); },
    get ui() { return st.ui; },
    get entries() { return entries; },
    get pending() { return saver.pending; },
    usePct,
    enable() {
      if (!st.league) { openSetup({ intro: true }); return; }
      st.enabled = true;
      changed();
      if (!st.board.me && !shared) openWhoAmI();
    },
    disable() { st.enabled = false; changed(); },
    save, flush: () => saver.flush(),
    TABS, renderPanel, renderStrip, sourceText,
    actionsFor, flagsFor, rowClass, extraTests, extraGroups, chipLabel, showTest,
    openSetup,
    draftSetOf: (e) => draftSet(ix, e, f, teams),
  };
}
