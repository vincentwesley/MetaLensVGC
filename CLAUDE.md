# MetaLens VGC — project conventions

Static metagame dashboard for Pokémon Champions (VGC 2026, regulations M-A / M-B / M-C / M-D).
Cloudflare Pages serves `public/` as-is: no framework, no bundler, plain ES modules.

## Hard rules
- **Real data only.** Every number comes from `public/data/*.json`, which `npm run data` builds from fetched sources.
  Never hardcode, invent or "calibrate" stats. Owner's call (2026-09-30): cross-filters never blank a chart. Min n goes
  through `atMinN()` (aggregate.js): when nothing clears it, the real smaller samples are shown and the meta line says
  "includes n < N" (`ctx.meta(..., { relaxed: minN })`); the quadrant plots a single Pokémon. An empty state only when there
  is truly nothing (0 teams, no match results, one week for a trend line), titled with what is missing, not "Insufficient data".
- Every view shows its source, sample size (n teams / n battles) and last-updated date.
- Champions mechanics: no Tera (Mega Evolution instead); no EVs/IVs, **Stat Points** instead:
  66 SP total, max 32 per stat. Lv50: `HP = base + 75 + sp`, other = `floor((base + 20 + sp) * nature)`.
  Always use `js/lib/stats.js`, never re-derive stat math elsewhere.
- Usage is counted per display key `Mon.k` (Mega forms separate: `Charizard-Mega-Y`, `Floette-Mega`).
- Name forms stay distinct (`Floette-Eternal` vs `Floette-Mega`, `Basculegion` vs `Basculegion-F`, `Indeedee` vs `Indeedee-F`). Normalize only through `js/lib/names.js`.

## Layout
```
scripts/            Node data pipeline (npm run data). Raw HTTP cache in data-raw/ (gitignored).
public/             The whole site (Pages output dir). Committed generated data in public/data/.
public/data/SCHEMA.md   Data contract. Read it before touching data or aggregation.
public/js/lib/      PURE modules (no DOM, no fetch). Shared by browser, pipeline and tests.
public/js/          Browser shell: main.js, state.js, data.js, ui/*.js
public/js/sections/ One module per dashboard section.
public/css/         app.css (tokens + layout), skins in the same file via [data-skin] / [data-theme].
public/vendor/      Vendored ECharts 5 (from npm). Don't load anything from CDNs except sprites; fonts are self-hosted in public/fonts (css/fonts.css, OFL).
test/               node:test unit tests (npm test). e2e/ Playwright checks (npm run e2e) and screenshots (npm run shot).
```

## Module contracts

### Pure libs (`public/js/lib/`, ESM, importable from Node)
- `stats.js`: `NATURES` (name → `{plus, minus}` stat keys), `natureMult(nature, statIdx)`, `calcStat(base, sp, statIdx, nature)` (statIdx 0 = HP), `calcStats(bs, sp[6], nature) → number[6]`, `parseSP("0/32/0/0/2/32") → number[6]`, `wilson(k, n, z=1.96) → [lo, hi]`, `effectiveSpecies(counts[]) → exp(Shannon entropy)`.
- `types.js`: `TYPES` (18 names), `TYPE_COLORS`, `effectiveness(atkType, defTypes[]) → multiplier`.
- `names.js`: `toID(s)`, `normalizeSpecies(raw, dex?) → Showdown display name`, `megaKey(species, item, dex) → mega form | null`,
  `displayName(id, dex)` (Smogon ids like `lifeorb` → `Life Orb`), `normalizeTerm(raw, dex, 'item'|'move'|'ability')` (hand-typed sheet
  spellings → dex names; placeholder items → null). `decode()` and the pipeline both run items/moves/abilities through `normalizeTerm`.
- `archetypes.js`: `ARCHETYPES` (ordered array of `{id, label, desc, test(team, dex)}`), `classify(team, dex) → string[]` (matching ids, priority order; `["other"]` if none).
- `aggregate.js`: `decode(file, dex) → {teams, events, matches}` plus all aggregations (incl. `itemsBySpecies`, `itemUsage`,
  `ladderItemUsage`; pass `dex` as the 4th arg of `ladderMerge` to get display names) (usage, win rate with Wilson CI, co-usage/lift, cores, items/moves/sets/spreads per species, type landscape, archetype split and matchup matrix, weekly series). Every function takes an array of `Team` and returns plain data.
  Filtering: `filterTeams(teams, filters, chips, dex)` where `filters` is the state below and `chips` is `Chip[]`.
  **Chip semantics** (one rule for every chip; see the comment block in aggregate.js):
  Pokémon chips describe ONE Pokémon: species / mega / core (it is one of these keys), type, weak (weak to that attacking
  type), item, move, movetype (knows a move of that type). Positive ones are ANDed into a single slot test ("Rillaboom + Life
  Orb" = a Rillaboom holding Life Orb). Teams are kept when they have every species/core chip's Pokémon and a Pokémon passing
  the slot test; `projectTeams(teams, chips, dex)` keeps only the passing Pokémon for Pokémon-level views
  (`{keys:false}` = attribute chips only, for the deep dive). Negative Pokémon chips drop teams with any matching Pokémon.
  Team chips: archetype (the team MATCHES it: `arch.includes`, primary or not; v1.8.0), team, country (ISO-2 from the sheet; `sanitizeState`
  keeps only 2-letter codes, uppercased; labelled via `fmt.country`). Ladder / ranked rows are per species:
  `speciesChipFilter(chips, dex)` applies species/mega/core/type/weak there (main filters `view.ladder` / `view.ranked`) and
  reports the rest as unsupported (shown under the chips). `archetypeMatrix(teams, matches, opponents)` counts the view's
  teams against `opponents` (main passes `view.base`). Every chart's click must add the chip kind that matches what it plots.
  Owner's call: both type charts add a plain `type` chip (no weak-to / move-type variants from clicks; `weak` /
  `movetype` chips still work from old links). The weakness chart shows only real multipliers (share of the field at
  4×/2×/½×/¼×/0×), never an averaged multiplier (an average like "1.69×" reads as a type-chart value).
- `paste.js`: `toPaste(team, dex) → Showdown text` (Showdown's Champions formats store SP in the `EVs:` line, e.g. `EVs: 32 Atk / 2 SpD / 32 Spe`), `parsePaste(text, dex) → Mon[]` (accepts `EVs:` and `SPs:` lines; a value above 32 means a classic EV spread, which is dropped as `sp: null`).
- `state-core.js`: `DEFAULT_STATE`, `toHash(state) → string`, `fromHash(hash, defaults) → state`,
  `sanitizeState(state, {regs})` (every state the store accepts goes through it; unknown values fall back).
- `pixelfield-core.js`: background pixel field logic (sprites, placement, dither), painted by `ui/pixelfield.js`.
- `stale.js`: `isStale(generatedISO, now, days=10)` for the stale-data notice. `contrast.js`: `inkOn(bg)` picks dark/white text for a fill.
- `spreads.js`: SP spread archetypes (`SPREAD_ARCHETYPES`: No Speed, Max Speed, Bulk-heavy, Offense, Other; first match wins),
  `rankedSpreadRows` / `smogonSpreadRows` (Lv50 stats via stats.js), `archetypeShares`, `speedBenchmarks`, `nearestSpread`, `metaSpeedField`.
  `aggregate.js#speedSpecies` is the one species list for the Speed section and the explorer's benchmark field.
- `aggregate.js#countrySplit(teams)` (one pass; `COUNTRY_LIMITS`: top 3, over 2, minMon 5, minLift 1.25) feeds the country section.
- `scan.js`: the Team Scanner's evidence (`scanTeam` → archetype, matchups vs Pokémon/archetypes from real
  match results of "teams like yours", item check with item clause, teammate picks, weakest link; `spCheck` compares a pasted SP line to ranked spreads). Thresholds in `LIMITS`, `RARE_NATURE`.
  **Never blank after a scan**: `LIMITS` are "solid read" lines, not gates. Below them the real smaller samples come back
  flagged (`low` per row, `relaxed` per card, rendered as a "low sample" tag + dimmed row + `ctx.meta(..., { relaxed })`);
  `weakestLink` lists every member with a game on both sides and retries at "shares 2" (`threshold`) if nothing has one at 3.
  An empty state only when nothing exists, titled with what is missing ("No tournament teams in view share 2+ of your other
  Pokémon"), never "Insufficient data". `spCheck` kind / item status `none` = no ranked spreads / no recorded item exist.

### State (`public/js/state.js`)
```js
state = {
  reg: "M-C", source: "tournaments" | "ladder" | "ranked",
  tiers: ["worlds","international","regional","online"],   // enabled tiers
  place: "all" | "topcut" | "top8" | "winner",
  stones: "any" | "0" | "1" | "2",   // Mega Stones carried (2 = two or more), team.megas.length; bar filter (barFilter)
  from: "" | "YYYY-MM-DD", to: "" | "YYYY-MM-DD", minN: 20,
  chips: [ { kind: "species"|"mega"|"core"|"type"|"weak"|"item"|"move"|"movetype"|"archetype"|"team"|"country", value: string | string[], neg: false } ],
  skin: "pro" | "retro", theme: "dark" | "light" | "auto", anim: false,   // defaults: pro, dark
  palette: "grass"|"ghost"|"water"|"fire"|"fairy"|"electric"|"steel",        // look prefs: localStorage `metalens.prefs`, NOT in the hash
}
store.get(), store.set(patch), store.addChip(chip), store.removeChip(i), store.clearChips(), store.subscribe(fn)
```
All state round-trips through `location.hash` (`state-core.js`). Setting state re-renders every section.

### Sections (`public/js/sections/*.js`)
```js
export default {
  id: "usage", title: "Usage leaderboard",
  mount(el, ctx) { /* build DOM once */ return { update(view) {}, highlight(key) {} }; }
}
```
`view` is computed once per state change in `main.js`:
`{ state, reg, manifest, dex, teams /*bar filters + chips, whole teams*/, field /*same filters minus team chips; the Scanner's reference field (a team chip would make it compare the team with itself)*/, monTeams /*projected to Pokémon passing the Pokémon chips*/, ddTeams /*projected by attribute chips only*/, speciesFilter, base /*bar filters, no chips*/, prev /*previous period, same chips + projection*/, matches, ladder /*ladder-<reg>.json*/, ranked /*ranked-<reg>.json*/ }`.
Pokémon-level sections (snapshot, usage, quadrant, types, items, speed, trends, deepdive) read `monTeams`; team-level ones
(archetypes, teammates, countries, library, scanner, methodology) read `teams`.
`ctx` gives `{ store, dex, echarts, sprite(key, opts) → HTMLImageElement, spriteUrl(key), openDrawer(key), chip(kind, value, event) /* shift/alt = neg */, hover(key|null), meta(el, {source, n, unit}) /* source/sample/updated line */, cssVar(name), fmt }`.
`ctx.scan(paste)` loads a team into the Scanner and scans it (Library "Filter"); `ctx.teamLabel(id)` names a team chip "Player · Event" from the loaded regulation (null until data is there).
Sections never fetch and never mutate state except through `ctx.chip` / `store`.

## Commands
- `npm run data`: full pipeline (incremental: completed tournaments already in public/data are reused).
- `npm test`: unit tests. `npm run serve`: static server on :8080. `npm run e2e`: Playwright checks. `npm run shot`: screenshots.
- `npm run e2e:cloud`: the functional checks with the preinstalled Chromium and third-party hosts stubbed (cloud sessions).
- **`docs/TESTING.md`** is the test source of truth: how to run things, a coverage ledger of what's already verified, and
  what isn't yet. Update it whenever you test something. `docs/prompts/` holds reusable task prompts.

## Style
Plain modern JS, no TypeScript, no frameworks, no new runtime deps. Small modules. CSS custom properties for all colours;
type colours from `TYPE_COLORS`. Sprites: `image-rendering: pixelated`; fallback exact form → base species → type-coloured placeholder.
Sprite sizes are named, never pixels: `ctx.sprite(key, { size: 'xs'|'sm'|'md'|'lg' })` = 24/32/48/96, exact fractions of
the 96 px gen5 sprites (xs inline, sm rows, md scanner grid, lg snapshot hero + deep dive; hero is 48 under 600px).
Percentages via `fmt.pct` (one decimal; a nonzero share shows "<0.1%", never 0). Owner calls 2026-09-30.

## Name
The site is **MetaLens VGC** (`metalensvgc.pages.dev`, repo `MetaLensVGC`). Use this name everywhere.
Creator credits (owner's request): the "Credits" card at the end of `index.html` ("Made by Vin", no full name) links vwesley.dev, Instagram @vinnql
and X @Vinnql_, with the owner's character art (`public/img/creator.webp`, white keyed out); the footer links vwesley.dev.

## Sections at a glance (page order)
Header (gear settings panel + meta clock) -> sticky filter bar + active-filter chips -> Meta Snapshot (top cards + KPIs) -> Pokédex (every species; a card opens the deep dive, never filters) ->
Usage leaderboard (Wilson CI, top item) | Usage x Win-rate quadrant -> New this regulation (only for regs with `additions`) -> Type landscape (type usage | move types the field
is weak to, by real multiplier) -> Item usage | Most common items by Pokémon -> Archetype split + matchup heatmap |
Archetype share by week |
Teammate co-usage heatmap + top cores + Teammate rate -> Speed tiers (modifiers, benchmark) -> Weekly trends + risers /
fallers + regulation shift -> Meta by country (share, win % CI, most used, "plays more than the field"; row click =
Country chip; stacked cards under 700px) -> Team Sheet Library -> My Team Scanner (weaknesses, threats, speed position, closest teams,
archetype, matchups vs Pokémon/archetypes, item check, teammate picks, weakest link) -> Data & methodology (downloads,
sources) -> Credits. Deep dive drawer (any Pokémon: items, abilities, moves, sets, spreads, teammates, win rate).
Background: pixel field canvas.

## Where the data is (and isn't)
- Tournament team sheets (`teams-<REG>.json`): species, item, ability, moves, Mega; **no SP spreads or natures in any
  regulation** (`openSheets: 0` in the manifest). Match results: M-A 64k, M-B 85k, M-C 60k, M-D 1k (2026-12-08).
- In-game ranked (`ranked-<REG>.json`, all regs; seasons M1-M9 as of 2026-12-09): per species rank, moves, items, abilities, **natures and
  SP spreads as separate distributions** (not joint), teammate ranks. Ranks only: never a usage %.
- Smogon ladder (`ladder-<REG>.json`): usage, items, abilities, moves, **joint "Nature:hp/atk/def/spa/spd/spe" spreads**,
  teammates, checks/counters. Months as of 2026-12-09: M-A 2026-04..06, M-B 2026-06..09, M-C 2026-09..11, M-D none until Smogon
  publishes December (early January). Doubles files have almost no checks/counters (see v1.13.1).
- So any spread / stat analysis uses ranked (+ Smogon where present) and must say which, with its sample.

## Project status (handover, 2026-10-01: feature-complete, maintenance mode)
- Live at **metalensvgc.pages.dev** (Cloudflare Pages, build command blank, output `public`) from branch
  `claude/pokemon-vgc-metagame-dashboard-9whe1a`, which is also the repo's default branch (no `main`). Commit and push
  to this branch in logical steps; no PR unless asked. Owner preferences: default skin **Pro**, default theme **dark**.
- **Weekly refresh Action** (`.github/workflows/refresh-data.yml`, Mondays 00:00 UTC (08:00 GMT+8) + manual): verified end to end
  on 2026-09-29 (run 36573679607, 45.5 min, data commit touched only public/data). On any failed step it opens / comments
  on the issue "Weekly data refresh failed" (run link, step, log tail from `$RUNNER_TEMP/refresh.log`); the next success
  closes it. Build step has its own 300-min timeout (a job timeout would cancel and skip the alert). `data-raw/` is cached.
  A new regulation: add ONE entry to `scripts/lib/regs.js` (`end: null` until announced = open-ended). Everything else derives
  from it (v1.6.0): `listedRegs(today)` fetches/writes/lists a regulation only from its start date, `pickCurrent` makes it
  the default view (`manifest.current`, which the browser opens when the link has no `reg=`) once it has 50+ tournament teams,
  official.js maps `m-<x>` formats from `VGC_IDS`, ranked seasons land in it via `regForDate`, and the validator checks only
  listed regs. Set its real `end` once announced. Out-of-window ranked seasons still get `reg: null` with a warning.
- **Spread explorer** (2026-09-30): the deep dive's "Spread explorer" card (ranked season / Smogon month toggle,
  archetype strip with coverage, previous-regulation shift, per-spread Lv50 stats + speed benchmark vs the top-30
  `speedSpecies`) and the scanner's "SP check" card. Ranked rows assume the most common ranked nature (flagged `*`).
- Data sources: Limitless online + limitlessvgc.com official (tournament teams), Smogon 1760 ladder, and the in-game ranked "Battle Data" via championsbattledata.com (`ranked-<REG>.json`). The last one **requires attribution** ("Battle data provided by Pokémon Champions Battle Data" + link, already in the footer, methodology and README) and forbids redistributing the data as a data service. It publishes ranks, not usage shares: never show a usage % from it.
- Owner decisions: ungendered official "Indeedee" counts as `Indeedee-F`. Orchestrate: `haiku` for fetch/validate/test runs, `sonnet` for coding. If a model keeps failing with 529/429, switch model instead of retrying.
- Team-level sections show an explicit "not available" state under the ranked source (no per-team ranked data).
- Third batch (2026-09-30): Library Filter also scans the team in the Scanner (`view.field`, `ctx.scan`), named team chips, leaderboard search + Change column, Copy link. 151 unit, 51 e2e green.
- Scanner cards never say "Insufficient data" after a scan (low samples flagged; empty states say what is missing). 155 unit, 52 e2e green.
- Next-session prompt (fresh-start handover, open items): `docs/prompts/next-session.md`. Testing ledger: `docs/TESTING.md`.

### v1.1.0 additions (2026-10-08)
- **Look prefs** (skin, theme, anim, palette) live in localStorage `metalens.prefs`, not the URL (`PREF_KEYS` in state-core.js;
  `toHash` omits them; legacy `#skin=`/`#theme=` still apply once and are rewritten away). `js/prefs-init.js` (sync, in `<head>`)
  sets the `data-*` attributes before first paint. Palettes are CSS in `css/palettes.css` (grass = the base tokens, no rules);
  `test/contrast.test.js` checks all 28 skin x theme x palette combos. Series/pill/status colours are never palette-tinted.
- **Settings gear** (`ui/settings.js`, native popover) holds mode/style/palette/animated/clock/tips/What's new. The gear and clock
  stay visible when the filter bar collapses. **Meta clock** (`ui/clock.js`, `lib/clock.js`): local time + next refresh + regulation end.
- **Version + update log**: `lib/changelog.js` (`CHANGELOG`, `VERSION`); `package.json` version must equal `VERSION` (unit test).
  **Every shipped batch bumps the version and adds a changelog entry.**
- **Pokédex** (`sections/pokedex.js`, `lib/pokedex.js`, `lib/species-info.js#allSpecies`): sprite/card = details (drawer, no chip),
  row/bar = filter. `P` or Ctrl/Cmd+K focuses its search. Deep dive also has type matchups, Lv50 stat ranges, weekly usage,
  copy-set, form switch and an explicit "Filter dashboard" button.
- **Weekly refresh** runs Mondays 00:00 UTC = 08:00 GMT+8.

### v1.2.0 additions (2026-10-09)
- **Pokédex is a Showdown-teambuilder-style list** (`sections/pokedex.js`, `lib/pokedex.js`): tier header bars, sprite, name, types,
  abilities, HP..Spe + BST columns; sort by tier / A–Z / any stat header; one combobox search (Pokémon opens details, types /
  abilities / moves become filter tags; moves match legal learnsets, `learnsets-<family>.json`, prefetched on search focus).
  Roster = every legal species from `pokedex-<family>.json` (`scripts/build-pokedex.js`, from the installed `pokemon-showdown`
  package, no network; run by `npm run data` / `npm run pokedex`). VGC uses **usage tiers** (Top 12 / Common >=4.5% / Uncommon >=1%
  / Rare / Unused; ranked data places by rank) shown as "usage tier"; NatDex will use official tiers. Row click = details, never a chip.
  Placed after the Usage + Quadrant pair. Roster loads lazily through `ctx.loadPokedex`.
- **Styles**: `skin` pref has 6 values (pro, retro, glass, paper, terminal, soft). The DOM gets `data-skin` = retro|pro and
  `data-style` = the chosen id, so glass/paper/terminal/soft inherit every `[data-skin="pro"]` rule and palette; style-only rules key on
  `[data-style=...]`. `state.js#applyDom` and `prefs-init.js` hold the mapping (keep in sync). Glass blur only on small/overlay surfaces.
- **Tips strip** lives inside `.stickybar` (stays pinned until dismissed; one line on phones).
- **Animated sprites** keep their aspect (`ui/sprites.js`): scaled by natural size (gen5ani 1x, `ani/` ~1/1.35), centred in the same px box.
- Planned next (v1.3.0): VGC | Showdown mode with National Dex + NatDex Doubles (Smogon `gen9nationaldex[doubles]`, EV/Lv100 stat rules, Tera).

### Invariants learned the hard way (keep them)
- **Rendering** (`main.js`): sections update on-screen first, yielding between them; off-screen ones are marked dirty and
  catch up in idle time or when scrolled near (IntersectionObserver). `<html data-rendering>` is set while anything is
  dirty. The previous regulation's file loads after first paint and only refreshes `snapshot` and `trends`.
- **Charts** are created via `ctx.echarts.init` (a wrapper that hides the tooltip before every `setOption`; ECharts
  throws if a notMerge redraw lands mid-hover). Tooltip formatters must handle every component that can trigger them
  (markLine, item vs axis params) and never throw: a throwing formatter also swallows clicks on that chart.
- **Every chart click must add the chip kind that matches what it plots** (see "Chip semantics"), and every clickable
  chart/table carries a `clickHint()` line saying what a click does. Teammate rate uses tournament sheets unless
  Source = Ladder has data (never an empty "ladder only" panel). New Pokémon-level
  sections read `view.monTeams`; team-level ones read `view.teams`.
- **Tooltips**: the chart wrapper (`withChartDefaults` in `ui/echarts-theme.js`) confines and wraps every ECharts
  tooltip; hover help is `data-tip="…"` on any element (shown by `ui/tip.js`, clamped to the viewport). Don't add
  CSS-only tooltips.
- **Keyboard**: make custom clickable rows/cards `tabIndex = 0`; `ui/keys.js` turns Enter/Space into a click
  (Shift kept). The deep-dive drawer owns a history entry (Back closes it).
- **Speed** of a species always comes from `metaSpeed()` (sheets -> in-game ranked -> Smogon -> bounds). No
  sheet has SP spreads, and Smogon months lag, so the ranked spreads are usually what's used.
- **Colours**: green palettes (owner's request). Pro = the owner's vwesley.dev tokens (portfolio repo, `restructure`
  branch), Retro = Game Boy greens. Text tokens, text on `--accent` and `--accent-2` must stay >= 4.5:1 on every
  surface (`test/contrast.test.js`). `--fx-1/2/3` colour the background pixel field (`ui/pixelfield.js` +
  `lib/pixelfield-core.js`, ported from the portfolio's fx-personal field; pauses while `data-rendering`, still under
  reduced motion). Cards are 88% opaque so the field shows through faintly.
- **Hand-typed sheet strings** go through `normalizeTerm` (decode + pipeline); ladder names through `ladderMerge(..., dex)`.
- **Hot aggregations** are memoized per filtered array (`usage`, `itemsBySpecies`); results are shared, so treat them as read-only.
- **Copy link** (filter bar) copies `location.href` (the hash is the whole view); `ui/clipboard.js#copyText` is the one clipboard write
  (async API, textarea fallback, resolves false, never throws) used by Library, Scanner and the filter bar. `/` focuses the leaderboard
  search from anywhere except inputs and the open drawer; Escape in it clears only the search. Search matches with `toID` and keeps a row's real usage rank.
- **UI chrome**: the filter bar and active-filter chips share one sticky wrapper (`.stickybar`); collapse state is a
  per-browser localStorage pref (`metalens.filtersCollapsed`), not part of the URL. `F` toggles it.
- **Caching**: no hashed filenames, so `_headers` serves `/js/*` and `/css/*` with `no-cache` (ETag revalidation).
  Don't lengthen it or visitors run stale code after a deploy.
- **Change vs previous period**: always `changeVsPrev()` (NEW when absent or under min-n before); never a delta from 0.
  Arrows and colours come from `changeDir(change)` ('up'|'down'|'flat', judged at one decimal, NEW = up), so -0.04 reads "— 0.0pt", never "▼ -0.0pt".
  The leaderboard's sortable Change column (tournaments only) appears only when `view.prev` has teams; `usage` is in main.js `PREV_USERS` with snapshot and trends.
- **Click hints** hide themselves while their card shows an `.empty-state` (`clickHint(text, {auto})` in ui/meta.js).
- **Idle cost**: decorative animations must pause off-screen and animate only opacity/transform; the pixel field is a
  timer loop (10 fps, 6 on weak devices), not rAF. Status colours use `--up/--down/--warn`, pills `--pill-*`.
- **UI chrome** also holds the section jump nav (`ui/secnav.js`, inside `.stickybar`) and the first-visit tips strip
  (`metalens.howtoDismissed`). Sections catching up carry `aria-busy`.
- **Motion budget** (owner: "not overwhelming"; `ui/motion.js` + the "motion" / "fireflies" blocks of app.css):
  opacity/transform only, content in the DOM before anything animates, all off under reduced motion. One signal per
  action: a filter click moves only the new chip (pop + glow + fireflies) and the bars (`bar-grow`, first 30 leaderboard
  rows); idle, only the snapshot leader's 4 fireflies move (plus the background field); scrolling moves nothing.
  The e2e "motion" check fails on any other running animation after a click (allowlist). Removed on purpose
  (2026-09-30): section reveal on scroll, section fade after a redraw, KPI ticks, the leader's breathing halo, hover
  lift on whole cards, sprite hop on row hover (only the drawer-opening sprite hops). Also: drawer eases open and
  slides out; skin/theme go through `crossfade()`. No count-up numbers, no exit animations that hold back a render.
- **Fireflies** are the page's one decorative accent: Credits, the snapshot's leader card (`fireflies()` +
  `liveWhenVisible()` in ui/motion.js; loops run only while `.is-live`), a one-shot glow on a newly added chip, and a
  still dot on empty states. Colours via `--ff-core/--ff-glow`. Keep them there; don't scatter glows across cards.
- **Archetype colours** follow the archetype, never its rank: `archetypeColors(regTeams, theme)` in archetypes.js ranks
  the named archetypes once per regulation (unfiltered); top 8 take `--series-1..8`, the rest and Other `--muted`
  (overflow ones dashed in the trend). Donut, table swatches and the weekly trend share it. `weekly(teams, keys, has)`
  takes a membership test; the trend passes the section's mode (every matched archetype, or the primary one). With an archetype chip the trend shows `view.base`.
- **Refresh workflow** rebases its data commit onto the latest branch tip before pushing (with retries). Pushes to the
  branch during a run are fine.

### Working in a cloud session
- The SessionStart hook runs `npm ci && npm test`. For browser checks use `npm run e2e:cloud` (preinstalled Chromium at
  `/opt/pw-browsers/chromium`; don't `playwright install`). Sprites are unreachable there, so placeholders are expected (fonts are self-hosted and load). See `docs/TESTING.md` for probe-script tips.
- `npm run data` needs outbound access to play.limitlesstcg.com, limitlessvgc.com, standings.limitlessvgc.com, smogon.com, championsbattledata.com and play.pokemonshowdown.com. The raw cache (`data-raw/`) is gitignored, so it starts empty. It still runs incrementally from the committed `public/data` (completed tournaments and finished ranked seasons are reused), so a refresh is minutes, not hours. The weekly GitHub Action does this anyway, so only run it if you need fresh data now.
- Visual review: `npm run serve`, then `node scripts/slice-shots.mjs "<hash>" <prefix> [width]` writes viewport-sized slices into `screenshots/tmp/` (gitignored). The committed full-page shots come from `npm run shot`.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

## Skill triggers

These skills are available in every session. The user never types slash commands, so invoke them yourself via the Skill tool when the moment comes:

- Finished a non-trivial code change (multi-file or new logic), before saying it's done → `simplify`, then `code-review` (low). Skip during a light revision phase if the user says so.
- Before committing or pushing changes that touch auth, secrets, tokens, user input, network calls, or CSP/headers → `security-review`.
- Need to see a change working in the real app, not just tests → `run`.
- User asks for recurring or scheduled work → `loop` (in-session) or `schedule` (cloud).
- Repo feels bloated or user asks to clean up → `ponytail-audit`; before wrapping up a long project phase → `ponytail-debt`.

## v1.3.0 additions (Showdown mode)
- **Mode = family of `state.reg`**: `SHOWDOWN_REGS = ['ND','NDD']` in `lib/state-core.js` (`regFamily`); the header `ui/modeswitch.js` switches reg (`manifest.current` / `currentShowdown`), clears chips, and sets `<html data-family>`. `sanitizeState` forces `source='ladder'` for Showdown regs. `prevRegId` stays in-family.
- **Data**: `ladder-ND/NDD.json` (Smogon `gen9nationaldex[doubles]`, cutoff 1760, rolling 3 months, mons >=0.1% usage, `teraTypes`), `dex-natdex.json` (base Dex, covers the whole Pokédex roster), no teams/ranked files (`teams: 0`). `main.js#ensureDex` swaps `dex.species/moves/items` in place per family.
- **Stat rules**: `lib/stats.js` `RULES.sp` (Champions) / `RULES.ev` (Lv100, EVs, IV31); `view.rules = rulesFor(reg)`; every caller takes `rules` (default sp).
- **Hidden in Showdown mode** (CSS `[data-family="showdown"]` + skipped in updates, `TEAM_ONLY` in main.js): quadrant, archetypes, countries, library, scanner; source/tier/placement/date filters. Ladder branches added to types, trends, snapshot, speed (`lib/ladder-field.js`); deep dive gets a Tera card and hides team-sheet cards. `view.family` = 'natdex'|'vgc', `view.officialTiers` (both Showdown regs; ND uses `tier`, NDD uses `dtier` = Showdown's Doubles tiers, since NatDex Doubles has no list).
- Pokédex opens A-Z in VGC and by Tier in Showdown; follows dashboard chips (species/type/weak/core) without ever adding one; list scrolls in a fixed-height box. Showdown leaderboard shows usage % only (Smogon usage is rating-weighted). Teammates: heatmap + top pairs derived from Smogon teammate data (`lib/ladder-field.js`). Showdown layout is reordered in CSS (teammate cards join the main grid >=1100px).
- Out of scope: Champions OU/BSS, Showdown scanner, Showdown win rates. Known: Smogon months list only what Smogon has published (current month appears once published).

### v1.3.1 notes
- Smogon chaos counters are objects `{n,p,d}`; `trimMon` stores `[p, d, n]` (n<30 dropped), `ladderMerge` sorts by p-4d. The VGC Pokédex roster = species the installed champions mod tiers, plus species with real evidence in the CURRENT regulation (`seenFrom` in scripts/build-pokedex.js: any in-game ranked season, any Smogon ladder month, or `MIN_SHEETS` (5)+ tournament sheets), even if the mod marks them Past/Illegal (untiered, sorted last). The npm `pokemon-showdown` (0.11.11) predates M-C, hence the evidence. `validate.js` requires that evidence set (not all of `dex.json`) in the roster, and `test/validate-data.test.js` runs the validator on committed data. Never feed it all of `dex.json` again: stray sheets put Calyrex-Shadow, Koraidon, Zacian etc. in the M-C Pokédex (fixed in v1.5.5). Showdown-mode text must not say "teams" (e2e guards it). The Tera card shows only in the natdex family ("Tera is banned" for ND).

### v1.9.0 notes (Showdown pass, owner 2026-11-25)
- Ladder window = 3 newest published Smogon months (`keepNewest`; the old "current + 2 before" held only 2). Rating
  cutoffs 0/1500/1630/1760 (`ladder-<REG>-<cutoff>.json`, `state.rating` in the hash, Showdown only, filter-bar "Rating";
  VGC regs are forced to 1760 by sanitizeState, which also clears from/to for Showdown). Counters capped at 40 per mon.
- Sample teams (`sections/samples.js`, Showdown only via `SHOWDOWN_ONLY` in main.js + CSS) and the deep dive "Smogon sets"
  card read `samples-<REG>.json` (`scripts/sources/smogon-sets.js`, pkmn/smogon mirror). They are © Smogon and their
  authors: always credit + link Smogon (owner's call). Pastes carry IVs in EV mode.
- Item / move chips filter Showdown ladder rows (`speciesChipFilter(chips, dex, {sets: true})`, `test(key, row)`; no row =
  skipped, never failed). Move rows in Moves & Tera are clickable in Showdown.
- Month-over-month change (`ladder-field.js#ladderMonthChange`): leaderboard Change column, snapshot cards, deep dive
  "Usage by month" + arrows after item / ability / move / Tera shares.
- NDD Pokédex = usage tiers (`officialTiers` only for ND): Showdown's Doubles tiers miss most NatDex Pokémon.
- No Champions content in Showdown mode: methodology facts tagged vgc|showdown|both, Formats table, Smogon-only
  sources/credits, footer `.ft-vgc` / `.ft-showdown`, clock shows the next Smogon month, monthly digest. The e2e
  "Showdown (ND, NDD)" test fails on Champions terms (SP, Lv50, Battle Data, Limitless, Reg M-x) or tournament "teams".

### v1.10.0 notes (Players & replays, Showdown only)
- `scripts/showdown-players.js` (daily workflow `showdown-players.yml`, 04:23 UTC, same concurrency group as the
  refresh; `npm run showdown`): `showdown-ladder-<REG>.json` = top 500 snapshot merged into a per-player history
  (`scripts/lib/showdown-ladder.js`: peak Elo / best rank + dates, history <= 180 snapshots, top 100 for the page) and
  `showdown-replays-<REG>.json` = rated public replays of the top 50 players, last 30 days, <= 800 games, parsed by
  `public/js/lib/replays.js#parseReplay` (team preview, sent out, leads, Mega, Tera, winner; logs cached forever).
- Showdown publishes CURRENT ratings only: every peak is "since tracking began" (tracking.since), never all-time.
  Hand-recorded ladder sightings live in `data-manual/showdown-ladder-observations.json` (with a source; owner's first
  entry: VinVGC #7, 1724 Elo, NDD, 2026-11-13, from a ladder screenshot); they count towards peaks, are flagged `*` with
  the source in the tooltip, and never become snapshot dates. Add only what was actually seen on the Showdown ladder.
- `sections/players.js`: ladder top 100 (+ peaks), live player lookup through `ctx.lookupPlayer` -> `data.js#lookupShowdownUser`
  (the only third-party requests: pokemonshowdown.com users + replay.pokemonshowdown.com, in `_headers` connect-src; user
  ids reduced to [a-z0-9]; rendered with textContent only), replay stats (win % + Wilson range, used / led %, lead pairs;
  keys = team-preview species). NatDex Doubles uses all six Pokémon: "used" = sent out at least once.
- v1.10.1: the lookup lists EVERY public replay of the player (owner): this format | all formats, Load more / Load all
  (`ctx.listReplays` -> `data.js#listShowdownReplays`, Showdown search pages of 50 via `&before=<uploadtime>`,
  `replays.js#replayPage`), Stop, cap 40 pages (2,000) + "See them on Showdown". A replay is public only if one of the two
  players shared it (said on the page and in the replay-stats meta line).
- v1.11.0 best users (owner: "best Cradily user is VinVGC"): `replays.js#topUsers` / `bestUsers` rank players who had a
  Pokémon in their six in >= `BEST_USER_MIN_GAMES` (3) sampled games by the LOW end of the 95% Wilson range of their win
  rate with it (8/9 beats 2/2), then games. Shown as: Players & replays "Best user of each Pokémon" (search, species
  chips), lookup "Best user of" (winning records only), deep dive "Top users" (name -> `ctx.showPlayer(name)` closes the
  drawer and fires `metalens:player`, which the players section looks up). Names use the ladder's spelling when known.
  Replay sample widened to the top 200 players, <= 2,000 games per format.

### v1.4.0 notes
- New sections (all `span-12`, registered in `SECTION_IDS`/index.html, own css `css/v14-<name>.css`): `threats` (counters, `lib/threats.js`), `moves` (move usage + Tera, `lib/moves-field.js`), `compare` (two ladder months, `lib/compare.js`), `events` (tournaments; in `TEAM_ONLY`), `digest` (text summary, copy/print, `lib/digest.js`). Quadrant now shows in Showdown as a ladder variant (`ladderQuadrant` in `lib/ladder-field.js`), explicitly not win rate. A Showdown `grid-column: span 12` must stay inside a min-width media query or it creates implicit tracks on phones.

### v1.5.0 notes (UI/UX pass, research in `docs/research/ui-ux-2026-10.md`)
- No motion library: motion.dev / anime.js were evaluated and not vendored; Bklit / Kokonut are React-only (patterns ported). Springs
  are `--ease-spring` (a CSS `linear()` curve, scale pops only, `@supports`-guarded). Press feedback = `:active` transform on
  standalone buttons (list in the app.css motion block). Axis tooltips get a dashed crosshair from `withChartDefaults`; trend
  lines use `emphasis.focus: 'series'` + `order: 'valueDesc'`.
- CLS: `main.grid { align-content: start }` + first-screen min-heights (snapshot always, usage/quadrant while `data-rendering`),
  sized just under the filled height. Re-measure (PerformanceObserver layout-shift) if those cards change shape.
  v1.23.8: at >=701px `html[data-fb-pending]` (set by prefs-init.js, cleared by main.js `filterbarReady()` right after
  `mountFilterbar`, on errors, and by a 6 s fallback timer) keeps everything below the filter bar hidden until it is built;
  `.filterbar__sizer` (invisible stand-in of the filled sample line) holds that line's width until `update()`; the mode
  switch mounts before the manifest (it reads it lazily); `.header__mode:empty` / `.header__controls:not(:has(*))` hold the
  header's filled sizes per skin. `e2e/cls.spec.js` keeps CLS < 0.1 at 1366/1100/768/390.
  v1.23.10 (retro skin): `css/fonts.css` adds `'Press Start 2P Fallback'`, `'Silkscreen Fallback'` (400/700) and
  `'VT323 Fallback'`: local 0.6em monospace (Courier New, Liberation Mono, Cousine, Droid Sans Mono) with size-adjust and
  ascent/descent overrides from the woff2 metrics, placed second in `--font-retro-*`. In retro, `filterbarReady()` also
  waits for the three pixel fonts (`document.fonts.load`, at most 1.5 s) and `.filterbar > *` stays hidden while
  `data-fb-pending` is set, so the bar's rows can't rewrap visibly when the fonts land. Change a retro font = recompute
  its fallback numbers. `e2e/cls.spec.js` also runs retro at 1366/1100/900/768/390 with fonts 400 and 1200 ms late.
- Leaderboard sortable headers are `<button class="th-sort">` inside the `th`, which carries `aria-sort`.
- >=1280px: filter-bar children 4+ get `order: 1`, so Copy link + Hide end the first row.
- v1.5.1: the browser decodes team files with `decodeChunked(file, dex, yieldFn)` (500 teams / 5,000 matches per slice; same
  output as `decode`, unit-tested); `data.getDecoded` keeps one in-flight promise per reg. A Web Worker was measured and rejected:
  structured-cloning the decoded teams back costs more main-thread time than parse + decode (M-B 820 ms vs 428 ms in Node).
  `mondayOf` is memoized per date string.
- v1.5.2 (layout): one-card sections fill their grid row (`.section__mount:not(.sb-grid) > .card:only-child`, height 100%).
  VGC >=1100px: trends section + mount are `display: contents`; rows are weekly trend | risers, then speed | regulation shift
  (`order` 1 on speed + shift, 2 on every later section). A display: contents section has no box: `main.js` and
  `ui/secnav.js` also observe its mount/cards (any target intersecting = near view / in band), `secnav.jumpTo` scrolls to its
  first card, and e2e must scroll to a card, not the section. `withChartDefaults` sets `axisLabel.hideOverlap` on every axis.
  Moves: the list spans the row when the Tera card is hidden (VGC) or only holds its empty state (ND). `:where(select)` base style.
- v1.5.3: `withChartDefaults` sets `animation: false` unless a chart sets it (motion budget: a filter click must not move
  every chart; on a 4x-throttled phone, all sections are current after a click in ~4.6 s instead of ~8.1 s). Unit-tested in
  test/ui-helpers.test.js with the crosshair and hideOverlap defaults.
- v1.5.4: Spread explorer (ranked) has a "Stats assume" picker of the top 3 real ranked natures (`.spx-toggle--nature`;
  the source toggle is `.spx-toggle--source`); `rankedSpreadRows(mon, bs, rules, nature?)` applies the pick to every row
  (unknown → most common). No per-row "* Nature" tags: ranked natures are never paired with spreads (not joint).

## v1.7.0: research-grade data ("The Geometry of a Metagame", Vincent Wesley, Vin's Atelier)
- **Player ids** (`scripts/lib/ids.js`): source keys `lt:<username>` (Limitless, lowercased), `lv:<player_id>` (standings.limitlessvgc.com,
  stable across official events: 870/873 repeat players kept one id), `lvx:<event>:<placing>` (event-scoped fallback).
  Team row index 8 = `pid` = HMAC-SHA256(`METALENS_ID_SALT`, key) first 16 hex, index 9 = namespace code. The salt is the
  GitHub secret `METALENS_ID_SALT`; never change it (new salt = new ids). No salt -> pid null + a warning, not a failure.
  Rows are de-duplicated per event by source key, never by display name. Reused rows keep their pid; `--refetch-online`
  rebuilds online events (one-time backfill; workflow_dispatch input `refetch_online` = regulation list like `M-A`, or `all`).
  Limitless allows ~50 requests / 5 min (6.5 s spacing, 3 requests per event), so all of M-A..M-C is ~6.5 h, over the
  300-min build limit: dispatch one regulation per run (~2-2.5 h). The HTTP cache is saved even when the build fails.
- **Matches** `[a, b, result, round, phase, bo, games?]`; result 3 = no result (0 = tie). Official phase: a round is top cut
  when every paired player made top cut; official bo is never published (0). Readers treat 0 and 3 alike ("no winner").
- **New files**: `quality-<REG>.json` (per-event drops, pairing reasons, normalization, file counts; carried over for reused
  events) and `rosters-<REG>.json` (official events: every standings player's species-only team + every pairing; the
  dashboard never loads it). The validator requires both once a teams file has `idVersion`.
- **Pure pipeline modules** (testable; build-data.js runs main() on import): `lib/teams-file.js` (assemble/decode teams
  file, rosters), `lib/quality.js`, `lib/research-export.js` (CSV tables + generated CODEBOOK.md; never reads ranked or
  ladder files). `npm run data` ends by writing `data-export/` (gitignored). `--no-fetch-official` = dev runs only.
- **Releases** (`scripts/release.js`): `build` -> `dist/<v>/` (deterministic), `freeze` (clean tree only) -> commits
  `releases/<v>.json` + annotated tag, `verify` rebuilds from the tag in a worktree and compares SHA-256. Default scope =
  regulations with an `end` that has passed. Zenodo: upload by hand (the GitHub integration would archive ranked data).
- **Archetype rule set** (`ARCHETYPE_RULESET` in lib/archetypes.js): version, dated changes, `fingerprint` of the rules
  region (test/archetype-ruleset.test.js fails on any rule change until version + changes + fingerprint are updated), and
  a `source` per rule: a cited page with quote, or "MetaLens definition (Vin's Atelier)". Never invent a citation.
  Labels are computed at read time, so a rule change relabels every regulation: that is why the version is in the manifest.
- **Country policy** (`scripts/lib/geo-regions.js`, v1.8.1; research plan data-rights rule): country + event + placing can
  re-identify a player from a small country, so a release never carries the sheet's country. `release.js --country drop`
  (default: no column) | `region` (UN M49 regions, Americas split; `suppressed` when < `REGION_MIN_GROUP` (5) lists at the
  event share it). `raw` only for the internal `npm run data` export (data-export/, gitignored); release.js refuses it.
  `RELEASE.json.country` records the policy; `verify` rebuilds with it. The dashboard's country data and section are untouched.
- **v1.8.2 (research decisions 2026-11-24)**: team row index 10 = `dropRound` (+ `events[].dropReported`; online
  rows need one `refetch_online` run). Export: `teams.drop_round`, `events.drop_reported`, `team_members.effective_ability`
  (Mega form's ability for its own-stone holder). Confirmation split (`confirmationSplit`, 30% confirm per regulation by
  SHA-256 of seed:event_id): `freeze` draws a random seed once (or `--split-seed`), `build` defaults to `dry-run:<v>`,
  `verify` reuses the recorded seed; RELEASE.json `confirmationSplit {seed, method, sha256, counts}`. `--aggregates-only`
  (fallback while Limitless permission is pending; no Zenodo upload of row data without written permission, aggregates
  only if no reply by 2027-03-01): events + agg_usage_species/agg_usage_archetype/agg_archetype_matchups + split, no
  pids. RELEASE.json/codebook/README carry `PAPER`, `SOURCES`, `ATTRIBUTION`, `LICENCE` ("pending permission from
  Limitless") and `limitations(onlineShare)` from research-export.js; .zenodo.json has no licence while pending.
  data-v1.0: `--country drop`, rows content (rosters included).
- **v1.8.3 split addendum**: `events.csv outsized_event` = event with >= `OUTSIZED_SHARE` (5%) of its regulation's full lists
  (rule, no ids; in M-A..M-C exactly the two Grand Champions Festival events, 25.4% / 12.8%). Outsized events are always
  explore (owner's call 2026-11-24: with the M-A Festival in the draw, 28-32% is unreachable, 0/20,000 draws). The rest:
  size blocks of 10 per regulation, round(0.3 x block) confirm by SHA-256(seed:draw:event), redrawn until confirm holds
  28-32% of non-outsized decided matches per regulation and overall. RELEASE.json `confirmationSplit` = seed, redraws,
  method, sha256, shares (events, team share, match share non-outsized and all) per regulation + overall.
- **v1.8.4 regulations.csv** (`scripts/lib/regulation-table.js`): per release regulation: dates (regs.js), Showdown format,
  new non-Mega and Mega forms vs the previous regulation. Basis: `REGULATIONS[reg].dexMod` (pokemon-showdown 0.11.11:
  M-A `championsregma` = initial roster, M-B `champions` = diff vs M-A); no mod (M-C) -> data: forms on 5+ M-C lists, < 5
  in M-B and not legal under M-B's mod. RELEASE.json `regulationsSource.pokemonShowdown` records the package version.
  Updating pokemon-showdown changes what `champions` means: set `dexMod` per regulation again after an upgrade.
- **Schema locked for data-v1.0** (owner, 2026-11-24): v1.8.4 tables and columns. No schema change before the freeze.
- Credit all research work to Vincent Wesley (Vin's Atelier): CITATION.cff, .zenodo.json, codebook, README.
- Known: in-game ranked season M7 started before 2026-12-02 (last snapshot 2026-11-27; M8's 2026-12-01), so `regForDate` files it under M-C,
  not M-D (seasons are classified by start date).

## v1.8.0: multi-mode teams (item 8 of the research brief)
- `archetypeSplit(teams, {mode})` / `archetypeMatrix(teams, matches, opponents, {mode})`: mode `'primary'` (default, one
  archetype per team, shares sum to 100%) or `'all'` (`archIds(team, 'all')` = every id in `team.arch`; split pct =
  share of teams matching, sums past 100%; the matrix counts a match once per pair of matched archetypes). Library-level
  callers (scan.js, events, digest, colour order) stay on primary.
- Archetypes section: local toggle "All matches" (default; horizontal bars, table column "Teams matching") / "Primary
  only" (donut). Not in the URL. Trend and heatmap follow it; colours still come from the primary ranking per regulation.
- Archetype chip = team matches the archetype (any position). Filter bar "Mega Stones" (`state.stones`, hidden in Showdown).
  Library cards: every archetype pill (primary filled, others outlined) + "N Mega Stones"; Scanner: "Mega Stones carried".

## v1.12.0: Regulation M-D (2026-12-08)
- M-D window 2026-12-02 to 2027-03-03 (announced). `REGULATIONS['M-D'].additions` = what M-D made legal, taken from
  pokemon-showdown `config/formats.ts`: the "[Gen 9 Champions] VGC 2026 Reg M-C" banlist (24 Pokémon incl. Greninja-Bond,
  12 items incl. Heatranite / Latiasite / Latiosite / Tatsugirinite, Assault Vest, Choice Band / Specs), which M-D lifts. A
  future regulation that adds things gets its own `additions` the same way (cite the source in `source`).
- **Limitless lag**: Limitless had no `M-D` format in M-D's first week; organizers filed M-D events under `M-C` (Limitless
  does not validate lists against the format). `fetchLimitlessOnline(reg)` also lists the previous regulation's format from
  `reg`'s start date and keeps an event only when `rulesEvidence(rows, additions).share >= MIN_RULES_SHARE` (0.5; measured:
  M-D events 85-95%, an M-C-rules event 12%). Kept events record `regEvidence {listedAs, lists, withNew, share, minShare}`
  in `quality-<REG>.json` (not in the teams file: data-v1.0 schema is locked). Events under the threshold are logged and left out.
- **Official events can outlive the ranked window**: limitlessvgc.com's event page names the regulation (official.js checks
  "Regulation Set <reg>"), and Play! events may keep the old rules after the switch (Las Vegas Regional, 2026-12-03, 984
  players, M-C). validate.js only rejects an official event dated before its regulation's start; online events stay date-placed.
- `lib/newcomers.js` (pure; the pipeline imports `rulesEvidence` from it): `makeAdditionOf` / `makeAdditionTest` (base name
  covers formes and Megas: name or name + "-", memoized), `makeItemTest`, `makeListTest`, `newcomerRows`, `newItemRows`. The manifest carries `additions` per regulation (build-data.js;
  validate.js checks it equals regs.js).
- **New this regulation** (`sections/newcomers.js`, `css/v112-newcomers.css`, after the Pokédex; Pokémon-level, `view.monTeams`):
  `available(view)` = the regulation has additions; main.js hides the section + its jump link and skips updates otherwise
  (generic hook for any section that applies to some views only). Tournaments: share of `view.teams` using
  any addition, per-form usage + win % (Wilson) via `atMinN`, items with win % and top holders, "Not on any team in view";
  Ladder: Smogon usage; Ranked: `mon.rank` only (null = "unranked", A-Z), never a %. Row = species / item chip, sprite = drawer.
- Invariants from the M-D switch: `state.js` remembers whether the link named `reg=` (`linkHadReg`) and `setRegs` always
  re-canonicalizes the hash, so a link to the built-in DEFAULT_STATE.reg survives a newer `manifest.current`. main.js
  `render()` falls back from Ladder to Tournaments when a VGC regulation has no ladder month. Pokédex roster evidence =
  every ranked `mons` key (not just `ranking`); `getMovePool` returns a Set. e2e app.spec pins `manifest.current` to M-C.
- Not changed on purpose: the archetype rule set (a Dondozo + Tatsugiri "Commander" archetype would relabel every regulation
  of the research data; owner's call) and `regulation-table.js` (M-D is not in a release until it ends).


## v1.13.0: website-only archetypes (owner, 2026-12-08)
- `lib/site-archetypes.js#SITE_ARCHETYPES` = archetypes for the dashboard only, scoped by `regs` (first: `commander`,
  "Dondozo + Tatsugiri", Dondozo + any Tatsugiri forme, M-D). Owner: "add it for the website and leave it out of the paper".
  They are NOT in `ARCHETYPE_RULESET` (fingerprint unchanged) and `decode()` never applies them, so research-export /
  release.js stay on rule set 1.0. The browser adds them in `main.js#ensureReg` (`applySiteArchetypes` after
  `decodeChunked`); a site archetype comes first (primary) and drops "other". The Scanner passes `reg` to `scanTeam`
  (`siteClassify`). Labels everywhere go through `archetypeLabelOf` / `ALL_ARCHETYPES` (never `ARCHETYPES` in a section).
  `test/site-archetypes.test.js` guards that the export and codebook never contain one.
- v1.13.1: Smogon's doubles chaos files (every VGC regulation, NatDex Doubles) have almost no "Checks and Counters"
  (live, 2026-12-09: 0-4 Pokémon a month; NatDex Doubles 2026-11 0 of 393; National Dex 2026-11 78 of 321). Threats has `available(view)` = some month of the UNFILTERED ladder file
  (`view.ladderAll`, before chips) has counters for >= 12 Pokémon, so it shows for National Dex only (M-C 2026-09 had 4
  stray entries). It starts `hidden` in index.html (section + nav link), like newcomers.
- v1.13.1: `rankedSeason()` prefers the latest season WITH a published ranking over a later one without (only the season
  current at fetch time keeps its ranking; M-C's M8 tail season has none, which made every ranked view A-Z).
  With no ranked season at all (M-A, M-B) it is still the latest.
- v1.13.2: Mega form of a stone holder always comes from `names.js#megaKey` (decode, paste.js, `rankedMegaKey`). Some
  stones map per forme (dex item `megaMap`: Tatsugirinite, Meowsticite, Magearnite); the old `megaOf`-only checks left
  every holder on its base form (M-A 38, M-B 25, M-C 158, M-D 47 teams). Archetype labels were unchanged by the fix
  (checked per team in all four regulations); keys, `megas` and the research export's member keys / effective ability /
  mega_stones_carried change for those teams. `test/mega-forms.test.js` fails on the old code.
- v1.13.3: `names.js#normalizeTerm` corrects typos ONLY for terms the dex does not know (`knownTerm`), in order: the
  stone named after its species (`<species>ite|nite` + same X/Y/Z, or the bare species name when it has one stone), the one
  name it is a 4+ letter prefix of, else the single closest name within 1 edit (ids <= 7) or 2 (longer); ties stay as
  typed. Never for a species id ("ragingbolt") or `TYPO_STOP` ("mega", "As One"). Every correction on committed data was
  reviewed (full list: docs/typo-corrections-2026-12-09.md). `megaBase(key, dex)` = the forme a Mega evolves from (per-forme stones
  exact); use it, never `megaOf` or dex `base`, to go from a Mega key back to its sheet / ranked / Smogon name.
  `formeByAbility` (decode): plain "Meowstic" + Competitive -> Meowstic-F (an ability only the -F forme has).
  These change research-export values for the affected rows (keys, megas, 14 archetype labels: real Snow / Sun / Big Six
  teams hidden by a misspelled stone or ability); the rule set and schema are unchanged.
- v1.13.4: ladder files carry `"version": 2` (`LADDER_VERSION`, scripts/sources/ladder.js): `moves` and `teammates` are
  shares of the Pokémon's sets (Smogon counts 4 move slots and up to 5 teammates a set; v1 divided by the table sum, ~4x
  too low). `npm run data` refetches a file of another version whole; validate.js rejects v1 data. Moves & Tera reads
  tournament sheets (`moves-field.js#sheetMoves`, `view.monTeams`, rows add a move chip) when a VGC Source is
  Tournaments, the Smogon ladder for Ladder and Showdown, and says "not available" under Ranked.

## v1.14.0: Teambuilder (header tab, 2026-12-12)
- Header mode switch has a third button, **Teambuilder** (`state.tool = 'teambuilder'`, in the hash as `tool=`; `ENUMS.tool`;
  cleared in Showdown regs). `<html data-tool>` hides the sticky bar, stale notice and every dashboard section except
  `.tool` sections and Credits (`css/teambuilder.css`). `main.js#syncTool` lazy-imports `js/tools/<id>.js` and mounts it once
  into `[data-tool-section] .tool__mount`. A tool module = `export default { id, mount(el, ctx) }`.
- Data: `public/data/teambuilder.json` (SCHEMA.md) = legal pools per format, from Pokémon Showdown's data files (MIT) at a
  pinned commit, parsed by `scripts/build-teambuilder.js` + `scripts/lib/ts-data.js` (no Showdown code runs). Formats: VGC
  2026 Reg M-D (default), BSS Reg M-D, VGC 2026 Reg M-C. Rebuild by hand with a new commit; record it in THIRD_PARTY_NOTICES.
- Logic in `lib/teambuilder.js` (pure, tested): legal species / moves / items / abilities per format, Mega preview
  (`megaOfSet`), filters (`filterPool`: type, learns all of, ability, staples, weak to, resists, base stat min / max),
  `checkSet` / `checkTeam` (Showdown wording), Showdown text export / import (Stat Points on the `EVs:` line; an EV spread with
  any value > 32 is dropped whole with a warning; never guesses a name), `setUsage` / `popularSet` from MetaLens sheets.
- UI `js/tools/teambuilder.js`: teams (max 6) and boxes, saved only in localStorage `metalens.teambuilder.v1`; usage % beside
  every Pokémon, item, ability and move = share of the format's regulation tournament sheets; "Details" opens the existing
  deep-dive drawer (`ctx.openDetails(name, reg)`). New slots start on the most-used ability. Sheets have no Stat Points or
  natures, so "Fill popular set" leaves those to the user and says so.

## v1.15.0: Draft tab (header tool, 2026-12-12)
- Fourth header button **Draft** (`state.tool = 'draft'`), `js/tools/draft.js` + `css/draft.css`, logic in `lib/draft.js` (pure, tested in
  `test/draft.test.js`). Reg M-D only. League preset `public/data/draft-league.json` (Vin's league sheet: 365 entries, 1-20 points,
  budget 95, roster 10; SCHEMA.md). Entries resolve to Showdown data by fixed rules: exact name, "Mega X [Y]" -> `X-Mega[-Y]`,
  per-forme Megas (Mega Tatsugiri / Mega Meowstic = any forme's Mega), `LEAGUE_ALIASES` (Tauros-Aqua/-Blaze/-Paldea). Never fuzzy:
  unmatched names are listed in the UI. Mega entries carry the Mega's types / stats / ability for all analysis.
- League rules: one variant per base species per player (`group` = data `base` || name; "Blocked for you" + reason, also for plans
  and giving to others); a Mega entry holds its stone, a base entry can't (Teambuilder sets get `lock` / `ban`, item list narrowed,
  `checkSet` warns). Budget planner: max next pick = left - (slotsLeft - 1).
- Board in localStorage `metalens.draft.v1` (players, me, picks, history, plans). Share = `?board=<base64url JSON>` read-only snapshot,
  validated by `decodeBoard` (unknown entries dropped). "Send to Teambuilder" writes a box into `metalens.teambuilder.v1` and the
  Teambuilder re-reads its library on `show()`.
- Synergy (`SYNERGY_RULES`): weather / terrain setters by ability only; abusers by ability or signature move; Trick Room / Tailwind
  by base stats; setup support (Intimidate, Follow Me, Rage Powder, Fake Out) -> setup movers with base Atk or SpA 100+. Reasons quote
  the data's ability / move text. Partners = real co-usage by display key `k` from Reg M-D sheets.
- v1.16.0 extras: `draftSet(ix, entry, f, teams)` = the one way to turn an entry into a Teambuilder set (league item rules +
  most common ability / moves / item from sheets of the entry's own display keys via `entrySetUsage`; a base entry never gets a
  banned stone; no Stat Points / natures). `showdownText`, `rosterText` (Copy buttons on My team and each Board card),
  `bestAvailable` (My team, open to you by `statusOf`, usage first), Board "Scout" dialog reuses the type / speed / gaps renderers.
- v1.17.0 draft tools (state fields `wishlist`, `notes`, `order` in `metalens.draft.v1`, still v 1: `loadState` merges defaults):
  wishlist + `wishNext` (first entry with `statusOf` open) marked Next in pool / Wishlist tab / bar; compare dialog from
  `compareRows` (up to 4, selection not saved); notes `{text, tags}` per entry (`parseTags`, `allTags`, `noteMatches`; tag
  filter + search); draft order from `draftOrder(players, roster, snake)`, current pick = picks on the board + `order.offset`.
  "Bargains (a guide)" = usage / points. Pure helpers in lib/draft.js, tested in test/draft.test.js.
- v1.18.0 draft day: `budgetOf().maxNext` = left minus `fillCost` (cheapest entries still open to that player for the other
  slots; falls back to 1 a slot only when the pool can't fill them), `statusOf` uses the same with the entry left out.
  **Changed in v1.23.2 (Vin's bug report, 2026-12-14):** `maxNext` = left - (slotsLeft - 1) is the only hard limit; the
  `fillCost` forecast is `safeNext` and an open entry that breaks it carries `statusOf().warn` (pick allowed with a warning
  toast and a "Tight" flag; `bestAvailable` / `wishNext` skip warned entries). A forecast must never block a real pick;
  `over` = picks past the roster size. Backup file = `backupOf` / `readBackup` (kind `metalens-draft-backup`, v 1; validated
  like decodeBoard, unknowns dropped and counted, history not kept). Coverage: `superEffective` / `hitsType` / `answers`
  (move type vs defender types, damaging moves with bp > 0 only, only-ability immunities; sheet moves named first via
  `entrySetUsage`). `fixUsageKeys(ix, f, teams)` remaps sheets naming a species that isn't legal, holding a stone with a
  single user of that base (Floette + Floettite -> Floette-Mega). Team card = `teamCardData` + `tools/draft-card.js`
  (canvas, text only: sprites are never copied into a file).
- v1.18.1: count wording goes through `lib/plural.js#plural(n, one, many?)` ("1 plan", "2 plans"). `ui/sprites.js` retries a
  failed remote sprite once after `RETRY_MS` (3 s) before the next fallback (the sprite host drops requests at times).
- v1.19.0 one tool: Draft is a mode of the Teambuilder (header Draft button and `tools/draft.js` gone; `#tool=draft` lands in
  the Teambuilder with draft on). `tools/tb-draft.js#createDraft(ctx, host)` adds the strip (code, You are, Undo, Board ⋯,
  points left / picked / max next / on the clock, one-line tip with Got it), Pick ▾ / "Name ▾" row menus (`ui/menu.js`; Unpick
  sits first in the picked menu), confirms (`ui/confirm.js`, Cancel focused) and the My picks / Board / Plans / Wishlist tabs.
  List = `lib/pokelist.js` + `ui/chipsearch.js` (suggestions become filter tags, Backspace removes the last); container query
  `pl` switches rows to aligned sortable columns at 720px (draft rows use tighter minimums so they fit beside Pick).
  League codes: `public/data/league-templates.json` (only a PBKDF2 hash of each code, `findTemplate` is async, case-insensitive; boards keep `league.id`, never the code) -> `boardFromTemplate`. Saving:
  `lib/persist.js` + `ui/page-leave.js` (flush on pagehide / hidden; UI state too); each saver's first working write calls
  `askToKeep` (navigator.storage.persist, at most once per 30 days, noted in `metalens.persist.v1`, shows nothing; v1.23.11). Loading (v1.23.12): `sortDocs` parks Teambuilder docs in an unknown format or not shaped like a saved team; `migrateDraft` skips non-object players/plans; `test/saved-history.test.js` holds a draft save from each release shape (add one when the save shape changes). In draft mode the bar hides the team fields
  (`tb-bar--slim`) and the list loses its usage subtitle, so the list starts high on a phone. Phone toasts sit bottom-left and
  stop 150px short of the right edge so they never cover Pick.

- v1.23.20: pasted names go through `lib/formes.js#baseOfForme` (looks, same-stat and battle-only formes -> the Pokémon you build; a new one is a line there) and pasted text through `paste.js#splitSets` (hard spaces, bullets, double-spaced text). Lookups in dex or name maps by typed text use `Object.hasOwn`. Undo steps from a save are checked by `draft.js#soundStep`.
- v1.23.17: `css/contrast-themes.css` (loaded last) is the only place for Windows contrast themes (`forced-colors`): a new chosen state, bar, switch or legend swatch that is only a background needs a line there (`e2e/contrast-themes.spec.js` compares each chosen button with its neighbour). The Teambuilder's list shows columns from a 760 px container (its minimum widths plus the buttons need 754).
- v1.23.15: `lib/paste.js` `splitSets(text, known)` + `parseHeader(line)` are the one way to cut Showdown text into sets (Teambuilder import and Scanner): blank lines, or a line that starts another Pokémon. `parseReplay` follows `|replace|` (Illusion). A failed Showdown request is never cached (`lookupShowdownUser`) and never read as "no replays". `e2e/phone.spec.js` audits every Teambuilder / draft tab at 375 px.
- v1.24.0 (speed on phones): everything the first screen needs is asked for at once. `prefs-init.js` starts manifest + dex (+ the
  Teambuilder's data on a tool link) in `window.__metalensEarly`, which `data.js#fetchJSON` uses once; index.html carries a generated
  `modulepreload` list (`npm run preload-list` after adding / moving a module main.js needs at start; `test/modulepreload.test.js`
  fails when it is stale); main.js starts lib, all sections and the regulation's files in parallel and still mounts in page order.
  Under a tool the dashboard is mounted but not drawn (`toolOpen()`): no idle catch-up, no previous regulation unless a deep dive asks.
  The snapshot card (title, hint, an invisible source line) is static in index.html and filled in, not rebuilt.
- v1.23.14: `writeLib` (tools/teambuilder.js) is the one write of `metalens.teambuilder.v1`; it compares the saved text with `seen` and, when another
  tab saved meanwhile, merges with `lib/persist.js#mergeDocs` first. Never write the library without it. The draft board stays last write wins, but
  re-reads the save on `pageshow` with `persisted` (Back / Forward cache pages hear no `storage` events).
- v1.20.0 (owner, 2026-12-12): the draft board is locked until a league code is entered: `draft.on` needs `st.league`
  While locked, `draft.renderJoin` fills a "Join a draft league" card (`.dr-join`, first in the tool) with the same code form as the dialog (`codeForm`); the Draft board button shows only once a league is unlocked. Never show or hint at a real code. >=900px: list left, panel right (grid-row 1, Showdown-style).
  (set only by a valid code), `enable()` opens the code dialog when locked, no custom-board path, and a `?board=` share
  link stays hidden until this browser has the code. In draft mode the team bar shows only on the Team tab
  (`bar.hidden`); the strip is the one header (league pill, "You: name" button, Undo, More ⋯ grouped menu; stats in
  three columns). Tab "Board" is labelled "All teams" (id stays `board`). Draft order = `board.players` order, edited in
  `openOrder()` (drag handle with pointer events + up / down, one history entry per dialog). No usage % column in the
  Pokémon list (owner); the Usage sort stays. BST is `--warn` gold, bold.

Before a session ends, update `docs/prompts/next-session.md`. Both of Vin's Claude accounts start from it, and his project tracker is synced from it each day. Keep a `## Status` section at the top of that file with these five lines, current and short:

- Status: one of Next, Planning, Building, In review, Shipped, Paused
- Updated: the date (YYYY-MM-DD)
- This session: what changed
- Next step: the single next thing to do
- Waiting on Vin: anything only Vin can do, or "nothing"

At the end of every session, before reporting, update this project's row in its source tab of Vin's Projects (Focus Projects, Autopilot Projects or IRL & Robotics): status, next step, open PRs and progress toward Done when. Never edit the Now or Shipped & Upkeep tabs.

Commit it with the session's work. Skip this only when the session changed nothing.

## Done when

The site stays live with usage, teammates and ladder data refreshed weekly for the current regulation.

Teambuilder finish line (Vin, 2026-12-12: "set a realistic goal ... and after we reach that then you work on smth else"). Met as of v1.23.1:
1. Import and export Showdown team text (Teams menu; Copy as Showdown text).
2. Stat Points (Champions' EVs; there are no IVs in Champions) set per stat with a remaining-points count ("N of 66 left").
3. A team that breaks the format's rules shows a clear warning ("N problems" on the team card, with the list).
4. Everything works at phone width, and saved progress (`metalens.teambuilder.v1`, `metalens.draft.v1`) is never changed or dropped by an update.
Nothing more is planned for the Teambuilder (type coverage, keyboard editing etc. are out of scope). The draft board stays as it is until after Sun 13 Dec 2026.

Once this is met, the project is finished: don't add features or polish, only fix real bugs.

## Safety and quality (every session)

Vin's first priority is that this project never gets him into security or legal trouble. Quality comes next. Take the time and add the free tools you need; ask before anything that costs money.

- **Secrets:** never commit keys, tokens, passwords or personal data. Use environment variables or Worker secrets, keep `.env*` and `.dev.vars` in `.gitignore`, and give `.env.example` names only. If a secret was ever committed, treat it as leaked: flag it for rotation, don't just delete the line.
- **Licences:** before adding any dependency, font, image, icon, sound, model, dataset or API, check its licence allows this use (including commercial use and redistribution in a public repo). Record what you add and its licence in `THIRD_PARTY_NOTICES.md`. Never copy code from somewhere without a compatible licence.
- **API and data terms:** read and follow each service's terms of use: rate limits, caching limits, required attribution, and whether public or commercial use is allowed. No scraping a site whose terms or robots.txt forbid it. Keep API keys server-side, and put rate limits and an origin allow-list on any proxy or Worker so it can't be abused or run up costs.
- **Personal data:** collect none unless the feature needs it, keep it on the user's device where possible, and add a short privacy note (what is collected, where it goes, how to delete it) to any app or extension that handles user data. Keep Singapore's PDPA in mind; browser extensions also need a privacy policy for store listings.
- **Trademarks and copyright:** don't use other companies' logos, names, characters, art or music unless clearly allowed. Fan projects carry a "not affiliated with or endorsed by" disclaimer and use no official assets.
- **Dependencies and CI:** prefer small, well-maintained, widely used packages; keep them patched (`npm audit`, `cargo audit`, Dependabot). Pin GitHub Actions to commit SHAs with least-privilege `permissions:` and never use `pull_request_target`. Extensions request the narrowest permissions that work.
- **Git identity:** commit and push only as `vincentwesley <221810966+vincentwesley@users.noreply.github.com>`, never as Claude or any other name. In a fresh environment, pass it on each commit (`git -c user.name=vincentwesley -c user.email=221810966+vincentwesley@users.noreply.github.com commit ...`) or set it in the repo before the first commit, and check `git log -1 --format="%an <%ae>"` before pushing. CI rejects any other identity.
- **When unsure:** don't guess on anything risky. Add it to `docs/next-session.md` under "Waiting on Vin" with what could go wrong and what you recommend, and carry on with the safe parts.
- **Design:** the shared palette, fonts and starter styles (`vincentwesley/house`) are a reference, not a rule. Adapt or drop fonts, colours and layout when another choice serves this project better; keep accessibility (contrast, reduced motion, keyboard use) either way.
