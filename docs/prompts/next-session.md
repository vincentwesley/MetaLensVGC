## Status
- Status: Shipped
- Updated: 2026-12-30
- This session: v1.23.20 (builder account, 30 Dec): bug hunt with odd team pastes, damaged saves and cut links. Fixed: double-spaced, bulleted and hard-space pastes lost lines or whole Pokémon; cosmetic and battle-only formes (Florges-Blue, Palafin-Hero) were left out (new `lib/formes.js#baseOfForme`); the Scanner refused lower-case names; boxes and bo3 teams in a Showdown backup lost their format; one unreadable filter in a link reset the rest; a damaged undo step could replace a draft board. Also checked, nothing to fix: 633 damaged saves opened in a browser, 6,000 random teams through 12 paste styles, 20,000 random links.
- Before that: v1.23.19 (builder account, 29 Dec): the skip link (first Tab stop) was invisible while focused, and following it put #main in the hash, which reset every filter and the regulation and left the focus at the top. It now shows while focused and moves the focus to <main> without touching the hash (installSkipLink in ui/keys.js). e2e/skip-link.spec.js fails on the old code. Also checked: 320 px with reading-help text spacing, and Tab / Shift+Tab round the page at 640x400: nothing else.
- Before that: v1.23.18 (builder account, 28 Dec): when the browser was full a failed save was dropped, so closing the page after room came back saved nothing, and another tab's save could replace those unsaved changes. `makeSaver` (lib/persist.js) now keeps a failed write pending; unit test and e2e/draft-saving.spec.js (fails on the old code).
- Before that: v1.23.17 (builder account, 27 Dec): with a Windows contrast theme on, chosen filters, bars and switches could not be told apart; at about 1200 px the BST number covered the Teambuilder's + button; both fixed with tests. Also checked: all 76 browser tests pass with the clock at 1 Jan 2027, and ECharts' CVE-2026-45249 doesn't touch the site (no 'lines' chart).
- Before that: v1.23.15 (builder account, 24 Dec): bug hunt on Teambuilder import / export and Players & replays, and a 375 px check: pasted teams without blank lines lost Pokémon, Showdown being down read as "no replays", Illusion miscounted; all fixed with tests. Before that, v1.23.14 (24 Dec): a tab that missed another tab's save (a page brought back by Back, a paused phone tab) wrote its old team list over teams made elsewhere. `writeLib` in `tools/teambuilder.js` now merges first (`mergeDocs` in `lib/persist.js`), and teams and draft board re-read the save on `pageshow` when the page was kept. New e2e/two-tabs.spec.js (both fail on the old code). Before that, v1.23.13 (manager account, 23 Dec): finecomb bug hunt (Manager Queue 41). A toast's Undo now takes back only its own change (with two pick toasts up, the older one's Undo removed the newer pick); import keeps a repeated move once and names a fifth move; a share link's pick with a non-number player index is dropped. New e2e/draft-undo.spec.js. Before that, v1.23.12 (manager account, 23 Dec): tests that every saved-data shape the site has written still opens (test/saved-history.test.js); fixed two load crashes on damaged saves (null player/plan in a draft save; a team whose sets isn't a list). Earlier: v1.23.10 (main account): with the Retro look the page no longer jumps while its pixel fonts load (size-matched fallback fonts in css/fonts.css; the filter bar and the page below it wait up to 1.5 s for the fonts). Retro CLS with fonts 400 ms late: up to 0.79 -> under 0.08; tests in e2e/cls.spec.js. Earlier, v1.23.8 (main account): the page no longer jumps while it loads. The filter bar is built before anything below it shows on wide screens (`html[data-fb-pending]`), the sample line keeps its filled width from the start, and the phone header keeps room for the mode switch, clock and settings. CLS on a slow load: desktop 0.16-0.7 -> under 0.03 at most widths (0.085 at 900px), phone 0.09 -> 0.03. New e2e/cls.spec.js. Weekly data refresh of 21 Dec green.
- Next step: none. Only fix real bugs. Draft v1.23.11 (ask the browser to keep saved data, Manager Queue row 11; was v1.23.9 before v1.23.10 shipped) waits for Vin's yes.
- Waiting on Vin: #38 (league codes checked on the server) needs a new league code saved as the Pages secret `LEAGUE_CODES` first; steps are in #38. The old code is still in the public git history until then.

## Handover: v1.20.0 (2026-12-12, in review)
Branch `claude/draft-code-gate` from the merged v1.19.0, PR into `claude/pokemon-vgc-metagame-dashboard-9whe1a` (production). Preview: https://claude-draft-code-gate.metalensvgc.pages.dev. Merge only on Vin's yes. What changed: see CLAUDE.md "v1.20.0" bullet and the changelog.

## Handover: v1.19.0 Teambuilder + Draft merge (2026-12-12, in review)
Branch `claude/project-thread-cg3wfg`, draft PR into `claude/pokemon-vgc-metagame-dashboard-9whe1a` (the production branch; no `main`). Preview: https://claude-project-thread-cg3wfg.metalensvgc.pages.dev (Cloudflare builds each push to the branch). Do NOT merge: Vin reviews first. The draft league is Sun 13 Dec.

### Done (committed, unit tests pass: `node --test test/draft.test.js test/pokelist.test.js test/persist.test.js test/filter-suggest.test.js test/changelog.test.js test/teambuilder.test.js`)
- One tool: the Draft header button is gone (`ui/modeswitch.js`), `tools/draft.js` deleted, draft mode is a layer in `tools/teambuilder.js` built by `tools/tb-draft.js` (`createDraft(ctx, host)`). `#tool=draft` links land in the Teambuilder with draft mode on (`main.js` `ctx.consumeDraftLink`). Saved `metalens.draft.v1` boards migrate via `lib/draft.js#migrateDraft` (tested).
- Showdown-style list `lib/pokelist.js` (rows, filters, sort, usage / point sections, suggestion groups) + `ui/chipsearch.js` (search bar, suggestions become filter tags, Backspace removes the last). Sortable headers: name, types, abilities, each stat, BST, use, pts. Hidden ability column. Draft sorts: Points / Usage / A–Z; Show: All / Not taken / Open to me.
- League code (case-insensitive; the files hold only its hash, Vin has the code): `public/data/league-templates.json`, `findTemplate`, `boardFromTemplate` (14 players in roster order), unknown-code error, confirm before replacing a board with picks, then "Who are you?".
- Pick ▾ per row (`ui/menu.js`): players with you first, blocked / can't afford disabled with the reason; picked rows show "Name ▾" (change picker / unpick with confirm). Undo covers take / release / move / board changes.
- Confirms (`ui/confirm.js`, Cancel focused): remove player (names pick count), clear board, league code / backup / shared board replace, unpick, delete plan, delete team (undo toast).
- Persistence: `lib/persist.js` (safe read/write, versioned defaults, debounced saver) + `ui/page-leave.js` flush on pagehide / hidden. UI state saved too (tab, filters, sort, selected slot, focus field).
- Set editor: Enter moves species → item → ability → moves → nature.
- Stuck Players card fixed: all dialogs and menus are appended once to `document.body`.
- CSS: new `css/tb-list.css` (phone first, nothing sticky; container query `pl` switches rows to aligned columns at 720px). Dead rules removed from `teambuilder.css` / `draft.css`.
- Pokédex: Backspace in the empty search removes the last tag (`sections/pokedex.js`).
- v1.19.0 in package.json + changelog.js.

### Left to do
1. Done 2026-12-12: preview check, cleanliness pass, after screenshots in `docs/ux/2026-12-12/`, docs (CLAUDE.md, SCHEMA.md, TESTING.md), PR marked ready. Friction list status is below.
2. Vin merges PR #26 (no merge without his yes).
3. Decided 2026-12-12: Vin keeps the 14 first names in league-templates.json (public) as they are.
4. Not checked in a browser yet: Tauros limit, remove-player confirm, keyboard editor flow, backup round trip, a real phone.

### Vin's asks today (all in this one PR)
- Progress must never be lost on close or refresh (save every change, survive storage errors, versioned, flush on hide, UI state too); report what survives.
- More intuitive, less awkward; phone first; friction list + before/after screenshots; no features removed, no data changes.
- Teambuilder at least as convenient as Pokémon Showdown's and easier to read: chip filters, sortable columns, one compact row per Pokémon (sprite, name, type badges, abilities, hidden ability column, labelled stats, BST greyed), section headers, search-as-you-type editor with Enter to the next field, legal-only lists with usage %.
- Search bar like Showdown's / our VGC Pokédex: suggestions for ability, move, type, Pokémon become tags.
- League templates: the league code loads the league with the 14 players from the Rosters tab: Karyl, Woody, Nanda, Jasper, Joshua, Chester, Xin Liang, Reuben, Jeron, Wai Chun, Darren, Russell, Vincent, Jordan.
- "Are you sure?" on Remove player (and other destructive actions), undo still works.
- Players card was stuck hovering: fixed. Merge Teambuilder and Draft: sort by draft points, usage or A–Z; the code unlocks draft mode in the Teambuilder.
- Pick button opens a dropdown of names (me first) to choose who is picking.
- Easy to use, intuitive and clean.

### Friction list (before; status after the 2026-12-12 pass)
Fixed: 1 (one-line tip with Got it), 2 (Undo + Board ⋯ only; Clear board inside Board ⋯ with a confirm), 3 (10 picks from the league code, no toggle), 4 (nothing sticky; strip ~160px), 5 (Pick ▾ + ⋯ per row), 6 (bar shows Teams ▾ + Draft board only in draft mode), 7 (aligned sortable columns from 720px, search tags), 8 (phone says "Tap a slot above"), 9 (Pick ▾ says what it does), 10, 11, 12, 13.
1. 10-item how-to wall. 2. Six equal toolbar buttons with Clear board beside them. 3. Prominent 10/9 picks toggle. 4. Sticky budget bar ~240px on phone. 5. Pool rows with 7 controls and cryptic ☆✎⇄ + "Other…" select. 6. Teambuilder bar with 6 buttons. 7. Unaligned stats, no sortable headers, big filter panel. 8. "Choose a Pokémon on the left" on phone. 9. Unclear + / tap meaning. 10. Stuck Players dialog. 11. Remove player no confirm, disabled with picks. 12. Teambuilder Delete no confirm. 13. Two tabs for one job.


Continue work on **MetaLens VGC** (repo `vincentwesley/MetaLensVGC`, live at https://metalensvgc.pages.dev).
Handover updated 2026-10-12 after v1.3.1 (smoke-test fixes). Everything is live and tests are green. Only do what the owner asks.

## Before anything
1. Local clone: this repo's folder under `C:\Coding Projects`. `git pull --rebase` first: the weekly bot (`metalensvgc-bot`, "chore: refresh data") pushes to the same branch.
2. Read `CLAUDE.md` in full (hard rules, data notes, "v1.1.0 / v1.2.0 / v1.3.0 additions") and `docs/TESTING.md` (coverage ledger). Don't re-verify what the ledger covers unless its code changed. Don't edit `.gitattributes` or the graphify / skill-trigger parts of `CLAUDE.md`.

## How to work here
- **One branch**: `claude/pokemon-vgc-metagame-dashboard-9whe1a` is the default branch and Cloudflare Pages' production branch (no `main`). Commit in logical steps and push to it (that deploys).
- **Ground rules**: real data only, never invented numbers; never blank a card (show real smaller samples flagged, or a worded empty state, never "Insufficient data"); all stat math through `js/lib/stats.js` (`RULES.sp` Champions, `RULES.ev` Showdown); in-game ranked data needs attribution, publishes ranks only. Every shipped batch bumps `package.json` version + `lib/changelog.js` (a test asserts they match) and is documented in CLAUDE.md + TESTING.md.
- **Owner preferences**: Claude orchestrates and reviews; coding goes to sonnet subagents with self-contained briefs; review every diff and re-run tests before committing; run `simplify` + `code-review` (low) before pushing non-trivial work. Defaults: Pro style, dark theme, green palette. Terse reports. Never kill all `node.exe` (kill the PID you started; `pkill` doesn't exist here, use `netstat -ano` + `taskkill //PID`).
- **Tests**: `npm test` (354 unit); browser suite `E2E_OFFLINE=1 npx playwright test e2e/app.spec.js --workers=2 --timeout=120000 --output "$TEMP/pw"` (64 checks, ~5 min). Data: `npm run data` (network; slow first run for sprite HEAD checks, cached after).

## Current state (v1.3.0, 2026-10-09)
- v1.1.0 settings gear / 7 palettes / clock / update log; v1.2.0 Showdown-teambuilder-style Pokédex + 6 styles; v1.3.0 **VGC | Showdown mode** (header switch; regs `ND` National Dex and `NDD` NatDex Doubles; Smogon ladder only, cutoff 1760, rolling 3 months; EV Lv100 rules; Tera card).
- Mode = family of `state.reg` (`SHOWDOWN_REGS` in `lib/state-core.js`; `ui/modeswitch.js`; `<html data-family>`). Team-sheet sections (quadrant, archetypes, countries, library, scanner) and tournament filters are hidden in Showdown mode (CSS + `TEAM_ONLY` in `main.js`). Showdown sections reorder in CSS so 6-wide cards pair with no gaps (teammate cards join the main grid >=1100px via `display: contents`).
- Showdown ladder branches: types, trends (monthly lines, risers/fallers), snapshot, speed, teammates heatmap + top pairs (derived from Smogon teammate data, labelled), deep dive (Tera card, no win-rate/sets). Leaderboard shows usage % only, sorted by usage (Smogon usage is rating-weighted, raw count is not comparable).
- Pokédex: A-Z by default in VGC, Tier by default in Showdown (ND official tiers; NDD uses Showdown's Doubles tiers DUber/DOU/DUU since NatDex Doubles has no list); follows dashboard chips (species/type/weak/core) but clicking it never adds a chip; list scrolls in a fixed-height box.
- Weekly refresh: `.github/workflows/refresh-data.yml`, Mondays 00:00 UTC; also refreshes ND/NDD (Smogon months appear once published; October 2026 not out yet at time of writing).

## Brand (2026-11-16)
- Vin's Atelier draggable logo + sign-off sit at the bottom of the Credits card (`css/logo.css`, `js/logo-resize.js`, `js/notch.js`; radios in settings.js; `data-logo` in prefs-init.js). Header untouched. Spec: e2e/logo.spec.js.

## Known gaps / ideas (none block "done")
1. Showdown has no usage x win-rate quadrant (Smogon publishes no win rates). Offered but not built: a quadrant of rating-weighted usage vs raw usage share ("favoured by top players"), clearly labelled as not win rate.
2. (done in 1.3.1) hint wording.
3. (done in 1.3.1) jump bar order.
4. Smogon raw counts in our `ladder-*.json` ("Raw count" field of the chaos JSON) run ~8% above the `.txt` stats page; usage % matches exactly. Not investigated.
5. Review leftovers not applied (minor): `view.rules || RULES.sp` fallbacks repeated in sections; `ladderWeaknesses` recomputes per species instead of per typing; in-place dex swap in `main.js#ensureDex`; family list duplicated in `state-core.js` and `scripts/lib/regs.js` (a parity test would pin it); `modeswitch.js` hand-builds a segmented control.
6. Next regulation (M-C ends 2026-12-02): add it to `scripts/lib/regs.js` (window + `format`), `current` in `scripts/build-data.js`, then run the workflow.
7. Not verified in real browsers/devices: glass style frame rate, header switch on a phone, offline font fallbacks.

When you finish a piece of work, update `CLAUDE.md` and `docs/TESTING.md`, then report tersely: found, built (commits), tested, left open.

## QA pass 2026-10-16 (v1.4.1-1.4.2): open findings
- Desktop CLS ~0.7 (Lighthouse): card heights change when the previous-period file loads / on regulation switch (snapshot, usage re-render). Reserve card heights.
- Mobile performance is low (Lighthouse mobile perf under 10 headless/throttled; main-thread work decoding ~9 MB data). Profile `data.js` decode.
- Owner: disable Cloudflare Pages Web Analytics (the injected beacon is blocked by the CSP and logs a console error).
- No section-by-section design review done (full-page screenshots in qa-output/ are too tall); slice with `scripts/slice-shots.mjs`.

## 2026-11-17
- Refresh data failure fixed: validate.js required every dex.json species in pokedex-vgc.json, but v1.5.5 narrowed the roster to current-reg species (43 past-reg names missing). Check removed; next scheduled run should pass.
- `empty-table-header` fixed (sr-only "Sprite" in compare, items, trends, usage tables).
- Full e2e (port 4212, 1 worker): 108/110. Open failures, not from these changes: `compare.spec.js:39` (expects "Only one Smogon month so far" for M-C; M-C now has more months, test stale) and `events.spec.js:9` (no `.ev-row` rendered; investigate events data/offline fixture).
- e2e: compare.spec.js:39 made data-independent (note only while M-C has one ladder month). events.spec.js:9 passes on a fresh server (4251, 1 worker); earlier fail was not reproducible, no code change.
- v1.5.6 (2026-11-18): UI fonts self-hosted (public/fonts + css/fonts.css, OFL, latin subset); Google Fonts removed from index.html and CSP. e2e a11y spec needs @axe-core/playwright installed (npm ci).
