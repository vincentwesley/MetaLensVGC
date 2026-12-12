# Third-party notices

MetaLens VGC code is MIT-licensed (`LICENSE`). Everything below belongs to its respective owners.

## Software
| Component | Licence | Use |
|---|---|---|
| [Apache ECharts](https://echarts.apache.org/) 5 (`public/vendor/echarts.min.js`, licence in `public/vendor/echarts.LICENSE`) | Apache-2.0 | Charts (vendored) |
| [pokemon-showdown](https://www.npmjs.com/package/pokemon-showdown) (dev dependency) | MIT | Dex data at build time (types, base stats, abilities, moves, learnsets) |
| [Pokémon Showdown](https://github.com/smogon/pokemon-showdown) data files (`data/pokedex.ts`, `learnsets.ts`, `moves.ts`, `items.ts`, `abilities.ts`, `mods/champions/*`, `config/formats.ts`, `data/rulesets.ts`, `data/natures.ts`) at commit `24c80eefdadc02bbcac1d3a3e69c9f89dad244f7` (2026-12-10) | MIT (Copyright (c) 2011-2026 Guangcong Luo and other contributors) | Teambuilder legal pools: species, base stats, types, abilities, learnsets, move and item data and text, format rules. Parsed as data by `scripts/build-teambuilder.js` into `public/data/teambuilder.json`; Showdown code is never run or shipped |
| [Playwright](https://playwright.dev/) (dev dependency) | Apache-2.0 | End-to-end tests |
| [@axe-core/playwright](https://www.npmjs.com/package/@axe-core/playwright) (dev dependency) | MPL-2.0 | Accessibility checks in e2e |

## Fonts (self-hosted, public/fonts/)
Press Start 2P, Silkscreen, VT323, JetBrains Mono, Inter, Newsreader, Nunito: all SIL Open Font License 1.1, Latin subset woff2 from [Fontsource](https://fontsource.org) 5.3.0. Each family folder carries its OFL.txt; the fonts are not sold on their own.

## Data
| Source | Used for |
|---|---|
| [Limitless Play](https://play.limitlesstcg.com) and [Limitless VGC](https://limitlessvgc.com) | Public tournament results, team lists, player names and countries |
| [Smogon usage stats](https://www.smogon.com/stats) | Ladder usage, items, moves, spreads |
| [Pokémon Champions Battle Data](https://championsbattledata.com/) | In-game ranked ladder data, used under its [API rules](https://championsbattledata.com/api-rules/) |

## Pokémon names, characters and sprites
Pokémon and its characters and sprites are trademarks and copyrighted works of Nintendo, Game Freak,
Creatures Inc. and The Pokémon Company. Sprites are hot-linked from Pokémon Showdown's sprite server
(the Showdown project does not own them) and are not stored in this repository. This is an unofficial,
non-commercial fan project and is not affiliated with any of them.

## Other
`public/img/creator.webp`: the repository owner's own character art.
