// Boot, ctx, view computation, section mounting. See CLAUDE.md "Sections" contract.

import { store } from './state.js';
import * as data from './data.js';
import { sprite, spriteUrl } from './ui/sprites.js';
import { mountFilterbar } from './ui/filterbar.js';
import { mountChips } from './ui/chips.js';
import { mountDrawer } from './ui/drawer.js';
import { renderMetaLine } from './ui/meta.js';
import { fmt } from './ui/fmt.js';
import { chartTheme, onTheme, notifyThemeSubs, withChartDefaults } from './ui/echarts-theme.js';
import { toast } from './ui/toast.js';
import { installTips } from './ui/tip.js';
import { installKeyActivation, installSkipLink } from './ui/keys.js';
import { installPixelField } from './ui/pixelfield.js';
import { isStale } from './lib/stale.js';
import { mountSecnav, mountHowto } from './ui/secnav.js';
import { mountSettings } from './ui/settings.js';
import { mountClock } from './ui/clock.js';
import { mountModeSwitch } from './ui/modeswitch.js';
import { regFamily } from './lib/state-core.js';
import { applySiteArchetypes } from './lib/site-archetypes.js';
import { megaBase } from './lib/names.js';
import { rulesFor } from './lib/stats.js';

const SECTION_IDS = [
  'snapshot', 'usage', 'quadrant', 'pokedex', 'newcomers', 'types', 'items', 'archetypes',
  'teammates', 'speed', 'trends', 'countries', 'library', 'samples', 'players', 'scanner', 'threats', 'moves', 'compare', 'events', 'digest', 'methodology',
];

// Sections with no data in Showdown mode (no team sheets); hidden by CSS and skipped in updates.
const TEAM_ONLY = new Set(['archetypes', 'countries', 'library', 'scanner', 'events']);
// Sections with data only in Showdown mode (Smogon sample teams); hidden by CSS and skipped in VGC updates.
const SHOWDOWN_ONLY = new Set(['samples', 'players']);

// Every chart is created through this: a full redraw (setOption with notMerge)
// while the pointer is over a chart disposes the tooltip component while a show
// is still pending, and ECharts then writes into a removed element (throws).
// Hiding the tooltip first avoids it for all sections.
function safeEcharts(echarts) {
  if (!echarts) return echarts;
  return {
    ...echarts,
    init(...args) {
      const inst = echarts.init(...args);
      const setOption = inst.setOption.bind(inst);
      inst.setOption = (opt, ...rest) => {
        try { inst.dispatchAction({ type: 'hideTip' }); } catch { /* no tooltip yet */ }
        return setOption(withChartDefaults(opt), ...rest);
      };
      return inst;
    },
  };
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function placeholderBox(el, title) {
  const box = document.createElement('div');
  box.className = 'section-placeholder';
  box.textContent = `${title || 'This section'} — coming soon`;
  el.appendChild(box);
}

async function loadSectionModule(id) {
  try {
    const mod = await import(`./sections/${id}.js`);
    return mod?.default || null;
  } catch (err) {
    console.warn(`[main] section "${id}" not available yet:`, err?.message || err);
    return null;
  }
}

async function loadLib() {
  // js/lib/* is owned by a parallel agent; tolerate it not existing yet so the
  // shell is testable in isolation (acceptance criteria allows this).
  const [stateCore, aggregate, types] = await Promise.all([
    import('./lib/state-core.js'),
    import('./lib/aggregate.js'),
    import('./lib/types.js').catch(() => ({ TYPE_COLORS: {} })),
  ]);
  return { stateCore, aggregate, types };
}

// Shows what prefs-init.js hid below the filter bar while it was being built (wide screens, CLS). The retro skin also
// waits for its pixel fonts (at most 1.5 s): they are wider than any fallback, so the bar could rewrap when they land and
// push the page down (CLS up to ~0.6 with a slow font, v1.23.10). fonts.css gives them size-matched fallbacks as well.
const RETRO_FONTS = ["400 1em 'Silkscreen'", "400 1em 'Press Start 2P'", "400 1em 'VT323'"];
function filterbarReady({ now = false } = {}) {
  const root = document.documentElement;
  const show = () => root.removeAttribute('data-fb-pending');
  if (now || root.getAttribute('data-skin') !== 'retro' || !document.fonts?.load) { show(); return; }
  const fonts = Promise.allSettled(RETRO_FONTS.map((f) => document.fonts.load(f)));
  Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1500))]).then(show, show);
}

async function boot() {
  installTips();
  installKeyActivation();
  installSkipLink();
  installPixelField();
  // Keyboard focus and anchor jumps scroll things below the sticky header +
  // filter bar instead of behind them (html scroll-padding-top uses this).
  // The header wraps to two rows on narrow screens, so its real height is
  // measured too (the filter bar sticks right under it).
  const stickybar = document.querySelector('.stickybar');
  const header = document.querySelector('.site-header');
  if (stickybar && header) {
    const rootStyle = document.documentElement.style;
    const ro = new ResizeObserver(() => {
      rootStyle.setProperty('--header-real', `${header.offsetHeight}px`);
      const h = getComputedStyle(stickybar).position === 'sticky' ? stickybar.offsetHeight : 0;
      rootStyle.setProperty('--stickybar-h', `${h}px`);
    });
    ro.observe(stickybar);
    ro.observe(header);
  }
  const secnav = mountSecnav(document.getElementById('secnav'));
  const howto = document.getElementById('howto');
  mountHowto(howto);
  const headerHost = document.getElementById('header-controls');
  const clock = mountClock(headerHost, fmt);
  mountSettings(headerHost, { howto });
  // Everything the first screen needs starts loading now, side by side. (Asked for one after the other, the ~25 section
  // modules alone cost a phone on a slow network 3 to 4 seconds of waiting.) They are still mounted in page order below.
  const libLoad = loadLib();
  libLoad.catch(() => {}); // handled where it is awaited
  const sectionLoads = new Map([...SECTION_IDS, 'deepdive'].map((id) => [id, loadSectionModule(id)]));
  let manifest, dex;
  mountModeSwitch(document.getElementById('header-mode'), store, () => manifest);

  try {
    [manifest, dex] = await Promise.all([data.loadManifest(), data.loadDex()]);
  } catch (err) {
    toast(`Could not load core data: ${err.message}`, { type: 'error', duration: 0 });
    filterbarReady();
    document.querySelectorAll('.section__mount').forEach((el) => placeholderBox(el, 'Data unavailable'));
    return;
  }
  clock.setManifest(manifest);
  store.setRegs((manifest.regs || []).map((r) => r.id), manifest.current);
  // The "New" jump link belongs to regulations with additions (sections/newcomers.js). It takes its place in the row
  // right away: appearing together with the first figures, it made the whole first screen count as one big jump.
  document.querySelector('#secnav a[data-jump="newcomers"]')?.toggleAttribute('hidden', !manifest.regs?.find((r) => r.id === store.get().reg)?.additions);
  // The regulation on screen: its files are asked for before the page is built, and picked up by render().
  {
    const { reg, rating } = store.get();
    const showdown = regFamily(reg) === 'showdown';
    if (!showdown) data.loadTeamsFile(reg).catch(() => {});
    if (!store.get().tool) {
      data.loadLadderFile(reg, showdown ? rating : '1760');
      if (!showdown) data.loadRankedFile(reg);
    }
  }
  if (isStale(manifest.generated)) {
    const note = document.getElementById('stale-notice');
    // short enough for one line on a phone: it pushes the page down as it appears
    note.textContent = `Data from ${manifest.generated.slice(0, 10)}: the weekly update may have failed.`;
    note.hidden = false;
  }

  let lib;
  try {
    lib = await libLoad;
  } catch (err) {
    console.warn('[main] js/lib not ready yet:', err?.message || err);
    toast('Data engine (js/lib) is not built yet — showing shell only.', { type: 'error', duration: 0 });
    document.querySelectorAll('.section__mount').forEach((el) => placeholderBox(el, el.closest('.section')?.dataset.title));
    mountShellOnly(manifest, dex);
    return;
  }

  const { decodeChunked, filterTeams, previousPeriod, projectTeams, speciesChipFilter, fieldChips } = lib.aggregate;

  const ladderCache = new Map();
  const rankedCache = new Map();

  function prevRegId(reg) {
    const ids = (manifest.regs || []).map((r) => r.id).filter((id) => regFamily(id) === regFamily(reg));
    const i = ids.indexOf(reg);
    return i > 0 ? ids[i - 1] : null;
  }

  let lastView = null; // the last computed view (declared here: ctx.teamLabel reads it)
  let detailsOpened = false; // a deep dive opened from a tool compares with the previous regulation too
  const ctx = {
    store,
    dex,
    echarts: safeEcharts(window.echarts),
    sprite: (key, opts) => sprite(key, dex, opts),
    spriteUrl: (key, opts) => spriteUrl(key, dex, opts),
    openDrawer: (key) => drawerApi.open(key),
    // Open a Showdown player in the Players & replays lookup (from anywhere, e.g. a deep-dive "Top users" row).
    showPlayer: (name) => { drawerApi.close(); document.dispatchEvent(new CustomEvent('metalens:player', { detail: { name } })); },
    scan: (paste) => mounted.find((m) => m.id === 'scanner')?.api?.load?.(paste), // load + scan a team in the Scanner
    teamLabel: (id) => { // "Player · Event" for a team chip, from the loaded regulation
      const t = lastView?.regTeams.find((x) => x.id === id);
      return t ? `${t.player || 'Unknown'} · ${t.ev?.name || t.date || ''}` : null;
    },
    listReplays: async (userid, opts) => data.listShowdownReplays(userid, { ...opts, replayPage: (await import('./lib/replays.js')).replayPage }), // one page of a user's public replays
    lookupPlayer: async (userid, format) => data.lookupShowdownUser(userid, format, { parseReplay: (await import('./lib/replays.js')).parseReplay }), // live Showdown lookup (players section)
    loadPokedex: (family) => data.loadPokedexFile(family || 'vgc'), // lazy: the Pokédex section loads its roster after first paint
    loadLearnsets: (family) => data.loadLearnsetsFile(family || 'vgc'), // lazy: only when a Pokédex move filter first needs it
    loadTeambuilder: () => data.loadTeambuilder(), // Teambuilder tool: legal data per format
    loadDraftLeague: () => data.loadDraftLeague(), // Draft tool: league preset
    loadLeagueTemplates: () => data.loadLeagueTemplates(), // Teambuilder draft mode: league codes
    loadTeams: (reg) => ensureReg(reg), // decoded tournament teams of a regulation (Teambuilder usage)
    generated: manifest.generated?.slice(0, 10),
    // Deep dive from a tool: the drawer reads the dashboard's view, so it first moves to that regulation (VGC, tournaments).
    openDetails: (key, reg) => {
      const s = store.get();
      if (reg && s.reg !== reg) store.set({ reg, source: 'tournaments', chips: [] }, { replace: true });
      detailsOpened = true;
      if (lastView) prevRegTeamsFor(lastView.state);
      drawerApi.open(key);
    },
    loadRanked: (reg) => getRanked(reg), // lazy: the deep dive's regulation shift loads the previous reg's ranked file
    prevReg: prevRegId,
    chip: (kind, value, event) => store.addChip({ kind, value, neg: !!(event && (event.shiftKey || event.altKey)) }),
    hover: (key) => { for (const s of mounted) s.api?.highlight?.(key); },
    meta: (el, opts) => renderMetaLine(el, { ...opts, updated: manifest.generated?.slice(0, 10) }),
    cssVar,
    fmt,
    chartTheme,
    onTheme,
  };

  const drawerApi = mountDrawer(document.getElementById('deepdive'));
  const chipsApi = mountChips(document.getElementById('chips'), ctx);
  const filterbarApi = mountFilterbar(document.getElementById('filterbar'), ctx, manifest);
  filterbarReady();

  const NO_TEAMS = { teams: [], events: [], matches: [] };
  const yieldToMain = () => (globalThis.scheduler?.yield
    ? globalThis.scheduler.yield()
    : new Promise((r) => setTimeout(r, 0)));
  // Decoding team sheets gives the page its turn back every 12 ms, however fast or slow the phone is.
  let sliceStart = 0;
  const yieldDecode = async () => {
    if (performance.now() - sliceStart < 12) return;
    await yieldToMain();
    sliceStart = performance.now();
  };
  const toolOpen = () => Boolean(store.get().tool);

  // Header tools (state.tool): mounted on first use, the dashboard stays mounted underneath (hidden by CSS).
  const tools = new Map();
  // v1.19: the Draft board is a mode of the Teambuilder. Old #tool=draft links open the Teambuilder with it on.
  let draftLink = false;
  ctx.consumeDraftLink = () => { const v = draftLink; draftLink = false; return v; };
  async function syncTool(s) {
    if (s.tool === 'draft') { draftLink = true; store.set({ tool: 'teambuilder' }); return; }
    const id = s.tool;
    for (const [tid, t] of tools) t.section.hidden = tid !== id;
    if (!id) return;
    if (!tools.has(id)) {
      const section = document.querySelector(`[data-tool-section="${id}"]`);
      if (!section) return;
      tools.set(id, { section, api: null });
      section.hidden = false;
      try {
        const mod = await import(`./tools/${id}.js`);
        tools.get(id).api = mod.default.mount(section.querySelector('.tool__mount'), ctx);
      } catch (err) { console.warn(`[main] tool "${id}" failed:`, err); toast(`Could not open the ${id}: ${err.message}`, { type: 'error' }); }
    } else tools.get(id).api?.show?.();
  }
  let lastTool = store.get().tool;
  store.subscribe((s) => {
    if (s.tool === lastTool) return;
    lastTool = s.tool;
    syncTool(s);
    window.scrollTo(0, 0);
  });
  if (toolOpen()) {
    // Opened from a Teambuilder link: the tool comes first, the dashboard underneath it is built after that.
    await syncTool(store.get());
    await data.loadTeambuilder().catch(() => {}); // the tool says so itself when this fails
    await yieldToMain();
  }

  // Mount grid sections (tolerant of missing modules) + the deepdive drawer module.
  const mounted = [];
  for (const id of SECTION_IDS) {
    const sectionEl = document.querySelector(`[data-section="${id}"]`);
    const mountEl = sectionEl?.querySelector('.section__mount');
    if (!mountEl) continue;
    const def = await sectionLoads.get(id);
    if (def) {
      try {
        mounted.push({ id, api: def.mount(mountEl, ctx), available: def.available }); // available(view): optional, see below
      } catch (err) {
        console.warn(`[main] section "${id}" failed to mount:`, err);
        placeholderBox(mountEl, sectionEl.dataset.title);
      }
    } else {
      placeholderBox(mountEl, sectionEl.dataset.title);
    }
  }
  {
    const deepdiveEl = document.querySelector('#deepdive [data-section="deepdive"]');
    const def = await sectionLoads.get('deepdive');
    if (def) {
      try { mounted.push({ id: 'deepdive', api: def.mount(deepdiveEl, ctx) }); }
      catch (err) { console.warn('[main] deepdive failed to mount:', err); placeholderBox(deepdiveEl, 'Deep Dive'); }
    } else {
      placeholderBox(deepdiveEl, 'Deep Dive');
    }
  }

  async function ensureReg(reg) {
    if (regFamily(reg) === 'showdown') return NO_TEAMS; // ladder only: there are no team sheets
    // Chunked so a big regulation (M-B: 33k teams) never freezes a phone for one long task.
    return data.getDecoded(reg, dex, async (file, d) => {
      const out = await decodeChunked(file, d, yieldDecode, 50);
      applySiteArchetypes(out.teams, reg, d); // website-only archetypes (never in the research export)
      return out;
    });
  }

  // The shared `dex` object is swapped in place per mode (sections hold a reference to it):
  // Showdown mode uses the base-game Dex (dex-natdex.json), VGC the Champions one.
  let vgcDex = null; // snapshot of the Champions dex, taken lazily at the first switch
  let dexFamily = 'vgc';
  async function ensureDex(family) {
    if (family === dexFamily) return;
    vgcDex ||= { species: { ...dex.species }, moves: { ...dex.moves }, items: { ...dex.items } };
    const src = family === 'showdown' ? await data.loadDexFile('natdex') : vgcDex;
    for (const k of ['species', 'moves', 'items']) {
      for (const key of Object.keys(dex[k])) delete dex[k][key];
      Object.assign(dex[k], src[k] || {});
    }
    dexFamily = family;
  }

  async function getLadder(reg, rating = '1760') {
    const k = `${reg}|${rating}`;
    if (ladderCache.has(k)) return ladderCache.get(k);
    const l = await data.loadLadderFile(reg, rating);
    ladderCache.set(k, l);
    return l;
  }

  const samplesCache = new Map();
  async function getSamples(reg) {
    if (!samplesCache.has(reg)) samplesCache.set(reg, await data.loadSamplesFile(reg));
    return samplesCache.get(reg);
  }

  const playersCache = new Map();
  async function getPlayers(reg) {
    if (!playersCache.has(reg)) playersCache.set(reg, await data.loadPlayersFiles(reg));
    return playersCache.get(reg);
  }

  async function getRanked(reg) {
    if (!rankedCache.has(reg)) rankedCache.set(reg, await data.loadRankedFile(reg));
    return rankedCache.get(reg);
  }

  // --- rendering -----------------------------------------------------------
  // Sections are only updated while they are on (or near) screen. Off-screen
  // sections are marked dirty and catch up when they scroll into view, so a
  // filter click only pays for what you can see. Updates yield to the browser
  // between sections so clicks and scrolling stay responsive, and a render
  // that has been superseded by a newer state stops early.
  const ALWAYS = new Set(['deepdive']);
  const nearView = new Set();
  const dirty = new Set();
  let renderSeq = 0;

  // <html data-rendering> is present while any section is out of date (tests
  // wait on it; it is also a handy hook for a loading indicator).
  // Each dirty section also carries aria-busy (css shows a thin accent bar on it).
  const sectionEls = new Map(mounted.map((s) => [s.id, document.querySelector(`main [data-section="${s.id}"]`)]));
  const syncPending = () => {
    document.documentElement.toggleAttribute('data-rendering', dirty.size > 0 && !toolOpen());
    for (const [id, el] of sectionEls) el?.setAttribute('aria-busy', String(dirty.has(id)));
  };

  function updateSection(s, view) {
    dirty.delete(s.id);
    try { s.api?.update?.(view); } catch (err) { console.warn(`[main] section "${s.id}" update failed:`, err); }
    syncPending();
  }

  const idle = window.requestIdleCallback
    ? (fn) => window.requestIdleCallback(fn, { timeout: 1500 })
    : (fn) => setTimeout(fn, 50);

  // Off-screen sections catch up one at a time in idle time, so they are
  // current by the time you scroll to them, without blocking input.
  let idleQueued = false;
  function queueIdleCatchUp() {
    if (idleQueued) return;
    idleQueued = true;
    idle(() => {
      idleQueued = false;
      if (rendering || !lastView || toolOpen()) return; // under a tool the dashboard is hidden: it catches up when the tool closes
      const s = mounted.find((m) => dirty.has(m.id));
      if (!s) return;
      updateSection(s, lastView);
      queueIdleCatchUp();
    });
  }

  // A section whose cards join the main grid (display: contents on wide screens: Showdown teammates, VGC trends)
  // has no box of its own and never intersects, so each section's mount and cards are observed too; a section is
  // near view while any of its targets is.
  const nearTargets = new Map(); // section id -> Set of intersecting targets
  const io = new IntersectionObserver((entries) => {
    let any = false;
    for (const e of entries) {
      const id = e.target.closest('[data-section]').dataset.section;
      const set = nearTargets.get(id) || new Set();
      nearTargets.set(id, set);
      if (e.isIntersecting) { set.add(e.target); any = true; } else set.delete(e.target);
      if (set.size) nearView.add(id); else nearView.delete(id);
    }
    if (any && lastView && !rendering) flushVisible(lastView, renderSeq);
  }, { rootMargin: '400px 0px' });

  async function flushVisible(view, seq) {
    for (const s of mounted) {
      if (!dirty.has(s.id) || !(nearView.has(s.id) || ALWAYS.has(s.id))) continue;
      if (seq !== renderSeq || lastView !== view) return;
      updateSection(s, view);
      await yieldToMain();
    }
  }
  for (const s of mounted) {
    const el = document.querySelector(`main [data-section="${s.id}"]`);
    if (!el) continue;
    io.observe(el);
    for (const card of el.querySelectorAll(':scope > .section__mount, :scope > .section__mount > .card')) io.observe(card);
  }
  secnav.observeCards(); // the cards exist now (a display: contents section only has their boxes)

  let raf = null;
  let rendering = false;
  function scheduleRender() {
    if (raf) return;
    // rAF + task: let the browser paint the immediate feedback (the new chip,
    // the pressed button) before the recompute starts.
    raf = requestAnimationFrame(() => setTimeout(() => { raf = null; render(); }, 0));
  }

  // The previous regulation's file (up to ~9 MB) is only needed for the
  // "change vs previous period" deltas, so it is fetched after first paint
  // instead of blocking it. Sections that use view.prev refresh when it lands.
  const PREV_USERS = ['snapshot', 'usage', 'trends', 'deepdive'];
  const prevLoading = new Set();
  function prevRegTeamsFor(state) {
    const pReg = prevRegId(state.reg);
    if (!pReg) return [];
    const cached = data.getDecodedSync(pReg);
    if (cached) return filterTeams(cached.teams, state, [], dex);
    if (!prevLoading.has(pReg) && (!toolOpen() || detailsOpened)) {
      prevLoading.add(pReg);
      const load = () => ensureReg(pReg).then(() => {
        const st = store.get();
        if (st.reg !== state.reg || !lastView) return;
        const view = { ...lastView, prev: computePrev(st, lastView.regTeams) };
        lastView = view;
        for (const s of mounted) {
          if (!PREV_USERS.includes(s.id)) continue;
          if (nearView.has(s.id)) updateSection(s, view); else dirty.add(s.id);
        }
        syncPending();
        queueIdleCatchUp();
      }).catch((err) => console.warn('[main] previous regulation load failed:', err));
      (window.requestIdleCallback || ((fn) => setTimeout(fn, 200)))(load, { timeout: 3000 });
    }
    return null; // not loaded yet
  }

  function computePrev(state, regTeams) {
    try {
      const prevRegTeams = prevRegTeamsFor(state);
      const window = previousPeriod(regTeams, state, prevRegTeams || []);
      // Without the previous regulation loaded yet, show no deltas rather than
      // comparing against an empty period.
      if (prevRegTeams === null && window.length === 0) return null;
      // Compare like with like: the same chips (and Pokémon-level projection)
      // as the current view. previousPeriod already applied the bar filters.
      return projectTeams(filterTeams(window, {}, state.chips, dex), state.chips, dex);
    } catch (err) { console.warn('[main] previousPeriod failed:', err); return []; }
  }

  // Ladder / ranked files hold per-species rows, so the chips that can be checked
  // per species (Pokémon, type, weak-to) filter those rows here, once, for every
  // section. (Usage shares stay shares of all battles.)
  function chipLadder(ladder, test) {
    if (!test || !ladder?.months) return ladder;
    return {
      ...ladder,
      months: ladder.months.map((m) => ({ ...m, mons: Object.fromEntries(Object.entries(m.mons).filter(([k, row]) => test(k, row))) })),
    };
  }
  const megaFormsOf = (name) => Object.keys(dex.species).filter((k) => megaBase(k, dex) === name); // per forme: Meowstic-F -> Meowstic-F-Mega only
  function chipRanked(ranked, test) {
    if (!test || !ranked?.seasons) return ranked;
    // The game tracks Megas under the base species (+ stone), so a base name also
    // passes when one of its Mega forms does.
    const ok = (name) => test(name) || megaFormsOf(name).some(test);
    return {
      ...ranked,
      seasons: ranked.seasons.map((se) => ({
        ...se,
        mons: Object.fromEntries(Object.entries(se.mons).filter(([k]) => ok(k))),
        ranking: se.ranking ? se.ranking.filter(ok) : se.ranking,
      })),
    };
  }

  async function render() {
    if (rendering) { scheduleRender(); return; }
    rendering = true;
    const seq = ++renderSeq;
    const state = store.get();
    try {
      const family = regFamily(state.reg);
      const regMeta = (manifest.regs || []).find((r) => r.id === state.reg);
      // A VGC regulation with no Smogon month yet (a new one) has no Ladder source (its button is disabled): switching to
      // it from Ladder, or an old link, falls back to Tournaments instead of a page of empty cards. Re-renders via the store.
      if (family === 'vgc' && state.source === 'ladder' && regMeta && !regMeta.ladderMonths?.length) {
        store.set({ source: 'tournaments' }, { replace: true }); // replace: Back must not bounce into the fallback again
        return;
      }
      const [, regData, ladder, ranked, samples, players] = await Promise.all([
        ensureDex(family), ensureReg(state.reg), getLadder(state.reg, family === 'showdown' ? state.rating : '1760'),
        family === 'showdown' ? { reg: state.reg, seasons: [] } : getRanked(state.reg), // no in-game ranked data for Showdown formats
        family === 'showdown' ? getSamples(state.reg) : null,
        family === 'showdown' ? getPlayers(state.reg) : null,
      ]);
      const teams = filterTeams(regData.teams, state, state.chips, dex);
      // The Scanner compares one team with the rest of the field, so a team chip (one team)
      // must not shrink its reference: same filters, minus team chips.
      const noTeamChips = fieldChips(state.chips);
      const field = noTeamChips.length === state.chips.length ? teams : filterTeams(regData.teams, state, noTeamChips, dex);
      const base = filterTeams(regData.teams, state, [], dex);
      const prev = computePrev(state, regData.teams);

      // teams: whole teams in view (team-level sections). monTeams: the same teams
      // reduced to the Pokémon that pass type/item/move chips (Pokémon-level sections).
      const monTeams = projectTeams(teams, state.chips, dex);
      // Deep dive: any Pokémon can be opened, under the type/item/move chips only.
      const ddTeams = projectTeams(teams, state.chips, dex, { keys: false });
      // Ladder / in-game ranked rows are per species: which chips can apply there.
      const speciesFilter = speciesChipFilter(state.chips, dex, { sets: family === 'showdown' }); // Showdown: item/move chips filter ladder rows
      const view = {
        state, reg: state.reg, family: family === 'showdown' ? 'natdex' : 'vgc', officialTiers: state.reg === 'ND' /* NDD groups by usage tiers (owner 2026-11-25) */, regMeta, rules: rulesFor(regMeta), manifest, dex, teams, field, monTeams, ddTeams, speciesFilter, base, prev, matches: regData.matches,
        ladder: chipLadder(ladder, speciesFilter.test), ladderAll: ladder /* before chips */, ranked: chipRanked(ranked, speciesFilter.test), regTeams: regData.teams, samples, players,
      };
      lastView = view;
      filterbarApi.update(view);
      if (state.chips.some((c) => c.kind === 'team')) chipsApi.update(state); // team chips can be named now
      const showdown = family === 'showdown';
      for (const s of mounted) {
        if (showdown ? TEAM_ONLY.has(s.id) : SHOWDOWN_ONLY.has(s.id)) continue;
        // A section with available(view) applies to some views only (e.g. newcomers: regulations with additions):
        // otherwise it and its jump link are hidden and it is not updated.
        if (s.available) {
          const on = !!s.available(view);
          document.querySelector(`main [data-section="${s.id}"]`)?.toggleAttribute('hidden', !on);
          document.querySelector(`#secnav a[data-jump="${s.id}"]`)?.toggleAttribute('hidden', !on);
          if (!on) { dirty.delete(s.id); continue; }
        }
        dirty.add(s.id);
      }
      syncPending();
      // Visible sections first (in page order), yielding between each; the
      // rest catch up in idle time or as they scroll into view.
      await flushVisible(view, seq);
      queueIdleCatchUp();
    } catch (err) {
      console.warn('[main] render failed:', err);
      toast(`Could not load ${state.reg} data: ${err.message}`, { type: 'error' });
    } finally {
      rendering = false;
      if (store.get() !== state) scheduleRender();
    }
  }

  store.subscribe(scheduleRender);

  let lastSkin = store.get().skin, lastTheme = store.get().theme;
  store.subscribe((s) => {
    if (s.skin !== lastSkin || s.theme !== lastTheme) {
      lastSkin = s.skin; lastTheme = s.theme;
      notifyThemeSubs();
    }
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (store.get().theme === 'auto') notifyThemeSubs();
  });

  render();
}

function mountShellOnly(manifest, dex) {
  // js/lib missing: still wire the header/filter chrome so the shell is testable.
  const ctx = {
    store, dex, echarts: window.echarts,
    sprite: (key, opts) => sprite(key, dex, opts),
    spriteUrl: (key, opts) => spriteUrl(key, dex, opts),
    openDrawer: () => {},
    chip: () => {},
    hover: () => {},
    meta: (el, opts) => renderMetaLine(el, opts),
    cssVar, fmt, chartTheme, onTheme,
  };
  mountDrawer(document.getElementById('deepdive'));
  mountChips(document.getElementById('chips'), ctx);
  mountFilterbar(document.getElementById('filterbar'), ctx, manifest);
  filterbarReady();
}

boot().catch((err) => { filterbarReady({ now: true }); throw err; });
