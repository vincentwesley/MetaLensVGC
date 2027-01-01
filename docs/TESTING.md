# Testing MetaLens VGC

What exists, how to run it, what has already been verified, and what hasn't.
Keep the "Coverage ledger" up to date whenever you test something, so later
sessions don't re-test it.

## How to run

| Command | What it does | Where it works |
|---|---|---|
| `npm test` | node:test unit tests (`test/*.test.js`), pure libs only | anywhere |
| `npm run serve` | static server for `public/` on :8080 | anywhere |
| `npm run e2e` | Playwright checks + screenshots (`e2e/`) with Playwright's own browser | machines with internet (`npx playwright install chromium` first) |
| `npm run e2e:cloud` | the functional checks (`e2e/app.spec.js`) with the preinstalled Chromium (`/opt/pw-browsers/chromium`, override with `PW_CHROMIUM`) and third-party hosts stubbed (`E2E_OFFLINE=1`) | Claude Code cloud sessions / offline sandboxes |
| `npm run shot` | regenerates the committed `screenshots/*.png` | only with internet (sprites must load, or the shots are wrong; never commit shots taken offline) |
| `node scripts/slice-shots.mjs "<hash>" <prefix> [width]` | viewport-sized slices of a long page into `screenshots/tmp/` (gitignored) for visual review; waits for rendering to settle | with `npm run serve` running; cloud: prefix `PW_CHROMIUM=/opt/pw-browsers/chromium E2E_OFFLINE=1` |

Cloud-session notes:
- `npm audit` lists GHSA-fgmj-fm8m-jvvx (ECharts before 6.1.0, unescaped names in the default tooltip of `lines` series). Checked
  2026-12-24: the site draws no `lines` series (`line` is another one) and its tooltips have their own formatters, so it isn't reachable.
- The container can't reach play.pokemonshowdown.com. Sprites show their
  type-coloured placeholder. That is expected, not a bug (fonts are self-hosted).
- Kill the server with `pkill -f "node scripts/serve.js"` **in its own command**. Putting
  `pkill -f` in a compound command can match and kill that shell itself.
- Ad-hoc probes: write throwaway Playwright scripts at the repo root (so `@playwright/test`
  resolves), launch with `executablePath: '/opt/pw-browsers/chromium'`, and delete them after.
  `page.route(/pokemonshowdown/, r => r.abort())` keeps them fast.
- Wait for rendering with `html:not([data-rendering])`. `<html data-rendering>` is present
  while any section (including off-screen ones catching up in idle time) is out of date.
- Chart instances: `echarts.getInstanceByDom(el)` on any `[_echarts_instance_]` element.
  To click a bar, use `inst.convertToPixel({seriesIndex}, [value, categoryIndex])`, and
  `scrollIntoView({block:'center'})` first, or the sticky header covers it.

## Coverage ledger (already verified; don't repeat unless the code changed)

### Automated: unit (`npm test`, 155 tests)
- stats (SP formula incl. Jolly Garchomp 169, natures, Wilson, diversity), type chart, name
  normalization, archetype classification, paste export/parse, state hash codec, ranked helpers and out-of-window season handling.
- aggregate: decode, usage/kpis/typeUsage/attackingTypes/weaknesses/archetypeSplit/matrix/
  coUsage/cores/speciesDetail/weekly/movers/speedTiers/closestTeams/CSV/JSON, ladderMerge
  (+ display names with dex), items (itemsBySpecies, itemUsage, ladderItemUsage, mega-stone toggle).
- Cross-filter semantics: archetype chip = primary archetype; type/weak/movetype/item/move
  chips test one Pokémon; species + item = that Pokémon holding it; core; negatives;
  projectTeams (incl. `{keys:false}`); speciesChipFilter; archetypeMatrix vs opponents.
- `sanitizeState` (garbage hashes: unknown reg/source/place/skin/theme, bad/reversed dates,
  min-n out of range, unknown/duplicate/empty chips, one-key cores).
- `metaSpeed` source chain (sheets -> in-game ranked -> Smogon -> bounds).
- `lib/scan.js` (scanner evidence: similar teams, matchups, archetype fallback, items +
  item clause, teammate picks, weakest link) on synthetic fixtures; never-blank rule: small samples come back
  flagged `low`/`relaxed` (weakest link ordering, `clear` false on low rows, sharing-2 fallback, truly empty).
- Chart defaults (`withChartDefaults`: confine, wrapping, aria) and `clampTip` positioning.
- WCAG contrast of `--ink`/`--ink-2`/`--muted` on every surface, text on `--accent`, and `--accent-2`
  links, in all four skin/theme combos (reads app.css).
- Cross-filter invariants on the real M-C file (`test/crossfilter.test.js`): after a type / weak /
  item / species / archetype / core chip, the chart it came from shows that selection at 100%;
  the weakness chart's buckets are real multipliers only (4, 2, 1, 1/2, 1/4, 0) and sum to 1.
- Background pixel field logic (`lib/pixelfield-core.js`): sprites, deterministic on-canvas placement.
- `atMinN` (min n with the cross-filter fallback) and `weekly` keeping weeks of a narrowly filtered view.

### Automated: browser (`npm run e2e:cloud`, 52 checks in `e2e/app.spec.js`)
- Third batch (2026-09-30): Library Filter loads + scans the team against the whole field (team chip named "Player · Event",
  "View scan" toast action); leaderboard search ("/" focuses, real usage rank kept, Escape clears, no-match state), Change
  column present with a previous period and never "-0.0"; Change column absent for M-A, ladder and ranked with no NaN;
  Copy link with the Clipboard API removed raises no uncaught error. Unit: `changeDir`, `nameMatcher` (punctuation-only query matches nothing), `fieldChips` (a negated team chip stays out of the Scanner field). e2e: "-" in the leaderboard and Items searches shows the no-match state.
- No console errors loading each regulation × Tournaments/Ladder/Ranked.
- Leaderboard click adds a species chip and changes other sections; shift-click makes a NOT chip.
- Regulation switch changes the data; URL hash round-trips filters and chips on reload.
- Library copy produces a valid Showdown paste; drawer opens from a sprite and closes with Escape.
- Scanner accepts a pasted team; no horizontal scroll at 390px in both skins.
- Leaderboard sprite opens the drawer without adding a chip.
- Filter bar collapse: summary line, persists across reload, `F` toggles; defaults Pro + dark.
- Items section: per-Pokémon items render, item click adds a chip, search narrows the table.
- Both type charts add a plain `Type:` chip and the leaderboard then lists only that type.
- Hover sweep over the type charts: no NaN / undefined in any tooltip.
- Teammate rate uses tournament sheets when there is no ladder data (M-C) and a row adds a core chip.
- Species chip leaves one leaderboard row; archetype chip leaves one donut/table row.
- Active-filter bar stays pinned while scrolling; Clear all empties it and the hash.
- Every chart's tooltip (grid of hover points, 390px) and a long `[data-tip]` tip stay inside
  the viewport and inside their chart.
- Hand-edited hash is sanitized and rewritten canonically; no errors or NaN.
- Enter on an archetype row adds a chip; Shift+Enter on a leaderboard row adds a NOT chip.
- Regulation-shift table has no NaN at min-n 0.
- Back closes the deep-dive drawer (stays on the page); closing with X leaves history as it was.
- Scanner on M-C: speed position has data, all evidence cards render, item clause flagged.
- A hovered `[data-tip]` tip survives unrelated scrollers (the section nav re-centring) and hides when its anchor scrolls away.
- Smogon M-C month arriving (simulated by serving the M-B file as M-C): Ladder mode, Teammate rate ("Ladder (Smogon)")
  and the Spread explorer's Smogon toggle light up; the M-C explorer check expects the toggle only when M-C has months.
- Data staleness notice: when manifest is >10 days old, notice appears under header (routed to test a stale manifest).
- Cross-filters never blank a chart: a species chip leaves exactly that Pokémon on the quadrant; a rare species (Pikachu,
  9 teams) fills snapshot / usage / quadrant / items with the "includes n < 20" flag.
- Meta by country: rows per country (United States first on M-C); a row click adds "Country: Brazil", changes the
  snapshot, lands in the hash as `country:BR` and survives a reload (one row left). Unit: countrySplit, country chip in
  filterTeams (and NOT), sanitizeState keeps ISO-2 only.
- Archetype trend (M-B): 6 weekly lines covering every week; Tailwind has the same colour in donut and trend, and keeps it
  under a type chip that reorders the split; clicking a line adds an Archetype chip.
- Sprite scale: every rendered sprite is 24/32/48/96 px; item shares in the items table have one decimal and none reads 0.
  (2026-12-19: this check failed offline because a failed sprite showed as alt text during its 3 s retry; fixed in v1.23.6.)
- Teambuilder Pokémon list at 1280 px, sorted by Atk and expanded with Show all: axe (wcag2a/aa) clean inside `.pl` (e2e/a11y.spec.js, v1.23.7).
- Sprite host drops each sprite once (503, then 200): leaderboard sprites stay 32 px through the retry window (sampled
  every 200 ms for 4 s) and the real sprites swap in after the quiet retry (v1.23.6).
- Fireflies: the snapshot's leader card carries 4 fireflies and the card is `is-live` only while on screen; only a newly
  added chip gets `chip--new` (earlier chips and non-chip changes animate nothing).
- Motion budget: after a filter click only allowlisted animations run on screen (new chip, bar-grow, ambient fireflies,
  scroll progress, busy bar); leaderboard bars run `bar-grow`; the drawer hides only after its slide-out.

### Verified once, by hand or ad-hoc script (not in the suite)
- The weekly refresh Action end to end (run 36573240204: failure alert opened with correct step and log;
  run 36573679607: real refresh succeeded in 45.5 min, data commit rebased cleanly over concurrent code pushes,
  issue commented and closed; run 36710957061 on 2026-09-30: success in 17.5 min with the restored HTTP cache,
  data commit only in public/data). The cron trigger itself has not fired yet (first: 2026-10-05).
- Performance profile (CPU profiler, 1440×900): longest main-thread block on first load
  1.2 s → 0.10 s, M-B switch 2.2 s → 0.22 s, filter change 0.6 s → 0.08 s. The previous
  regulation's file loads after first paint.
- Hover sweep over every chart (grid of points) in default / M-B Ladder / Ranked / Retro M-A:
  0 page errors.
- Click sweep: 308 clicks over every chart in 3 modes, including fast clicks mid-render:
  0 page errors; each chart adds the chip kind that matches what it plots.
- Workflow push race: simulated with a bare repo (the bot's data commit rebases onto a
  newer tip, including a conflicting data file; fresh data wins, other code is kept).
- Visual checks (screenshots reviewed) of: collapsed/expanded filter bar (desktop, 390px,
  both skins), Items section (desktop, 390px card layout, Ladder, Ranked), leaderboard
  top-item line, Retro dark/light palettes, Electric/Tailwind/weak-to/move-type filtered
  views, active-filter bar (desktop, collapsed, Retro, 390px).
- Data normalization: unknown item strings −80%, ~200 lowercase Mega Stones now recognized.

UX round (2026-09-29, after the smoke pass; screenshots reviewed):
- Type section: 'usage: NaN%' tooltip fixed; the averaged-multiplier chart ("1.69×") removed; the
  weakness chart shows real multipliers (Ground filter: Water 2× 38%, 4× 10%, 1× 52%; Electric 100% immune).
- Click hints (`clickHint`) on every clickable chart/table: present once, survive filter changes,
  no horizontal scroll at 390px.
- Scanner evidence cards (archetype, Pokémon/archetype matchups, item check, teammate picks,
  weakest link) in M-A/M-B/M-C: no errors/NaN; 20-115 ms per scan; two-column layout from 1200px
  reviewed at 1440 and 1280, one column below.
- Green palettes (Pro = vwesley.dev tokens, Retro = Game Boy greens) screenshotted in all four
  combos; background pixel field visible behind 88%-opaque cards, pauses while rendering.
- Credits card (character art, fireflies, sparkles, name glow) in Pro dark/light, Retro, 390px.

Smoke/edge-case pass (2026-09-29; haiku sweeps + own probes; bugs found are fixed and in the suites above):
- Hash/filter edge cases: from > to, dates outside the reg, one side only, malformed dates;
  min-n 0/1/200/9999/-5/abc; all tiers off; unknown tiers; Winner + one small tier; chips
  matching 0 teams (every section shows its empty state); unknown reg/source/kind, bad
  percent-encoding, very long hash, 30 chips, duplicates; switching reg with chips that only
  exist in M-C; Ladder M-C and Ranked for every reg; rapid hash changes (last one wins);
  back/forward through chip changes. Found: NaN in the regulation-shift table (fixed).
- Tooltips: every chart at 390/768/1024/1440/2560 (now confined; `[data-tip]` tips were
  CSS-only and ran off-screen: replaced by `ui/tip.js`).
- Layout: no horizontal scroll at 390/768/1024/1440/2560 in both skins; 12+ long chips wrap
  (sticky bar ~4% of a phone screen); charts follow window resizes and filter-bar collapse;
  720px CSS width at 2x DPR.
- Keyboard: every focusable element shows a focus ring; drawer has role=dialog, aria-modal,
  focus trap, Escape, focus return. Found: archetype rows and deep-dive type pills not
  focusable, shift-table rows without Enter, focus hidden under the sticky bars (all fixed).
- Screen readers: landmarks, labelled regions (chips bar is a polite live region), labelled
  inputs (min-n slider was missing one, fixed); charts now carry ECharts' aria description.
- Contrast: `--muted` was 3.6–4.0:1 in the light themes (fixed, see unit test).
  `theme=auto` follows the OS; `prefers-reduced-motion` stops CSS animation.
- Scanner: empty/whitespace/prose pastes, 1/3/6/8 mons, duplicates, unknown species,
  nicknames, gender, EV spreads (dropped), SPs lines, Tera lines ignored, CRLF, 50 KB paste.
  Found: speed position empty on M-C (no sheet SP, no Smogon month; now uses in-game ranked
  spreads) and pasted mons without SP assumed 0 SP (now their species' most common spread).
- Library: empty / no-match / regex-character / accented / 1000-char searches, every sort,
  copy one / copy all (0 and many visible), long names at 390px.
- Downloads: JSON/CSV with default filters, many chips and 0 teams (`[]` / header only);
  CSV quoting of commas/quotes verified on real player names; counts match the view.
- Memory: 4 rounds through M-A/M-B/M-C: heap flat at ~155 MB after the first round.
- 4x CPU throttle: chip in the DOM <10 ms after a click and painted before the recompute.

Second smoke + UX round (2026-09-29, evening; sonnet sweep with measurements, fixes in the suites):
- NEW vs +pt: a Pokémon absent / under min-n in the previous period read "+54.7pt vs M-B" (Rillaboom,
  n=1 in M-B). One rule now (`changeVsPrev`) for snapshot, shift table and risers/fallers (unit + e2e).
- Idle CPU at 4x throttle: ~100% main thread -> 7-9% (desktop and 390px mobile). Causes: the credits
  name glow animated text-shadow nonstop, and the pixel field ran an always-on rAF loop. Credits
  animations now pause off-screen; the field runs a 10 fps timer (6 on weak devices), caches its blob
  layer, skips frames while scrolling. Pauses while rendering / reduced motion / hidden tab re-verified.
- Contrast in all four combos (library badges/tiers 1.4:1, speed pills 1.9:1, scanner 1x cell 1.15:1 in
  light, red/green deltas ~3.3:1): new --up/--down/--warn/pill tokens, `inkOn()` for text on type and
  heatmap fills; all >= 4.5:1 (test/contrast.test.js).
- Click hints hide over empty states (one observer in clickHint); scanner has a hint; a paste with no
  known Pokémon is rejected; chart aria-labels no longer contain NaN; Items under Ladder M-C says
  "No ladder data for this regulation yet"; Teammate rate rows are role=button.
- Verified fine (measured): type-chart clicks (plain type chip, leaderboard only that type, 36 hover
  tooltips clean), every chart click matches what it plots, Teammate rate fallbacks (M-C sheets, M-B
  ladder, M-C ladder -> sheets), scanner two columns at >= 1200px, credits links/image, no
  old-name leftovers, no overflow at 390 in six modes.
- UX: section jump nav (sticky, aria-current follows scroll), first-visit tips strip, aria-busy cue on
  sections catching up, snapshot change line, hyphen-only Mega name breaks, quadrant corner labels
  (all in e2e). Screenshots reviewed with real network: 390 pro dark, 1440 retro light, quadrant.

Spread explorer (2026-09-30): `lib/spreads.js` + `spCheck` unit-tested on real Rillaboom data; e2e: Rillaboom M-C
(>= 3 rows, 6 numeric stats, strip, shift "NEW in M-C", no Smogon toggle), Incineroar M-B (Smogon toggle -> meta line
with n battles), scanner SP check on an EVs:-style paste, no overflow at 390. Real-network screenshots reviewed
(1440/390, pro-dark/retro-light). Rillaboom's top ranked spreads cover only 38% of its players (shown as such).

Flaky phone-tooltip e2e (2026-09-30, cloud): root cause was real, not timing. `ui/tip.js` hid the tip on any
scroll event in the page, including the section nav's own horizontal re-centring, which lands a moment after
Playwright's hover scroll. Reproduced 6/6 fails in the cloud sandbox; after the fix 6/6 + 6/6 passes (with the new check).

Spread explorer polish (2026-09-30, cloud): stacked spread-type bar + legend (tips per segment), ranked natures shown
once (top 3), SP column header, per-row share bar, `* Nature` assumption marker, "Change from M-B to M-C" / "NEW in M-C"
wording. e2e updated (bar segments, natures line, cover line); screenshots reviewed at 1440 (M-C Rillaboom) and 390
(M-B Incineroar, Smogon).

Motion layer (2026-09-30, cloud; reveal, KPI tick and section fade later removed, see "Motion audit"): section reveal, bar grow, KPI tick, drawer easing + slide-out, row accent edge,
title markers, skin/theme cross-fade (`ui/motion.js`, "motion" block in app.css). Filmstrips reviewed at 1440 in Pro dark
and Retro light (frames taken by pausing `document.getAnimations()` at fixed times, composited in a page and
screenshotted: no image tools needed). 4x CPU throttle, placement clicks: longest task 161-234 ms after vs 202-267 ms
before (noise); all 43 e2e green. Found while reviewing: the section-nav jump landed 14 px under the sticky bar while the
target was mid-reveal (fixed: only the section's children move); the drawer snapped shut instead of sliding (visibility
flipped instantly; fixed); the Retro archetype legend table pushed n/share/win % out of view (names now wrap).
Old slice-shots taken before rendering settled showed empty quadrant / clipped tables: the script now waits.
The quadrant's points are sprite images, so offline they are invisible (expected in the sandbox).

No blank charts under cross-filters (2026-09-30, owner's ask): probed species Rillaboom, rare species, type Electric, item Life
Orb, archetype Rain, core Rillaboom+Incineroar, Rillaboom + Winner (35 teams). Before: quadrant empty for any single
Pokémon (it needed 2 points), and snapshot/usage/quadrant/items/teammates/cores/trend line empty whenever min n (or the
100-team week floor) hid everything. After: every chart draws; the only empty states left are real absences (no
movers when one Pokémon holds 100% both weeks, no previous period, no match results), each with a specific title.
Screenshots reviewed (sprites stubbed): quadrant with Rillaboom, Electric, Pikachu.

Fireflies (2026-09-30, cloud): snapshot leader halo + 4 fireflies, new-chip glow with fireflies lifting off, sprite
hop on hover, scroll-progress hairline (CSS scroll timeline), a still firefly on empty states; colours are the
`--ff-core/--ff-glow` tokens shared with Credits (also fixes theme=auto on a light OS). Reviewed at 1440 in Pro dark,
Pro light, Retro light, Retro dark (chip frozen mid-glow). Idle main thread at 4x throttle, snapshot on screen:
6.2% before, 8.6-9.1% after (inside the 7-9% range accepted earlier; back to baseline once the snapshot scrolls away).
Found on the way: every chip re-popped on every state change (now only new ones animate).

Motion audit (2026-09-30, owner: "make sure it isn't overwhelming"): counted running on-screen animations. Before:
idle top = halo + 4 fireflies; mid-scroll = 5 sections revealing at once; one filter click = ~8 effects at once (chip
pop/glow/fireflies, 5 KPI ticks, bars, 3 section fades, halo). Removed the reveal, the section fade, KPI ticks, the
breathing halo, whole-card hover lift and row-wide sprite hops. After: idle top = 4 fireflies; mid-scroll = nothing;
a click = the new chip + the bars. Guarded by the allowlist in the e2e motion check.

Owner calls built (2026-09-30): item shares one decimal (fmt.pct shows "<0.1%" for a nonzero share); sprite scale
24/32/48/96 (hero 48 on phones); archetype share by week (M-C has only 2 full weeks; M-A/M-B show the regulation);
meta by country (screenshots 1440 pro-dark, retro-light M-B, 390 stacked cards; no overflow). Found: grid sections had
min-width:auto, so a wide table grew the page instead of scrolling (fixed for every section). countrySplit on M-B
(33k teams): 52 ms.

Third batch review (2026-09-30, local Windows run, E2E_OFFLINE=1, --workers=2): 151 unit, 51 e2e all green (the phone
tooltip check passed in the full run). Reviewed the cleanup edits (shared copyText, changeDir, usageRank Map,
labelFor(chip, ctx.teamLabel), view.field, ctx.scan) and found no bugs; added the absent-column / no-clipboard check.

Scanner never-blank fix (2026-09-30): Weakest link used to say "Insufficient data" when a side had < 100 games. Repro on M-C
real data: `#tiers=regional&place=topcut` (36 teams) with Rillaboom/Incineroar/Sneasler/Salamence/Kingambit/Basculegion gave 0
rows (also place=winner: 67 teams). Now every member with games on both sides shows, flagged "low sample", plus the
"includes n < 100" meta tag; same rule for matchups, item check and teammate picks. E2E: default + that narrow view, no
"Insufficient data" in any scanner card. Screenshots (1440/390, pro-dark) reviewed.

### v1.1.0 (2026-10-08): 216 unit, 58 e2e green
- Unit: prefs never in the hash + legacy `#skin=` still parsed + bad palette -> grass; contrast for all 28 skin x theme x palette combos;
  clock math (`nextRefresh`, `daysLeft`, `fmtDuration`); changelog/package.json version sync; `statRange`, `defensiveBuckets`, `allSpecies`; Pokédex sort/filter.
- e2e: settings panel changes mode/style/palette, persists on reload, never enters the hash, fits 390px; What's new lists 1.1.0 and clears the
  gear dot; clock popover shows the refresh line; Pokédex card opens details with 0 chips, search + type filter narrow it, `P` focuses search,
  empty state hides "Show all", no overflow at 390px; deep dive Filter-dashboard adds one chip, Copy set pastes the species.
  Data-dependent checks (ladder-less M-C, team counts, ranks) now read the manifest/data instead of literals.
- Visual sweep (1440/390, 7 palettes, drawer, popovers) done once; items fixed. Not re-reviewed by eye: pro-light fire/ghost pills, 390px What's new.

### v1.2.0 (2026-10-09)
- Unit: Pokédex logic (tier order, stat sort, AND filters, usage tiers incl. ranked, suggest grouping, forme split), generated roster/learnset
  files (`test/pokedex-data.test.js`), contrast for 6 styles x 2 themes x 7 palettes, style enum.
- e2e: Pokédex (tier bars, stat sort, search suggestions -> filter tags, row opens details with 0 chips, unused species opens cleanly, empty state,
  no overflow at 390, `P` focus); tips strip pinned on scroll + Pokédex after the quadrant; animated sprite keeps a 52x87 aspect (stubbed image);
  each new style persists and fits 390px. Phone sticky bar stays under 15% of the screen with the tips strip.
- Not verified: glass frame rate in a real browser, offline font fallbacks for Newsreader/Nunito.

### v1.3.0 (Showdown mode), 2026-10-09
- Unit: EV/SP stat rules, parsePoints, paste Tera, trimMon Tera, regs, ladder-field helpers, ladderMerge Tera (351 total).
- e2e (63): mode switch round-trip (ND -> reload -> NDD -> VGC), team-sheet sections/filters hidden, no NaN in the 8 visible sections, deep dive Lv100; Pokédex default A-Z. Manual sweep ND/NDD at 1440 and 390: no console errors, no overflow.
- Not verified: Showdown-mode hint wording ("teams"), real-device layout of the header switch.

### v1.3.1 (smoke-test fixes), 2026-10-12
- Full smoke (headless, live site): 22 reg x source x width combos + 16 interactions; found counters NaN (Smogon {n,p,d} format), 72 species missing from the Champions Pokedex roster, CSP beacon console error, "teams" wording in Showdown. Script lives outside the repo (scratchpad smoke.cjs); rerun it after deploy.
- Fixed with unit tests (trimMon shapes, aggregate no-NaN, build() with seen set, validate roster check) and an e2e check that ND text has no "team(s)". Cloudflare Web Analytics beacon: turn it off in the Pages dashboard (CSP unchanged on purpose).
- Not run: Lighthouse, real phone, offline fonts.

### v1.4.0 (five new sections + Showdown quadrant), 2026-10-12
- New: Threats, Moves & Tera, Compare Periods, Event Results (VGC only), Weekly Digest (all families), quadrant ladder variant in Showdown. Each has pure-lib unit tests and its own e2e/<name>.spec.js (run with the rest: `npx playwright test`).
- Headless screenshots at 1440/390 for M-C and ND: caught a 390px overflow (Showdown quadrant span-12 created implicit grid tracks; now only >=1101px) and an invisible Threats bar (fill was display:inline). Quadrant markers are sprites, so they only show with sprites online.
- Not run: Lighthouse (not installed), real phone, light theme / other styles for the new sections, Print output of the digest.

### v1.5.0 (UI/UX pass), 2026-10-20
- CLS probe (Playwright PerformanceObserver 'layout-shift', fresh load, stubbed third parties): 1440px 0.263 -> 0.022, 390px 0.381 -> 0.056.
  Section heights re-checked at 390/800/1000/1440 and in ND (no reserved gap larger than ~10%).
- e2e fixes: Scanner weakest-link check made data-independent (relaxed note iff every row flagged); phone tooltip sweep and extra-styles reload loop have their own
  90s timeout (~30s alone); the active-filters check passes again with Copy link/Hide on row 1 at 1280.
- By script: keyboard sort on the leaderboard keeps focus and sets aria-sort; trend hover dims other lines, tooltip value-sorted.
- Final run: `npm run e2e:cloud` 65/66 (extra styles timed out at 30s; passes with its 90s timeout, 27.7s), section specs 13/13, 378 unit.
- Not run: real Firefox/Safari for `linear()` (falls back to ease), Lighthouse.

### v1.5.1 (chunked decode), 2026-10-20
- CDP profile, 390px, 4x CPU throttle, stubbed third parties, 2 runs each: TBT 5.4-5.9 s -> 3.1-3.6 s; longest task 1.4-1.5 s
  -> 0.5-0.6 s; snapshot filled ~2.7-3.3 s either way (the decode work still has to finish). Remaining long tasks are single
  section renders (archetypes ~0.5-0.9 s, teammates / trends / quadrant ~0.5 s at 4x).
- Node: structured clone of decoded M-B = 454 ms serialize + 820 ms deserialize vs 135 ms parse + 293 ms decode, so no worker.
- `npm run e2e:cloud` 66/66, section specs 13/13, 379 unit.

### v1.5.2 (layout review), 2026-10-20
- Slice review (scripts/slice-shots.mjs) at 1440 and 390, plus region shots in light / Retro and card-position dumps for
  M-C, ND, NDD at 1440 and M-C at 1000. Fixed: Speed/Trends column gap (~1,150px), quadrant shorter than its row,
  Moves half-width in VGC / short Tera note in ND, Compare table spread, crowded item-axis ticks at 390, unstyled selects.
- Found while doing it: the section nav could not jump to a display: contents section (Showdown teammates since v1.3.0).
  New e2e "section nav: jumps to a section whose cards join the main grid" (fails on the old code, passes now).
- Not bugs (artifacts of full-page shots): empty Pokédex rows (`content-visibility: auto`) and blank lazy sprites below the fold.
- CLS after: 0.014-0.038 desktop, 0.064 phone. `npm run e2e:cloud` 66/67 then the shift check fixed (scroll to its card), 379 unit, 13 section specs.

### v1.5.3 (chart animation off), 2026-10-20
- 390px, 4x CPU throttle, a leaderboard row click (2 runs each): every section current after 8.0-8.3 s -> 4.6 s; TBT after
  the click ~2.2 s -> 1.8-2.2 s (unchanged within noise); load TBT unchanged (~3.2-3.6 s).
- Considered: memoizing archetypeMatrix / cores / weekly. Skipped, because each runs once per state change, so a memo would not help a click.
- `npm run e2e:cloud` 67/67, section specs 13/13, 380 unit.

### v1.5.4 (spread explorer natures), 2026-10-25
- Owner question: "why is every nature the same under the spreads?" Not a bug: ranked natures and spreads are separate
  distributions, so all ranked rows assumed the top nature. Now one picker of the real top 3 ranked natures (unit test for the
  override; e2e: picker present, first pressed, clicking the 2nd changes the first row's stats, no per-row tags, no
  "Insufficient data"). Screenshot at 390: fits.
- Not changed: other drawer cards still title empty states "Insufficient data" (win rate, teammates, ranked teammates, item
  bars) and so do items.js / archetypes.js defaults. Each needs its own "what is missing" title.

### v1.5.5 (legal Pokédex roster, chip-note crash, security pass), 2026-11-04
- Owner report: Calyrex-Shadow etc. in the VGC Pokédex. Roster now = mod-tiered + current-reg evidence (unit test `seenFrom`).
  M-C roster 421 -> 378; checked against upstream Showdown master `data/mods/champions/formats-data.ts` (M-C rules): no
  upstream-illegal species kept except base Floette (180 M-C sheets name it, holding Floettite); Persian, Farfetch'd and
  Squawkabilly-Yellow are legal upstream but missing (untiered in npm 0.11.11, unused in M-C).
- Bug found by a probe: `chips.js#scopeNote` passed `Array.map`'s index as `teamLabel` -> TypeError and no chip bar on Ladder/
  Ranked/Showdown with a team chip. Fixed; probe re-run clean.
- Security probe (ad-hoc Playwright, not in the suite): HTML/`onerror` payloads in every chip kind via the hash, in VGC and ND,
  plus a Scanner paste: 0 injected elements, 0 page errors. Live headers checked: CSP `script-src 'self'` (no inline scripts in
  index.html), frame-ancestors none, nosniff, X-Frame-Options DENY. External links carry `rel=noopener`.
- e2e fixture: the rare-species test used Pikachu (21 M-C teams after the 2026-11-02 refresh, over min n); now Thievul (5).
- 382 unit, 67 e2e green.
- Accepted risk (owner delegated the call): ECharts 5 has GHSA-fgmj-fm8m-jvvx (XSS, fixed only in breaking 6.1.0). Not
  upgraded: CSP `script-src 'self'` with no inline scripts blocks script execution, and the probe above found no injection
  path. Revisit if the CSP is ever loosened. Other `npm audit` hits are pokemon-showdown's server deps (build-time only).
- CI identity allowlist (ci.yml) now also accepts `Claude <noreply@anthropic.com>`: 11 Claude Code commits are on the default
  branch and history is never rewritten there. Owner approved ("just go ahead and push"), 2026-11-05.

### Pipeline validator guard, 2026-11-23
- The weekly refresh failed 2026-11-09 and 11-16 (issue #11): v1.5.5 shrank the VGC roster, but validate.js still required
  every dex.json species in pokedex-vgc.json (43 errors). The rule was removed 2026-11-17 (72c64fe). Missed in v1.5.5 because
  nothing ran the validator before shipping.
- Now: validate.js requires every species with current-regulation evidence (`seenInCurrentReg`, 304 on M-C) to be in the
  roster (checked: dropping Rillaboom from a copy of the data is reported), and `test/validate-data.test.js` runs
  `validateAll` on the committed data in `npm test`, so CI catches a data/validator mismatch before the Monday refresh.

### v1.6.0 (Regulation M-D preparation), 2026-11-24
- M-D added to `scripts/lib/regs.js` (start 2026-12-02, `end: null`, format `gen9championsvgc2026regmd` = the M-A..M-C pattern;
  Showdown had not published M-D on 2026-11-24). Unit: open-ended window, `listedRegs` by date, `pickCurrent` (no/49/50 M-D
  teams), ranked M7 -> M-D. Browser: a link without `reg=` opens `manifest.current` (state.js `setRegs(ids, current)`).
- Simulated 2026-12-05 on a sandbox copy (fake `Date` via `--import`): the real `fetchRanked('M-D')` / `fetchLadder('M-D')`
  (0 seasons, 0 months), `assembleTeamsFile('M-D', [])`, manifest via `pickCurrent` -> regs M-A..M-D + ND/NDD, current M-C,
  `validateAll` OK. Browser on that data: picker lists M-D, default stays M-C, clicking M-D renders with 0 page errors.
  (A full cold-cache `build-data` run was stopped: it refetches every official event, hours without `data-raw/`.)
- That M-D view still showed 9 "Insufficient data" titles (usage, snapshot, speed, trends, teammates, archetypes, items,
  types, deep dive). All retitled with what is missing; `test/empty-state-copy.test.js` keeps the string out of sections/.
- e2e: "default regulation follows manifest.current; an explicit #reg= still wins" (manifest stubbed to current M-B).
- 387 unit, 68 e2e green; validate.js OK.

### v1.7.0 (research-grade data), 2026-11-24
- Source shapes checked live: Limitless `/details` phases (type, rounds, mode BO1/BO3), pairings (round, phase, winner
  username / 0 / -1, games, match); standings.limitlessvgc.com players (`player_id` stable across events: 870 of 873
  repeat players over 10 M-C events; `team` species list for ~100% of players; topcut/day2/drop_round) and pairings
  (byes as player2 null). São Paulo (652 players): officialMatches gives 2,601 matches, rounds 13-16 = top cut.
- Unit (test/research-data.test.js, research-export.test.js, archetype-ruleset.test.js): pid determinism/namespaces/salt
  rules; limitlessMatches and officialMatches mapping (result 0/1/2/3, round, phase, bo, games, byes); coverage; dedupe by
  source key keeps two same-named players; decode -> assemble round trip keeps pids + match context; team ids `~2`;
  rosters link to full lists; normalization + quality totals; CSV headers = codebook; no names / no ranked in export;
  release args + default scope; committed release records; rule-set fingerprint + sources.
- Pipeline end to end on a sandbox copy (`--no-fetch-official --reg M-C --max-tournaments 3`, test salt): 3 new online
  events with coverage, phases, fetched, pids, 213 matches with context; quality caught unknown items "Frosslasite",
  "Staraptorite"; validate.js OK. A full official crawl is too slow without the HTTP cache (runs in the weekly Action).
- `node scripts/release.js build data-v0.0 --regs M-A,M-B,M-C --allow-no-pids` three times: identical bytes.
- Not yet: the real pid backfill (needs the METALENS_ID_SALT secret, then a `refetch_online` run), `release.js freeze` /
  `verify` on a real tag (data-v1.0 after M-C settles, ~2026-12-04).

### v1.8.0 (multi-mode teams), 2026-11-24
- Unit: archetype chip keeps teams whose secondary archetype matches (negation is the exact complement); split modes
  (primary sums to n; all = per-id team counts, sums past 100%); matrix mode all = sum of |archA| x |archB| over linked
  matches; Mega Stones filter 0/1/2+ partitions the teams; `stones` hash round trip + fallback; scanner stone count.
- e2e: split row click -> that archetype at 100% "Teams matching"; "All matches" = bar chart summing past 100%,
  "Primary only" = pie summing to 100%; Mega Stones 2+ in the hash, library badge, survives reload.
- Visual (1280px, pro dark): filter bar wraps Mega Stones after Placement; bars + table; library pills + badge.
- 407 unit, 69 e2e green.

### v1.8.1 (country policy for releases), 2026-11-24
- Unit: every CSV header = codebook for drop / region / raw; drop (default) has no country or region column anywhere;
  every country code in committed M-A..M-C data has a region (76 codes incl. the sheet spelling UK, IM); no published
  (event, region) group under 5; region export has no ISO code; deterministic; suppression by event, unmapped codes,
  raw refused for releases; parseArgs default `drop`; committed release records must carry a release policy.
- `release.js build` twice per policy (M-A..M-C, --allow-no-pids): byte-identical. Region: 79,128 rows = 18,542 Northern
  America, 24,693 Europe, 12,548 Latin America, 10,025 Asia, 334 Oceania, 26 Africa, 4,041 suppressed, 8,919 none.
- Throwaway clone: `freeze` + `verify` for `--country region` and the default: all 11 files reproduce byte for byte.

### v1.8.2 (research decisions: drop round, effective ability, split, aggregates), 2026-11-24
- Live check: Limitless standings `drop` = rounds played before dropping (dropped players: placing null, w+l = drop).
- Unit: drop round stored/reused/flagged (`dropReported`); effective_ability = Mega ability for every own-stone holder
  (Charizard-Mega-Y -> Drought); split 30% per regulation, every event once, deterministic per seed, another seed differs;
  aggregates: headers = codebook, no pids or team ids, primary counts = teams, week_teams sums to teams, Rillaboom
  usage = row-level count, matchups count every linked match twice with wins = losses; codebook carries paper, licence
  pending, limitations (computed online share: 98%), split section. 414 unit green.
- `release.js build` twice, rows and `--aggregates-only` (M-A..M-C): byte-identical. Split counts: M-A 230/98, M-B 325/139,
  M-C 286/123 (explore/confirm). Throwaway clone: freeze (random 128-bit seed) + verify for rows (12 files) and aggregates
  (9 files) reproduce byte for byte; the record's split sha256 equals the file checksum; a tampered tag fails verify.
- Backfill run 45338020325 (all online events) hit the 300-min build limit inside M-C (M-A 1 h 46 min, M-B 2 h 31 min):
  Limitless spacing 6.5 s x 3 requests per event. The salt was set (log: `METALENS_ID_SALT: ***`, no missing-salt warning).
  Fix: `--refetch-online=<regs>` + string workflow input (one regulation per run), cache restore/save split so a failed
  build still saves its downloads. A bad regulation fails before any request.
- Not yet: drop rounds and pids in the committed data (per-regulation refetch runs).

### v1.8.3 (split addendum), 2026-11-24
- Simulation (20,000 draws, size blocks of 10): with the Festivals in the draw, 0 pass 28-32% (M-A 19.9-51.9%); with them
  always explore, 18,362 pass. Unit: every event once, outsized -> explore, round(0.3 x block) confirm per size block,
  band holds per regulation + overall, deterministic, another seed differs, a synthetic set needs redraws and records them,
  an impossible set throws; outsized_event flags exactly the two Grand Champions Festival events. 417 unit green.
- Build twice: byte-identical (dry-run seed: 0 redraws; confirm = 29.4% / 31.0% / 29.8% of non-outsized decided matches
  in M-A / M-B / M-C, 30.2% overall; 25.4% of all decided matches). Throwaway clone freeze (random seed) + verify: 12 files reproduce.

### v1.8.4 (regulations.csv; schema locked), 2026-11-24
- Unit: dates from regs.js; M-A = whole championsregma roster (249 Pokémon + 60 Megas); M-B = exact dex diff (22 + 16, incl.
  Staraptor-Mega, Raichu-Mega-Y, Gholdengo, Grimmsnarl); every M-C form has 5+ M-C lists, < 5 in M-B and is not legal under
  M-B's mod (25 + 6, incl. Garchomp-Mega-Z, Salamence-Mega, Rillaboom; Floette excluded); Mega/non-Mega columns consistent.
  418 unit green.
- Build twice, rows and aggregates: byte-identical. Throwaway clone freeze + verify: 16 files (rows) / 13 (aggregates).

### v1.9.0 (Showdown pass), 2026-11-25
- Data: Smogon had published up to 2026-10; the old window kept only 2026-09/10. New window: 2026-08..10 for every cutoff.
  Trimmed sizes (3 months): ND 1760 1.6 MB, 1630 2.7, 1500 4.1, 0 5.6 (11 MB before capping counters at 40); NDD
  1.6 / 2.4 / 3.6 / 4.3 MB. Samples: ND 25 teams + sets for 100 Pokémon, NDD 19 teams + 37; every species/item is in
  dex-natdex. validate.js checks cutoff files (same months) and samples shape. pokestats.gg (owner's reference) blocks
  automated access (Cloudflare 403), so nothing was taken from it.
- Unit: published-month window + keepNewest; rating state (hash, VGC forced 1760, Showdown clears dates); samples
  normalizer, Mega keys, chip filter, Showdown paste with EVs / IVs / Tera, setsFor; spread type text in EVs;
  ladderMonthChange (change, NEW, series, table change). 425 unit green.
- e2e: Showdown ND + NDD guard (no Champions terms, no tournament "teams" outside Sample teams, footer included); v1.9.0
  test (rating in hash + sample line, sample-team paste, item chip narrows ND species 244 -> 140, NDD no "Untiered",
  Change column); nav now 19 links. 70 e2e green.
- Visual (1280px, pro dark): rating control, sample-team cards (6 then "Show all"), snapshot change arrows + shorter
  Months KPI, leaderboard Change column, deep dive Usage by month + Smogon sets.
- Not yet: the pipeline end to end in the weekly Action with the new ladder/samples steps (the data here was built with the
  same functions by a one-off script).

### v1.10.0 (Players & replays), 2026-11-25
- Live endpoints checked: pokemonshowdown.com ladder/<format>.json (top 500), users/<id>.json, replay search/logs; all CORS-open.
- First daily run on GitHub (run 45535785118, 13 min): ND 500 tracked / 411 replays, NDD 500 / 250; VinVGC's manual
  NDD peak (#7, 1724, 2026-11-13, owner's screenshot) applied with its source. validate.js OK.
- Unit: replay parsing (hidden forms, leads, Mega, Tera, winner), aggregates (Wilson range, used / led, lead pairs, side
  filter), ladder history (peaks, same-day replace, manual observations), window. 430 unit green.
- e2e: ladder table, stubbed live lookup (rating, record, manual peak `#7*` with source, Won), replay stats; hidden in VGC;
  Showdown guard still clean. 71 e2e green. Visual 1280px: lookup, top 100, stats (20 + Show all), leads.
- The weekly refresh run with the v1.9.0 steps (run 45533325101) succeeded: 3 months x 4 cutoffs, samples, manifest.

### v1.10.1 (all public replays), 2026-11-25
- Live: Showdown replay search pages 51 rows with `&before=<uploadtime>`; no `format` = every format. Real lookup
  (alamossauro, NDD #1): 9 NDD replays (all), all formats 50 -> Load all 303 (all of them), no errors.
- Unit: replayPage. e2e (stubbed): All formats column, 51 -> next page via before=, Load all -> 53 "(all of them)",
  sharing note, Showdown link. 431 unit green.

### v1.11.0 (best users), 2026-11-25
- Unit: topUsers / bestUsers (8/9 outranks 2/2, min 3 games, per-Pokémon best). 432 unit green.
- Real data (50-player sample): Cradily -> VinVGC 8-1 (88.9%), ladder #27; deep dive Top users lists him; a name click
  closes the drawer and opens the lookup; lookup "Best user of" shows winning records only.
- e2e: best-user table rows, deep dive Top users matches the table's best user; Showdown guard clean.

### v1.12.0 (Regulation M-D), 2026-12-08
- Live: Limitless `?format=M-D` returns nothing; M-D events (names say "Reg M-D", "MD", "M/D") are filed under `M-C`.
  Showdown `config/formats.ts` has "[Gen 9 Champions] VGC 2026 Reg M-D" (= `gen9championsvgc2026regmd`, no banlist) and
  M-C's banlist = the 24 Pokémon + 12 items M-D added. Real standings: Alpensee Tour #86 109/116 lists use an addition,
  VGC Trainer School 52/57, CARAMELO RARO 31/36; "Pre-Vegas Reg MC #2" (M-C rules) 3/25, so the 0.5 gate separates them.
  In committed M-C data only 2 of 24,632 lists use an addition (sanity check of the list).
- Unit: M-D window (2027-03-03 exclusive), `previousVgcReg`, additions counts, `rulesEvidence` (forme / item / Porygon2 is
  not Porygon-Z), newcomers matchers (name + "-" boundary), `newcomerRows` / `newItemRows` unused lists; validate.js
  checks manifest `additions` = regs.js. 438 unit green.
- e2e: "v1.12.0 New this regulation" (M-D ranked: visible, nav link, no % in the ranked card, row adds a species chip;
  M-C and ND: section + link hidden); nav count 21. Probe with a stubbed manifest (M-C given the additions): tournament
  branch (headline share, items with win % via fmt.winCI, unused lists), ladder branch, 0 console errors.
- Pipeline: refresh run 48122727376 (work branch, salt + warm cache) kept 9 M-D events filed under M-C (91-98% of lists use
  an addition; regEvidence in quality-M-D.json), skipped "Pre-Vegas Reg MC #2" (3/25), then failed validation on the Las
  Vegas Regional (official, 2026-12-03, Regulation Set M-C). validate.js now allows official events past the window; run
  48126163410 green: M-D 533 teams / 1,282 matches (current = M-D), M-C + Vegas (141 lists), failure issue auto-closed.
- Real M-D view (probe): headline 93.1% of teams use an addition; Heatran 34.0%, Regidrago 21.4%, Assault Vest 69.4%;
  1280 and 390 px (no page overflow); 0 console errors on all three sources.
- Found with M-D current: (1) `#reg=M-C` opened M-D (hash canonicalized against DEFAULT_STATE before the manifest) -> fixed
  + e2e "a first load of #reg=<the built-in default>"; (2) Ladder on a regulation with no Smogon month showed only empty
  cards -> falls back to Tournaments + e2e; (3) Pokédex roster read only the ranked top-30 (377 -> 407 species) and every
  kept species got the base-game move pool (`getMovePool` is a Set; 60 species fixed, Aerodactyl-Mega had 0 moves) -> unit
  tests fail on the old code; (4) e2e Showdown v1.10.0 flake = drawer history.back() racing the next goto (2/6 -> 8/8).
- e2e now pins `manifest.current` to M-C in a beforeEach (the checks were written for M-C data). 440 unit, 74 e2e green.
- Open: 8 Pokédex species have no move pool in pokemon-showdown 0.11.11 (Golisopod, Kecleon, Sirfetch'd, ...: "Past" in
  gen 9 with no Champions data); Smogon's first M-D month (early January) still to verify.

### v1.14.0 (Teambuilder), 2026-12-12
- Data: `teambuilder.json` from Showdown commit 24c80ee: 295 species / 520 moves / 178 items / 228 abilities, 0 problems.
  Checked against the 533 real M-D sheets: every species on 5+ M-D sheets is in the M-D pool except plain "Floette"
  (9 sheets, how some players write Floette-Eternal); every other mismatch was a sheet typo.
- Unit (`test/teambuilder.test.js`, 13): format rules (M-D no Mythical / Restricted; M-C bans incl. Choice Band), species-own
  moves / items / abilities (Champions Incineroar has no Knock Off; sheets agree), filters (type, learns AND, ability, staples,
  weak / resist, base stats), `checkSet` / `checkTeam` (Species Clause by dex number, Item Clause, Stat Point caps), Mega
  stats, export -> import round trip, import warnings (EV spreads > 32 dropped whole, Tera ignored, unknown names skipped,
  Mega names -> base + stone), `setUsage` / `popularSet` / `speciesUsage`, the TS-literal parser.
- Browser (Cloudflare preview, remote browser, 600 and 500 px): Teambuilder tab opens with M-D, 295 Pokémon sorted by usage
  (Rillaboom 64.4%), add a Pokémon, item list with per-species share, Fill popular set (Assault Vest / Grassy Surge / Grassy
  Glide, Fake Out, Wood Hammer, High Horsepower), Stat Point editor and Lv50 stats, chooser for slot 2. No console errors seen.
- Local: no Chromium in the cloud session, so no e2e spec yet for the Teambuilder.

### v1.15.0 (Draft tab), 2026-12-12
- League preset: all 365 entries of Vin's sheet resolve to Showdown names and all are legal in M-D (0 unmatched, 0 illegal).
  Noted mappings: Mega Tatsugiri / Mega Meowstic = any forme's Mega; Tauros-Aqua / -Blaze / -Paldea = Tauros-Paldea-Aqua /
  -Blaze / -Combat.
- Unit (`test/draft.test.js`, 9): preset loads, name rules, budget planner (max next pick = left - (slots left - 1)),
  one-variant rule + Mega / base blocking, paste matching (unknown names listed, never guessed), share link round trip and
  junk rejection, type chart / gaps / speed, usage and partners from sheets, synergy reasons (weather by ability only).
- Browser (Cloudflare preview, remote browser, 500 px): Draft tab loads with the preset (95 / 10 / 9.5 / 86); Take Mega
  Charizard Y -> budget 75 / 9 / 8.3 / 67, Undo enabled, Mega Charizard X and Charizard show "Blocked for you" with the
  reason and a disabled Take; My team partners (Whimsicott 71.6% together, 74 teams), synergy (Whimsicott: Chlorophyll +
  Tailwind with quoted text); Send to Teambuilder opens a "Draft: Me" box with Charizardite Y locked. Fixed after the look:
  sticky budget bar was see-through (now solid, shorter on phones); 0-usage rows said "0.0% of teams".

### v1.16.0 (Draft extras), 2026-12-12
- Vin confirmed the mappings: Mega Tatsugiri / Mega Meowstic apply to every forme; the Tauros breeds are separate entries
  but one Tauros per player (all share the group "Tauros"; unit-tested).
- Unit (`test/draft.test.js`, 11): `draftSet` (Mega stone locked, base entry never gets a banned stone, sheet sets by the
  entry's own display keys, no-sheet case), Showdown text, roster text, `bestAvailable` (skips taken and blocked).
- Browser (Cloudflare preview, 500 px): after Take Mega Charizard Y, My team shows Send to Teambuilder, Copy roster and Copy
  Showdown text (toast "Showdown text copied ...") and "Best available for you" (Rillaboom 64.4%, Heatran, Sneasler, ...;
  Charizard forms left out); Board card has Scout, whose dialog shows type chart, speed and roles. Fixed: "1 picks".

### v1.17.0 (Draft tools), 2026-12-12
- Unit (`test/draft.test.js`, 15): `wishNext` skips taken and blocked entries, `moveItem`, `parseTags` / `allTags` /
  `noteMatches`, `compareRows` (real stats, single best, usage only when loaded, Rock x4 on Mega Charizard Y), `draftOrder`
  (snake abccba, straight abcabc).

### v1.18.0 (Draft day), 2026-12-12
- Unit (`test/draft.test.js`, 24): full mock draft (8 players x 10 picks, snake, 95 points: everyone fills, nobody over
  budget, one variant per species), budget exactly 0 on the last pick, 10 to 9 picks mid-draft (`over`), share link
  round-trip (roster 9, custom budget), backup round-trip + dropped unknowns (`readBackup`), coverage (`superEffective` from
  the legal movepool, status / fixed-damage moves never count, `answers` reason, sheet moves named first), next-pick limit
  with every 1-pointer gone (`fillCost`), Floette + Floettite sheets counted as Mega Floette (`fixUsageKeys`), team card rows.
- QA found and fixed: the next-pick limit assumed 1 point a slot (an all-greedy 8-player draft ran out of 1-pointers and left a
  player unable to fill); 10 to 9 picks showed "0 slots left" with no warning; undo said "Undone" when nothing changed.
- Timing (Node, 70 picks on the board): `statusOf` over all 365 entries 1.2 ms; coverage filters over the pool 5 ms warm.

### v1.18.1 (Draft polish), 2026-12-12
- Live smoke test of v1.18.0 at 1280 and 500 px: Teambuilder (format picker, add, fill, import, export), Draft (preset 365,
  take / undo, budget bar, blocked variants, Mega stone lock, backup save / restore, coverage filters, team card, share link,
  Plans), VGC and Showdown tabs: all pass.
- Sprites: every one of the 365 league entries (371 keys, Mega formes included) resolves to a dex species with a gen5 sprite
  (resolveEntries + dex.json). Sneasler's placeholder came from play.pokemonshowdown.com dropping requests (it answered 521
  during the check), not from a mapping; `ui/sprites.js` now retries a failed remote sprite once after 3 s.
- Unit (`test/plural.test.js`): `plural` singular only at 1; `rosterText` says "1 pick".

## Not yet tested (candidates for the next pass)
- **M-D, after 2026-12-02** (partly done in v1.12.0: format ids verified, real `end` set, Limitless lag handled): `manifest.regs` lists M-D, `current` stays M-C until 50 M-D teams,
  ranked M7 stays in `ranked-M-C.json` (it started before 2 Dec; seasons file by start date), the next season lands in M-D; the refresh log has no "could not resolve" species. New M-D Pokémon/Megas resolve only
  once `pokemon-showdown` knows them (npm 0.11.11 predates M-C): update the package when Showdown ships the M-D mod. Verify
  the Smogon format id (`gen9championsvgc2026regmd`) once Showdown publishes it, and the Limitless format code (`M-D`). Smogon's
  first M-D month (2026-12) appears in early January. Set the real M-D `end` when announced.

- Real Cloudflare deploy: `_headers` (CSP allows fonts + sprites; JS/CSS `no-cache` revalidation),
  the sprite fallback chain with real network, the creator image and pixel field on a real device.
- Pixel field cost on low-end / mobile CPUs and battery (only desktop Chromium was profiled).
- Real screen readers (NVDA/VoiceOver) with the ECharts aria descriptions; real touch devices
  (tap tooltips, `[data-tip]`, Android back gesture on the drawer).
- Browser zoom via the real zoom control (only DPR emulation was used).
- Retro type sizes with the real VT323 font at 390 (the UX probe had fonts stubbed).
- Motion with real network (sprites loading mid-animation), View Transitions cross-fade in Firefox/Safari (no API: instant
  switch expected), and the reveal on a real phone scroll.

### QA pass 2026-10-16 (v1.4.1-1.4.2)
- axe (wcag2a/aa, 21aa, best-practice) at 375/1280, dark+light, VGC + Showdown: only minor `empty-table-header` left. 66 e2e + 378 unit green.
- Layout-shift fixes: `prefs-init.js` sets collapsed/howto state pre-paint; busy sections are `visibility:hidden`. Local CLS ~0.4 (was ~1.1 live); the remainder is the previous-period reload re-rendering snapshot/usage.
- Live Lighthouse before fixes (headless, throttled): mobile perf 9, desktop 32, a11y 81, BP 92, SEO 92.

### v1.13.0 (Dondozo + Tatsugiri, website only), 2026-12-08
- Unit `test/site-archetypes.test.js`: commander = Dondozo + any Tatsugiri forme (incl. Mega), M-D only, first and drops
  "other", keeps later matches (rain); `teamArchetype(..., 'M-D')`; no id clash with the research rule set; `decode()`,
  `buildExport` team_archetypes.csv and the codebook never contain it while the browser path does. Fingerprint test
  unchanged (rule set 1.0). 443 unit green.
- Real M-D: 34 of 533 teams (6.4%), win 51.2%; split, heatmap ("Dozo+Tatsu"), legend, disclosure checked in a screenshot.
- e2e "v1.13.0 Dondozo + Tatsugiri": M-D table row -> archetype chip, Library pill; absent on M-C.
- Probe (M-D tournaments / ranked / commander chip, M-C): 0 console errors; 375 and 768 px, no page overflow.

### v1.13.1 (Threats only where Smogon has counters), 2026-12-09
- Found by a console/empty-state probe over every regulation: Threats said "No Smogon ladder data for Reg M-A yet" and
  "... NatDex Doubles yet" although both have ladder months. Live Smogon chaos (checked 2026-12-09): M-C 2026-09 4 of 277, 2026-10 1, 2026-11 0 of 281;
  M-A 2026-06 0; M-B 2026-09 0; NDD 2026-11 0 of 393; ND 2026-11 78 of 321 Pokémon have
  counters; committed files: ND 56-62 per month (1760), NDD 0, M-A 0, M-B <= 1, M-C <= 4.
- e2e/threats.spec.js: ND renders rows + chip; M-C ladder and NDD hide the section and its nav link (3 green, offline).
- Ranked seasons: M-C has M6/M7 ranked, M8 (snapshot 2026-12-01) not; M-A/M-B seasons have no ranking. Unit:
  `rankedSeason` prefers the ranked season, respects from/to, falls back to the latest. Probe: M-C ranked shows M7's
  ranking (no "Ranking not published" state), 0 console errors. e2e 75 green, unit 443 green.
- Other specs, offline (`E2E_OFFLINE=1 npx playwright test -c playwright.cloud.config.js e2e/<spec>`): compare, digest,
  events, moves, quadrant-ladder, a11y, threats green. logo.spec 3/13 failed on v1.12.0 too (drags measured while
  sections above were still rendering, so the logo moved under the pointer; by hand the drag works): `open()` now waits
  for `data-rendering` to clear; 39/39 over 3 repeats.
- Fact check (2026-12-09): recomputed commander 34/533 = 6.4%, win 51.2% (archetypeSplit, all mode); dex Mega keys are
  Tatsugiri-Curly/Droopy/Stretchy-Mega (unit test now uses real keys); UI: Events lists the archetype, M-C ranked
  usage/snapshot/speed say "M7 · snapshot 2026-11-27", `from=2026-11-28` shows M8; M-B ladder hides Threats. Smogon
  doubles counters are "almost none" (0-4 a month), not "none": wording fixed in code comment, changelog, CLAUDE.md.

### v1.13.2 (per-forme Mega Stones), 2026-12-09
- Found by checking M-D additions in the Pokédex: 46 of 58 Tatsugiri hold Tatsugirinite, none keyed as a Mega. Cause:
  decode / paste.js / rankedMegaKey checked only `item.megaOf`; Tatsugirinite, Meowsticite and Magearnite use `megaMap`.
- Old vs new decode on committed data (every team): changed keys + Mega count M-A 38, M-B 25, M-C 158 (Meowstic-F-Mega
  141, -M-Mega 17), M-D 47 (Tatsugiri-Curly-Mega 35, -Droopy 7, -Stretchy 4, Meowstic-F-Mega 1); archetype labels 0 changed.
- Unit `test/mega-forms.test.js` (3; all fail on the old lib): real sheets, a pasted Tatsugiri-Droopy, ranked >= 50% stone.
  Pokédex rebuilt (407 -> 409: Tatsugiri-Curly-Mega, -Droopy-Mega; Stretchy-Mega has 4 sheets, under MIN_SHEETS 5).
  446 unit, e2e 75 green. Probe: M-D leaderboard row Tatsugiri-Curly-Mega 6.6%, 48.3% win, 35 teams; drawer opens, 0 errors.

### v1.13.3 (typo correction, megaBase, Meowstic-F), 2026-12-09
- Audit of every unknown sheet term (M-A..M-D): 641 item / 650 move / 355 ability entries the dex did not know. Source
  checked for "King": the Limitless API itself returns `"attacks":["King",...]` (player typed it), not a parser cut.
- Every correction the new rule makes on committed data was printed and read (item 492, move 463, ability 230 entries).
  Wrong ones found and blocked: "ragingbolt" -> Raging Bull (species ids excluded), "mega" -> Meganiumite and
  "As One" -> As One (Spectrier) (TYPO_STOP). Kept on purpose: item "Dragonite" -> Dragoninite (its only stone).
- Old vs new decode (per team): keys / Mega count changed M-A 47, M-B 96, M-C 119, M-D 5; archetype labels changed
  M-A 5, M-B 3, M-C 5, M-D 1, all from a now-recognised Mega (Froslass-Mega Snow Warning, Charizard-Mega-Y Drought).
  formeByAbility: M-C 7 Meowstic -> Meowstic-F (Competitive); nothing else in any regulation.
- megaBase: Meowstic-F-Mega -> Meowstic-F, Tatsugiri-Droopy-Mega -> Tatsugiri-Droopy; rankedMon, speciesDetail.megaPct,
  ranked chip forms (main.js), Smogon sets / top users fallbacks use it.
- Unit: test/typo-terms.test.js (3), test/mega-forms.test.js (+3; megaBase / rankedMon / megaPct fail on the old lib).
  452 unit; e2e 75 green when run alone (two overlapping runs share test-results/ and fail with ENOENT: never overlap).
- Verification pass (2026-12-09, after shipping 5c4e607): local, ccr and production branches all at 5c4e607, CI green,
  site serves 1.13.3. Recomputed against the pre-fix lib (e764b10): teams gaining a Mega M-A 85, M-B 121, M-C 276, M-D 52
  (534); archetype labels changed 14, none lost; corrections 1,180 entries (item 491, move 462, ability 227; 286 stone
  names). The full reviewed list is docs/typo-corrections-2026-12-09.md (445 distinct terms = the 448 read minus the 3
  blocked, checked with comm). Fixed a doc error: CLAUDE.md had said that list was in this file.

### v1.13.4 (ladder move / teammate shares, sheet moves), 2026-12-10
- Browser sweep of every reg x source (M-A..M-D x tournaments / ladder / ranked, ND, NDD; all sections scrolled into view):
  0 page errors, no NaN / undefined / Infinity / [object in any section; listed every empty state and read each.
- Found: Smogon chaos `Moves` sums to exactly 4x a Pokémon's weighted set count (all 281 Pokémon of M-C 2026-11) and
  `Teammates` to ~4.7x; v1 `trimMon` divided both by the table's own sum. Committed v1 M-C: Rillaboom Grassy Glide 24.7 /
  24.8 / 24.9% (Sep-Nov) vs Smogon's 98.7 / 99.3 / 99.5%; merged view 24.8% -> 99.0%, Incineroar teammate 10.3% -> 47.8%.
- Rebuilt every ladder file from Smogon for the SAME months (one-off script over `fetchLadder`): battles and Pokémon
  counts identical in every month; per-Pokémon diff = moves + teammates only (M-C 3 `counters` differ only in key order:
  the old file predates the p-4d sort). `""` (empty move slot; Ditto 3 a set) is dropped.
- validate.js: ladder `version` must be 2; moves / teammates values in 0-1; per-month median move-share sum >= 1.5
  (v1 data: 0.85-0.95, fails). `npm run data` refetches a file of another version whole.
- Unit: trimMon v2 shape (regs-ladder.test.js), sheetMoves (moves-field.test.js); 454 green.
- e2e: moves.spec +2 (M-D tournaments sheet moves + move chip; M-C ladder top move share > 40%). A Showdown wording check
  caught a new heatmap hint that said "team" (fixed). Full app.spec 75 green after the fix (one run, alone).

### v1.19.0 (Teambuilder + Draft in one tool), 2026-12-12
- Unit: draft, pokelist, persist, filter-suggest, changelog, teambuilder suites green (55 after the tidy pass). Full `node --test`
  in a cloud session without node_modules: 493 pass, 7 fail, all "Cannot find package 'pokemon-showdown'" (data-build tests).
- Preview (remote browser, 500px and 1280px, real reloads): the league code typed lower-case loads 14 players in order, Who are you,
  95 points / 0 of 10 / 86 max next; Pick ▾ lists you first with points and slots; Mega Charizard Y picked -> Mega Charizard X
  and Charizard show "Blocked: you have Mega Charizard Y"; unpick asks first and the undo toast sits bottom-left clear of Pick;
  full reload keeps the board, who you are, the tab and the search. Desktop: rows spilled under Pick at 1280px (fixed with
  tighter draft column minimums).
- Not checked in a browser: Tauros limit, remove-player confirm, keyboard editor flow, backup file round trip, real phones.


### v1.20.0 (draft board locked by code, new header, draft order, list left), 2026-12-12
Checked by hand on the branch preview (https://claude-draft-code-gate.metalensvgc.pages.dev) in a real browser:
- 500 px (phone): first load shows the "Join a draft league" card and no Draft board button; a wrong code shows "That code isn't
  right..."; the right code in lower case opens the board, loads 14 players and opens "Who are you?" with the names in league order.
- After choosing a name: header strip reads "You: <name> ▾", Undo, More ⋯; 95 points left, 0/10 picked, 86 max next pick,
  "On the clock: Karyl · pick 1". More ⋯ shows the grouped menu (Your league / Save and share / Other / Clear / Leave).
- Draft order dialog: drag handles and ↑ ↓ per player, ↑ disabled on the first row, Done button.
- League list: 365 entries, no usage % column, gold BST, points and Pick per row.
- 1280 px: league list on the left, Team and Set panels on the right.
- Joining from the Team tab (More ⋯ > Use a different league code) lands on the league list (`host.joined`, 8ebe46a).
- Set editor: abilities, items and moves show no usage %; still sorted most used first, header says "Most used first, from N Reg M-D tournament sheets".
- Not checked in a browser yet: dragging a row in the order dialog (the ↑ ↓ buttons and the order logic are what was checked).
- Unit: 493 pass locally; the 7 that import pokemon-showdown need node_modules (green in CI).

### v1.20.1 (league code kept off the page), 2026-12-12
- Live site after the v1.20.0 merge showed the code as the league name in the draft header, and the v1.19.0 What's new note named it.
  Template name is now "League draft"; the header reads the name from the current template by code, so boards saved earlier show it too.
- Unit: 493 pass locally; the 7 that import pokemon-showdown need node_modules (green in CI).

### v1.21.0 (pick sprites, names open details, full movepool), 2026-12-12
- Draft board "Picks by player": each pick row = sm sprite, name, type pills, points (checked at 500 px and 1280 px).
- Name buttons (`.dr-namelink`) in the draft list, player boxes, wishlist rows and Compare open the deep dive for the entry's
  form (Mega entries open the Mega). The Teambuilder's normal list rows still add the Pokémon on click (the "i" button opens details).
- Deep dive Moves card: "Full movepool (N)" `<details>` loads `learnsets-<family>.json` on first open; Mega keys fall back to the base form.
- `.dr-mybar` (your picks, sm sprites, n/roster) sits in the flow at the top of the All teams, Plans and Wishlist panels; tapping a sprite opens details.

## v1.22.0 (2026-12-12): league code hash, saved progress
- Unit: templates hold only a 64-hex hash, no `code`; `findTemplate` by hash ignores case and spaces, rejects near misses;
  `migrateDraft` parks picks / plan ids / wishes / notes of unknown entries and restores them; storage keys pinned.
- Locally: the real code (any capitals, spaces) finds `league-1`; shorter and longer variants don't (about 40 ms each in Node).

### v1.23.2 (draft budget hard limit, type chart), 2026-12-14
- Vin's report: late in the draft a player with 6 points and 2 slots was refused anything over 3 ("can spend up to 3"), and Metagross showed weak to Fighting.
- Cause 1: `budgetOf().maxNext` / `statusOf` blocked on the `fillCost` forecast (cheapest entries open right now; with every
  1- and 2-pointer gone that reserved 3 for the last slot). Now the hard limit is left - (slots left - 1); the forecast is
  `safeNext` and an over-forecast pick is open with `warn` (toast "Heads up", "Tight" flag, "tight for the other slots" in Pick ▾).
- Cause 2: `lib/types.js` Fighting row had `Normal: 1` (should be 2) and no `Psychic` (should be 0.5). Fire's no-op `Fairy: 1` removed.
- Unit: `test/types.test.js` checks all 324 single-type cells against the official chart and every dual-type pair (multiplied);
  `test/draft.test.js` covers 6 left / 2 slots (5-pointer open with a warning, 6 over), the 10th pick spending all 6, the
  over reason text, and that Best available / wishlist Next skip warned picks. 520 unit pass.
- Also checked: every species' types in teambuilder.json, dex.json, dex-natdex.json and both pokedex files match the
  pokemon-showdown package (0 mismatches), so the chart was the only type error.
- Not checked in a browser in this session (no Chromium here); the live site was checked after the merge.

### v1.23.5 (undo a restore in full, storage warnings), 2026-12-18
- Bug (security review follow-up): Restore from file replaced plans, wishlist, notes and order, but Undo only put the board back.
  The board history entry now carries `extras` (`extrasOf` / `putExtras` in lib/draft.js) and Undo puts them back.
- Save failure toast (`makeSaver` onError) stays 20 s; draft one has Download backup. New `storageUsed` / `nearFull` / `NEAR_FULL`
  (3.5M characters, about 70% of the smallest common localStorage cap) in lib/persist.js: one "almost full" warning per saver.
- Unit: 527 pass (new: restore undo round trip through JSON and `migrateDraft`, damaged entries, `storageUsed`, near-full once).
- Browser (`e2e/draft-saving.spec.js`, cloud config, 1 pass): restore then Undo brings plans, active plan, order and players
  back and survives a reload; with a 3.6M-character filler key a save shows one "almost full" toast with Download backup;
  with setItem throwing, the error toast is still up after 5 s, Download backup gives a file with the current board, and the
  old save in localStorage is unchanged. No page errors.
- `e2e/app.spec.js` on the cloud config: 74 of 75 pass. "one sprite scale (24/32/48/96)" fails here on the unchanged code too
  (a sprite width outside the list in this sandbox's Chromium), so it is not from this change; worth a look in a normal browser.


### v1.24.0 (speed on phones), 2026-12-25
- Lighthouse 13 mobile (simulated slow 4G, CPU / 4), local build over HTTP/2 with brotli and _headers, medians of 3 to 5; sprites
  unreachable here on both sides. Dashboard: 56 to 64 -> 75 (first text 2.7 s -> 1.1 s, largest text 8.0 s -> 1.1 s). `#tool=teambuilder`:
  34 to 42 -> 74, layout shift 0.717 -> 0.000. What is left is drawing about a dozen charts (60 to 190 ms each at CPU / 4, each once).
- `e2e/cls.spec.js` +4: Teambuilder link and ranked link on a phone (0.72 and 0.31 before), the dashboard under a tool is drawn only when
  opened, the first card readable without scripts. Unit +6: data-load (one request per file, failures asked again, early requests), modulepreload.

### v1.23.10 (retro skin layout shift while fonts load), 2026-12-21
- Probe (same as v1.23.8, plus the self-hosted woff2 files held 0/400/1200 ms, retro skin saved in prefs) on the
  unchanged v1.23.8: retro CLS 0.04-0.12 with fonts at once, up to 0.79 at 768px and 0.52 at 1100px with fonts 400 ms
  late (the header, filter bar and section nav reflowing when Press Start 2P / Silkscreen / VT323 replaced the plain
  monospace, which is 40% narrower than Press Start 2P and 13% narrower than Silkscreen). Pro skin with late fonts: <0.07.
- Fix: size-matched local fallback faces in fonts.css; in retro `filterbarReady()` waits for the pixel fonts (max 1.5 s)
  and the filter bar's own rows stay hidden while `data-fb-pending` is set.
- After: retro <0.1 at 390/768/900/1100/1350 with fonts 0, 400 and 1200 ms late (worst 0.078 at 768px, 400 ms).
- `e2e/cls.spec.js` +11: retro CLS at 5 widths x 2 font delays (all 10 fail on v1.23.8: 9 above 0.1 and one close to it),
  and the fallbacks' widths per em (skipped where none of the local fonts exists).

### v1.23.8 (layout shift while loading), 2026-12-21
- Probe (Playwright 'layout-shift' observer, each data file held 300 ms, third parties stubbed, CLS session windows) on
  the unchanged v1.23.7: pro skin 1350px 0.16, 1100px 0.71 (after a first fix attempt), 900px ~0.6, 390px 0.09. Causes:
  (1) the filter bar's filled height depends on width, skin and the sample line, and the 85px reserve only fits >=1440px;
  (2) the sample line grew from "Loading..." to "1,626 teams · 26 events · updated ..." and wrapped a new row; (3) phones:
  the header wrapped to three rows when the mode switch and the clock/settings mounted (a module runs after first paint).
- Fix: `html[data-fb-pending]` (prefs-init.js, cleared by main.js right after mountFilterbar, on a core-data error, if
  boot throws, and by a 6 s timer) hides Copy link, Hide, chips, section nav, main and footer at >=701px while the bar is
  built; an invisible stand-in the shape of the filled sample line holds its width (`.filterbar__sizer`); the mode switch
  mounts before the manifest loads; `.header__mode:empty` and `.header__controls:not(:has(*))` hold their filled sizes per skin.
- After (same probe): pro 320-1920px 0.00-0.09 (worst 900px 0.085, the usage card moving 8px when the snapshot fills);
  glass/paper/terminal/soft <0.1 at 390/900/1350; retro 900px 0.18, mostly the Silkscreen font swap reflowing the header
  (not this change; retro is opt-in).
- New `e2e/cls.spec.js` (5): CLS < 0.1 at 1366, 1100, 768 and 390 on a slow load; nothing stays hidden. On v1.23.7 the
  1366/1100/768 checks fail. Unit 527 pass; full e2e on the cloud config 128 of 129 pass (the logo opens vwesley.dev
  in a new tab needs internet).

### v1.23.11 (ask the browser to keep saved data), 2026-12-21 (draft)
- `askToKeep(navigator.storage, localStorage)` in lib/persist.js, run by `makeSaver`'s new `onFirstWrite` in the
  Teambuilder and draft savers: `persisted()` true -> nothing; else `persist()` once per 30 days, noted in
  `metalens.persist.v1` (`{asked, granted}`); never touches `metalens.teambuilder.v1` / `metalens.draft.v1`; shows nothing.
- Unit: persist.test.js +2 (onFirstWrite once and after a working write only, a throwing callback never breaks saving;
  askToKeep unsupported / already kept / denied / 30-day retry / throwing persist / blocked storage).
- Browser: `e2e/draft-saving.spec.js` +1 with a fake `navigator.storage`: a restore saves, persist is asked, the note is
  written, the board saved, no error toast, a reload inside 30 days asks nothing.

### v1.23.12 (every saved-data shape still opens), 2026-12-23 (draft)
- New `test/saved-history.test.js` (10): draft saves in the shape each release wrote (v1.16 first Draft tab, v1.17
  wishlist/notes/order, v1.19 draft mode in the Teambuilder with `league {code}` and `ui`, v1.23.5 restore entries in
  history) open with every pick, player, plan, wish, note, order and history entry, and load the same after a save;
  v1.16 `hideTaken`/`sort:'cost'` carry over; Undo of a loaded v1.23.5 restore brings the extras back; entries the
  league no longer lists are parked and come back; Teambuilder libraries of v1.18 open whole.
- Bugs it found (both crashed the tool on load in v1.23.11): a `null` entry in `board.players` or `plans` (TypeError in
  `migrateDraft`), and a saved doc whose `sets` isn't an array of set objects (render reads `doc.sets.length`). Fix:
  `migrateDraft` skips non-object players and plans, `draftReadable` needs one object player (else the save is copied
  aside by `keepUnreadable` as before), and `sortDocs` (lib/teambuilder.js) parks malformed docs with the unknown-format
  ones, so they stay in the save untouched. Non-object docs (null, strings) carry nothing and are dropped.
- Unit 539 pass. Browser tests not run here (no Chromium in this cloud); the public repo's CI runs them.

### v1.23.13 (finecomb bug hunt, Manager Queue 41), 2026-12-23
- tools/tb-draft.js: every toast's Undo calls `undo(entry)` for its own history entry; `undo(target)` acts only while
  `target` is the newest entry, else an error toast and no change. The board's Undo button calls `undo()` (it used to
  pass the click event, harmless before). Repro on v1.23.12: pick A, pick B, press Undo on A's toast: B was removed.
- lib/teambuilder.js `importText`: a repeated move is kept once with a warning; a fifth move gives a warning.
- lib/draft.js `decodeBoard`: a pick's player index must be an integer (`'length'` / `'__proto__'` found array
  properties and made ownerless picks).
- Tests: draft.test.js +1, teambuilder.test.js +1 (both fail on v1.23.12); new e2e/draft-undo.spec.js (fails on
  v1.23.12). Browser tests ran here on Chromium 158 (@sparticuz/chromium, executablePath override); the dashboard
  specs time out only under 2-3 workers on this machine and pass alone.
- Checked, no change: state-core hash codec (200k random states round-trip), backup restore and saved-data loading
  (v1.23.12 tests), budget rules, URL chips never used as dex keys. Listed only: a pasted "constructor" in the
  Scanner shows as a known Pokémon (dex maps are plain objects; no crash, display only).

### v1.23.20 (odd pastes, damaged saves, cut links), 2026-12-30
- Unit (all fail on v1.23.19): double-spaced / bulleted / hard-space pastes, `#` nicknames, look and battle formes, box and bo3 backup headers, chips cut off in a link, damaged undo steps and plan names. `e2e/import.spec.js`: a double-spaced paste with a look forme in the real page.
- Random runs, not kept as tests: 6,000 teams x 12 paste styles come back the same; 20,000 filter links round-trip; 400 odd pastes through the Scanner; 633 damaged `metalens.teambuilder.v1` / `metalens.draft.v1` saves opened in Chromium (each opens, no script error).
- Whole cloud browser suite: 137 of 137 (3 timed out with 4 workers and pass on their own).

### v1.23.17 (contrast themes, widths, New Year), 2026-12-27
- `e2e/contrast-themes.spec.js`: `forcedColors: 'active'` on the dashboard, settings and Teambuilder; the Teambuilder list at every 20 px from 900 to 1440.
- `e2e/app.spec.js` with every clock at 2027-01-01 00:02 Singapore time: 76 of 76.

### v1.23.15 (import, players, phone), 2026-12-24
- Unit: sets run together, nicknames with brackets / @, backup headers (`test/paste.test.js`, `test/teambuilder.test.js`), Illusion (`test/showdown-players.test.js`). All four fail on v1.23.14.
- `e2e/import.spec.js`: chat paste + Pokémon above the first header. `e2e/app.spec.js` (Showdown v1.10.0): Showdown out of reach, Try again, a failed lookup asked again.
- `e2e/phone.spec.js`: 375 x 667, every Teambuilder and draft tab, the pick menu and one set: nothing sticks out, every control 24 px or more, saves identical after two reloads. Fails on v1.23.14 (name button cut off).
- Not tested here: a real phone's touch scrolling; live Showdown replies (stubbed).

### v1.23.14 (two tabs), 2026-12-24
- `e2e/two-tabs.spec.js` (2): a tab that hears no `storage` events saves after another tab made a team; Back (a `pageshow` with `persisted`) re-reads
  teams and draft picks. Both fail on v1.23.13. Unit: `mergeDocs` and `rawOf` in `test/persist.test.js`.
- Not tested here: a real Back / Forward cache restore (Playwright's Chromium switches that cache off), so the event is sent by hand.
- Whole cloud browser suite on this branch: 130 of 130 (129 in the full run; the logo test that opened the live vwesley.dev failed because cloud sessions can't reach it, now answers that address itself, e2e/logo.spec.js 13 of 13).

### v1.24.0 on a phone held sideways, 2026-12-25
- At 844 x 390 the header, tips, filters and jump links stood over the dashboard and left about 40 px of it. `.stickybar` is static up to 480 px of height, and the filters start folded there (`prefs-init.js` and `filterbar.js` share the query). `e2e/phone.spec.js` "sideways": folded and unfolded, only the header stays, a jump link lands right under it.

### v1.24.0 in Safari's engine (WebKit), 2026-12-25
- All 135 browser tests ran in Playwright's WebKit for the first time (Microsoft's image `playwright:v1.66.1-noble`, the clipboard permissions taken out of the config): 127 passed. The other 8 were tests reading before the next draw had started (`waitForAllSections` waits for it now) or reading the clipboard back, which WebKit doesn't allow. Nothing wrong with the site.
- Chromium after the change: 554 unit, 137 of 137 browser tests, with the new "7 days" warning test in e2e/import.spec.js.
- Not run: a real iPhone (keyboard, Home Screen app, the 7-day clearing itself, which is Apple's documented rule: webkit.org/tracking-prevention).
