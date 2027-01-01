// Update log, newest first. Shown by ui/changelog-dialog.js; VERSION must equal package.json "version" (test/changelog.test.js).
export const CHANGELOG = [
  {
    version: '1.24.1', date: '2027-01-02', title: 'A proper card when the link is shared',
    notes: [
      { tag: 'FIX', text: 'Sharing a link to MetaLens VGC on LinkedIn, X or in a chat showed no picture and no description. It now shows a card with the name, what the site does and a picture.' },
    ],
  },
  {
    version: '1.24.0', date: '2026-12-30', title: 'Faster on phones',
    notes: [
      { tag: 'NEW', text: 'On a slow phone, the first card can be read after about a second instead of eight. The page now asks for everything it needs at once instead of one piece after the other.' },
      { tag: 'NEW', text: 'A link straight to the Teambuilder opens the Teambuilder first. The dashboard behind it is built only when you go there.' },
      { tag: 'FIX', text: 'The Teambuilder link made the page jump on phones while it loaded, and so did a link to the in-game ranked view.' },
      { tag: 'FIX', text: 'On an iPhone, tapping a search box or a field zoomed the whole page in and left it there. It stays put now.' },
      { tag: 'NEW', text: 'On iPhone, iPad and Safari the Teambuilder and the draft board now warn you that the browser deletes saved teams after 7 days without a visit (Apple\u2019s rule), with a one-tap copy or backup. Sites opened from the Home Screen don\u2019t have this.' },
      { tag: 'FIX', text: 'The note that says the data is over 10 days old takes one line on a phone, so the page no longer jumps down for it.' },
      { tag: 'FIX', text: 'On a phone held sideways, the filters and jump links covered nearly the whole dashboard. They start folded there, and only the header stays while you scroll.' },
      { tag: 'FIX', text: 'The source links under Data & methodology are easier to tap, and the first column of New this regulation has a name for screen readers.' },
      { tag: 'FIX', text: 'Tapping Pick or \u22ef right after scrolling could open the menu and close it again at once.' },
    ],
  },
  {
    version: '1.23.20', date: '2026-12-30', title: 'More pasted teams arrive whole',
    notes: [
      { tag: 'FIX', text: 'Teambuilder and Team Scanner: text with an empty line after every line, or copied from a web page or a list with dots, lost its abilities, moves or whole Pok\u00e9mon. It now reads like any other team.' },
      { tag: 'FIX', text: 'Pok\u00e9mon that Showdown names by their look (Florges-Blue, Vivillon-Garden, Alcremie-Ruby-Cream) or by a battle forme (Palafin-Hero) were left out as not legal. They now arrive as the Pok\u00e9mon they are.' },
      { tag: 'FIX', text: 'Team Scanner: names in small letters or with other punctuation (\u201cincineroar\u201d, \u201cWash Rotom\u201d) are no longer \u201cUnknown species\u201d.' },
      { tag: 'FIX', text: 'Teambuilder: boxes and best-of-3 teams in a Showdown backup keep their format, and a small box stays a box.' },
      { tag: 'FIX', text: 'A shared link that a chat cut short keeps the filters that can still be read, and a damaged undo step can no longer replace your draft board.' },
    ],
  },
  {
    version: '1.23.19', date: '2026-12-29', title: 'Skipping to the content with the keyboard',
    notes: [
      { tag: 'FIX', text: 'The first Tab stop, \u201cSkip to main content\u201d, stayed invisible while it had the focus, so pressing Tab seemed to do nothing. It now shows in the corner.' },
      { tag: 'FIX', text: 'Following that link reset every filter and the regulation to the defaults and left you at the top of the page. It now moves you to the content and keeps your view as it was.' },
    ],
  },
  {
    version: '1.23.18', date: '2026-12-28', title: 'Saved again when there is room',
    notes: [
      { tag: 'FIX', text: 'Teambuilder and draft board: when the browser was full and a save failed, closing the page later did not try again, even if there was room by then, so the last changes were lost. Closing or leaving the page now tries that save again, and a team or board changed in another tab no longer replaces changes here that could not be saved yet.' },
    ],
  },
  {
    version: '1.23.17', date: '2026-12-27', title: 'Windows contrast themes, and a covered button',
    notes: [
      { tag: 'FIX', text: 'With a Windows contrast theme on, nothing showed which filter, tab or switch was chosen, and every bar looked empty. Chosen buttons now use your theme\u2019s own highlight colour, and bars and switches can be read.' },
      { tag: 'FIX', text: 'Teambuilder: at some window widths (around 1200 pixels) the BST number sat on top of the + button. The list now changes to its stacked rows a little earlier.' },
    ],
  },
  {
    version: '1.23.16', date: '2026-12-25', title: 'The logo resizes in Firefox too',
    notes: [
      { tag: 'FIX', text: 'In Firefox, dragging the Vin\u2019s Atelier logo at the bottom of the page started a link drag instead of resizing the logo. It now resizes as it does in other browsers; a click still opens the link.' },
    ],
  },
  {
    version: '1.23.15', date: '2026-12-24', title: 'Pasted teams arrive whole',
    notes: [
      { tag: 'FIX', text: 'Pasting a team without blank lines between the Pok\u00e9mon (as some chat apps do) used to keep only the first one, without a word. Every Pok\u00e9mon now arrives, in the Teambuilder and in the Team Scanner. Pok\u00e9mon above the first === header === of a backup are no longer left out, and the import notes name any line that couldn\u2019t be read.' },
      { tag: 'FIX', text: 'The Team Scanner reads the right Pok\u00e9mon when its nickname has brackets or an @ in it, and no longer counts a Showdown backup header as a Pok\u00e9mon.' },
      { tag: 'FIX', text: 'Players & replays: when Pok\u00e9mon Showdown couldn\u2019t be reached, the page said the player had no public replays. It now says so and has a Try again button, and looking the player up again really asks again.' },
      { tag: 'FIX', text: 'Replay stats: a Zoroark in disguise now counts as Zoroark, not as the Pok\u00e9mon it looked like.' },
      { tag: 'FIX', text: 'On phones, the draft board shows your whole name button, and Pok\u00e9mon names are easier to tap.' },
    ],
  },
  {
    version: '1.23.14', date: '2026-12-24', title: 'Teams made in another tab are never written over',
    notes: [
      { tag: 'FIX', text: 'If you came back to the Teambuilder with your browser\u2019s Back button after making teams in another tab, the page still had its old list and could save it over the new teams. It now reads what\u2019s saved when you come back, and puts both lists together before it saves. A team changed in both tabs is kept twice, the second one named \u201c(other tab)\u201d.' },
      { tag: 'FIX', text: 'The draft board also reads the saved picks again when you come back with the Back button, so your next pick no longer drops picks made in another tab.' },
    ],
  },
  {
    version: '1.23.13', date: '2026-12-23', title: 'Undo always takes back the change it names',
    notes: [
      { tag: 'FIX', text: 'On the draft board, with two pick messages on screen, pressing Undo on the older one took back the newer pick instead. Each message\u2019s Undo now takes back only the change it names. If the board has changed since, it says so and changes nothing; the Undo button by the board still steps back one change at a time.' },
      { tag: 'FIX', text: 'Importing a team that lists a move twice now keeps it once instead of filling two of the four move slots with it, and a fifth move is named in the import notes instead of being left out without a word.' },
      { tag: 'FIX', text: 'A damaged or hand-made share link can no longer put picks on the board that belong to nobody.' },
    ],
  },
  {
    version: '1.23.12', date: '2026-12-23', title: 'A damaged save no longer stops the Teambuilder or draft board opening',
    notes: [
      { tag: 'FIX', text: 'If a saved draft board had an empty player or plan entry in it (for example after a save was cut off half way), the draft board failed to open. The empty entry is now skipped and everything else on the board opens as before.' },
      { tag: 'FIX', text: 'A saved team that isn\u2019t shaped the way the Teambuilder expects no longer stops the Teambuilder opening. It is kept in your browser\u2019s save, untouched, the same way as a team from a format this version doesn\u2019t offer, and your other teams open as normal.' },
    ],
  },
  {
    version: '1.23.11', date: '2026-12-21', title: 'Your saved teams are kept safer',
    notes: [
      { tag: 'IMPROVED', text: 'The first time the Teambuilder or the draft board saves, MetaLens asks your browser to keep this site\u2019s saved data, so it isn\u2019t cleared when your device runs low on space. Most browsers decide this on their own; Firefox may ask you. Nothing changes if the browser says no, and it asks again at most once a month.' },
    ],
  },
  {
    version: '1.23.10', date: '2026-12-21', title: 'Retro look: the page no longer jumps while its fonts load',
    notes: [
      { tag: 'FIX', text: 'With the Retro look, the page jumped down (and the filter rows rearranged) when the pixel fonts finished loading, because the plain stand-in font shown until then is much narrower. The stand-in is now sized like the pixel fonts, and the filters and everything below them wait a moment (never more than one and a half seconds) for the fonts, so the page stays still.' },
    ],
  },
  {
    version: '1.23.8', date: '2026-12-21', title: 'The page no longer jumps while it loads',
    notes: [
      { tag: 'FIX', text: 'On wider screens the page below the filters jumped down once the data arrived, because the filter bar grew to its full height a moment after the page appeared. The bar now reaches its final size before anything below it shows, so the page stays still while it loads.' },
      { tag: 'FIX', text: 'On phones the header no longer grows to a second row a moment after the page appears: the space for the VGC | Showdown | Teambuilder switch, the clock and the settings button is kept from the start.' },
    ],
  },
  {
    version: '1.23.7', date: '2026-12-19', title: 'Teambuilder list reads well with a screen reader',
    notes: [
      { tag: 'FIX', text: 'The Teambuilder\u2019s Pok\u00e9mon list now tells screen readers which column it is sorted by and in which direction, on the sort button itself, and its section dividers and Show all button no longer break the list for them. Nothing changes on screen.' },
    ],
  },
  {
    version: '1.23.6', date: '2026-12-19', title: 'Rows stay still when sprites are slow',
    notes: [
      { tag: 'FIX', text: 'When the Showdown sprite server misses a Pok\u00e9mon picture, its placeholder shows at once and the real sprite swaps in if a quiet retry a few seconds later works. Before, the missing picture showed as the Pok\u00e9mon\u2019s name for those seconds, a different width per name, so leaderboard rows jumped around.' },
      { tag: 'IMPROVED', text: 'The page\u2019s security rules now also block plugins and form posts, which the site never uses.' },
    ],
  },
  {
    version: '1.23.5', date: '2026-12-18', title: 'Undoing a restore brings everything back',
    notes: [
      { tag: 'FIX', text: 'Undo after Restore from file now brings back the draft board\u2019s plans, wishlist, notes and draft order as well as its players and picks. Before, Undo only brought back the board, so the plans and notes the restore replaced were gone.' },
      { tag: 'FIX', text: 'When this browser can\u2019t save (storage full or blocked), the message now stays up for 20 seconds instead of 4, says your changes are only on the page until you close it, and the draft board\u2019s message has a Download backup button.' },
      { tag: 'NEW', text: 'A warning when this browser\u2019s storage for MetaLens is almost full, before saving stops working, with a way to keep a copy of your teams or draft board.' },
    ],
  },
  {
    version: '1.23.4', date: '2026-12-18', title: 'Pasted picks follow the points budget',
    notes: [
      { tag: 'FIX', text: 'Paste a list of picks now checks each name the same way a single Pick does: the points you can still spend, a full roster and legality. Before, a long list could take a player over their budget. Names it can\u2019t mark are listed with the reason.' },
      { tag: 'FIX', text: 'Moving a pick to another player checks their budget and roster too, not only the one-variant rule.' },
    ],
  },
  {
    version: '1.23.3', date: '2026-12-15', title: 'Saved work is never written over',
    notes: [
      { tag: 'FIX', text: 'If your saved teams or draft board ever can\u2019t be read (a damaged save, or one made by a newer version), a copy is now kept in this browser before anything new is saved, and a message says so. Before, the Teambuilder or the draft board started empty and the empty one could replace the old save.' },
      { tag: 'FIX', text: 'Two tabs open on the draft board: a change you just made in one tab is no longer replaced by the other tab\u2019s older version before it saves.' },
      { tag: 'FIX', text: 'Chart tooltips and the Compare table show names as plain text, and a CSV export opens safely in Excel or Sheets even when a player name starts with = + - or @.' },
    ],
  },
  {
    version: '1.23.2', date: '2026-12-14', title: 'Draft budget and type chart fixes',
    notes: [
      { tag: 'FIX', text: 'Late in a draft you can pick anything that leaves 1 point for each of your other slots. Before, the most you could spend also saved points for the cheapest Pok\u00e9mon still open, so with 6 points and 2 slots left and no 1- or 2-pointers open it refused anything over 3. That case now shows a warning instead of blocking the pick, and Best available and the wishlist still suggest only picks that fill your roster.' },
      { tag: 'FIX', text: 'Type chart: Fighting is not very effective against Psychic and super effective against Normal. Metagross no longer shows a Fighting weakness, and every weakness, resistance and coverage view uses the corrected chart.' },
    ],
  },
  {
    version: '1.23.1', date: '2026-12-12', title: 'Teambuilder links open cleanly',
    notes: [
      { tag: 'IMPROVED', text: 'A link straight to the Teambuilder now shows "Loading the Teambuilder…" right away, instead of a page with only the Credits card while the data loads.' },
    ],
  },
  {
    version: '1.23.0', date: '2026-12-12', title: 'Stat bars and quick natures in the Teambuilder',
    notes: [
      { tag: 'NEW', text: 'Each stat in the Stat Points box has a coloured bar, like Pok\u00e9mon Showdown\'s: longer and greener for a higher Lv 50 stat, so a spread reads at a glance.' },
      { tag: 'NEW', text: 'Type + or \u2212 after a Stat Points number, like 32+ on Speed, to set the nature from that stat, as on Showdown. The Nature list still works too.' },
    ],
  },
  {
    version: '1.22.1', date: '2026-12-12', title: 'Old draft boards keep the code private',
    notes: [
      { tag: 'FIX', text: 'A draft board saved by an earlier version no longer shows the league code in its header: it reads "League draft" and stays unlocked. Typing the code again keeps every pick.' },
    ],
  },
  {
    version: '1.22.0', date: '2026-12-12', title: 'Saved progress is kept safe',
    notes: [
      { tag: 'IMPROVED', text: 'The league code is no longer stored in the site\'s files: only a scrambled check of it is, so the code can\'t be read from them. The same code still opens the board, in any capitals.' },
      { tag: 'IMPROVED', text: 'Updates never drop saved progress: picks, plans, wishes and notes for a Pok\u00e9mon a new league list doesn\'t know, and teams in a format the Teambuilder no longer offers, are kept in this browser and come back when they return.' },
    ],
  },
  {
    version: '1.21.0', date: '2026-12-12', title: 'Picks with pictures, names open details',
    notes: [
      { tag: 'NEW', text: 'Each player\'s box on the draft board shows every pick with its picture and typing.' },
      { tag: 'NEW', text: 'Tap a Pokémon\'s name in the draft list, a player\'s box, the wishlist or Compare to open its details.' },
      { tag: 'NEW', text: 'Your picks stay in view as a row of small pictures above All teams, Plans and Wishlist.' },
      { tag: 'NEW', text: 'Details list the full movepool (every move it can learn, with its type) under the most-used moves.' },
    ],
  },
  {
    version: '1.20.1', date: '2026-12-12', title: 'League code stays private',
    notes: [
      { tag: 'FIX', text: 'The league code no longer shows anywhere on the page: the draft header reads "League draft", and an older update note no longer names the code.' },
    ],
  },
  {
    version: '1.20.0', date: '2026-12-12', title: 'Draft board behind the league code, clearer controls',
    notes: [
      { tag: 'IMPROVED', text: 'The draft board stays locked until a league code is entered (any capitals). No board, players or options show before that, also from old draft links, share links or a board saved by an earlier version. A wrong code says so plainly.' },
      { tag: 'NEW', text: 'A "Join a draft league" box sits at the top of the Teambuilder until a code is entered: type the code your league gave you and press Join.' },
      { tag: 'IMPROVED', text: 'On wider screens the Pok\u00e9mon list is on the left and the team, editor and draft panels on the right, like Pok\u00e9mon Showdown\'s teambuilder.' },
      { tag: 'IMPROVED', text: 'One header for the draft: the league, a "You: name" button, Undo and More. Your points left, picks and most you can spend next sit under it in three columns. The More menu is grouped (Your league, Save and share, Other), and the Board tab is now called All teams.' },
      { tag: 'NEW', text: 'Draft order: drag a player by the handle or tap the up and down arrows (More \u22ef \u2192 Draft order, or Change the order in All teams). One Undo puts the old order back.' },
      { tag: 'IMPROVED', text: 'The Teambuilder no longer shows usage %: not in the Pok\u00e9mon list, the ability choices, or the item and move lists. They are still sorted most used first, and the Usage sort stays. BST stands out in gold.' },
    ],
  },
  {
    version: '1.19.0', date: '2026-12-12', title: 'One Teambuilder, with a draft board',
    notes: [
      { tag: 'NEW', text: 'Teambuilder and Draft are one tool. The Pok\u00e9mon list works like Pok\u00e9mon Showdown\'s: one row per Pok\u00e9mon with sprite, types, abilities (hidden ability in its own column), base stats and BST, sortable by any column header, grouped by usage tier.' },
      { tag: 'NEW', text: 'Search bar with filter suggestions: type part of a type, move, ability or Pok\u00e9mon and pick a suggestion to add it as a filter tag. Backspace in the empty search removes the last tag (the VGC Pok\u00e9dex search does the same now).' },
      { tag: 'NEW', text: 'Draft board mode: enter your league\'s code to load the league list (95 points, 10 picks, Reg M-D) with all 14 players. Adds a Points column, sort by Points, Usage or A to Z, and My picks, Board, Plans and Wishlist tabs.' },
      { tag: 'NEW', text: 'Pick \u25be on any row opens the list of players (you first). Players who can\'t afford it or are blocked by the one-per-species rule are shown with the reason. A picked row shows who picked it; tap the name to change the picker or unpick.' },
      { tag: 'IMPROVED', text: 'Asks first before removing a player (naming how many picks go back), clearing the board, replacing it with a league code or a backup, unpicking, and deleting a team or plan. Undo still works after each one.' },
      { tag: 'IMPROVED', text: 'Nothing is lost on refresh or when the tab closes: teams, the board, the open tab, filters, sort and the slot you were editing save as you go and once more when the page is hidden. Old Draft links (#tool=draft) open the Teambuilder with the board on.' },
      { tag: 'IMPROVED', text: 'Set editor: Enter moves from species to item, ability, each move and nature. On phones nothing sticks to the top of the screen or floats over the list.' },
      { tag: 'FIX', text: 'The Players dialog no longer stays stuck on screen after adding a player.' },
    ],
  },
  {
    version: '1.18.1', date: '2026-12-12', title: 'Draft polish',
    notes: [
      { tag: 'FIX', text: 'Counts read correctly in the singular: "1 plan", "1 pick away", "1 unknown item was left out" (restore, share link, Board, roster text, Teambuilder fill).' },
      { tag: 'FIX', text: 'A sprite that fails to load is tried once more after a few seconds before its letter placeholder shows. The sprite host sometimes drops a request for a moment (Sneasler showed its placeholder while others loaded); every one of the 365 league entries maps to a real sprite.' },
    ],
  },
  {
    version: '1.18.0', date: '2026-12-12', title: 'Draft day',
    notes: [
      { tag: 'NEW', text: 'Backup: save the whole draft board (players, picks, plans, wishlist, notes, draft order) as a file and restore it on another phone or computer. Unknown entries in a file are left out and counted.' },
      { tag: 'NEW', text: 'Coverage filters in the pool: "Super effective vs" a type (from each Pok\u00e9mon\'s legal moves) and "Answers" a Pok\u00e9mon (resists its STAB types or hits it super effectively). Every row says why it matches, naming moves real Reg M-D sheets use first.' },
      { tag: 'NEW', text: 'Team card: a picture of any roster (names, types, points, total) to download or share in the group chat, from My team or any player on the Board.' },
      { tag: 'FIX', text: 'The most you can spend on your next pick now counts the cheapest Pok\u00e9mon still open to you, not 1 point a slot. With 8 players the 18 one-point picks run out, which could leave someone unable to fill their roster.' },
      { tag: 'FIX', text: 'Switching from 10 to 9 picks mid-draft now flags a roster with one pick too many (budget bar, Board and Plans) instead of quietly showing 0 slots left.' },
      { tag: 'FIX', text: 'Undo says what it changed, and says so when it can\'t put a released Pok\u00e9mon back because someone else has it now.' },
      { tag: 'FIX', text: 'Mega Floette usage now includes the 9 Reg M-D sheets that write "Floette" holding Floettite (only Floette-Eternal can use that stone, and plain Floette is not legal in Reg M-D).' },
    ],
  },
  {
    version: '1.17.0', date: '2026-12-12', title: 'Draft tools',
    notes: [
      { tag: 'NEW', text: 'Wishlist: \u2606 on any pool row adds it to an ordered list (Wishlist tab, move up or down). The first entry still open to you is marked Next in the pool, in the list and in the budget bar, with a one-tap Take.' },
      { tag: 'NEW', text: 'Compare: \u21c4 picks up to 4 Pok\u00e9mon to see side by side (points, types, abilities, base stats, Lv50 Speed, Reg M-D usage, weaknesses).' },
      { tag: 'NEW', text: 'Notes and tags: \u270e keeps a note and tags on any Pok\u00e9mon, saved in this browser. Filter the pool by tag; search finds note text too.' },
      { tag: 'NEW', text: 'Draft order (Board): snake or straight order from the player list, who is on the clock, the next picks and how far away yours is. Reorder players with the arrows; Back a pick / Skip fix the count.' },
      { tag: 'IMPROVED', text: 'The usage-per-point sort is now called Bargains and says it is a guide only: it ignores roles, sets and your team. The pool still opens by cost tiers, 20 points down to 1.' },
    ],
  },
  {
    version: '1.16.0', date: '2026-12-12', title: 'Draft extras',
    notes: [
      { tag: 'NEW', text: 'Send to Teambuilder now starts each pick on its most common Reg M-D set (ability, moves and, for non-Mega picks, item, read from the sheets of that exact form). Mega stones stay locked and a base Pok\u00e9mon is never given its stone; Stat Points and natures are left to you.' },
      { tag: 'NEW', text: 'Best available for you (My team): the most used Pok\u00e9mon you can still take right now, not taken, not blocked and within budget.' },
      { tag: 'NEW', text: 'Board: Scout any player (type chart, Lv50 speed tiers and roles of their picks), Copy roster (picks with points, for chat) and Copy Showdown text (most common sets). The same copy buttons are on My team.' },
    ],
  },
  {
    version: '1.15.0', date: '2026-12-12', title: 'Draft board',
    notes: [
      { tag: 'NEW', text: 'Draft tab (header: VGC | Showdown | Teambuilder | Draft): a points draft board for Reg M-D with the league\u2019s 365-entry list, a 95-point budget and 10 picks (9 with one tap). Take a Pok\u00e9mon for yourself or give it to another player; taken ones grey out with the owner\u2019s name, with Undo and a pick history. The budget bar shows points and slots left and the most your next pick can cost while still filling the roster.' },
      { tag: 'NEW', text: 'League rules: Megas are their own entries and hold their stone; a base Pok\u00e9mon can\u2019t hold its stone; no player owns two forms of the same species (shown as \u201cBlocked for you\u201d with the reason). Sent to the Teambuilder, Mega items are locked.' },
      { tag: 'NEW', text: 'My team: partners from real Reg M-D tournament teams, synergy picks (weather, terrain, Trick Room, Tailwind, setup support) with the reason from the game text, type chart, Lv50 speed tiers against the most used Pok\u00e9mon, and missing roles. Plans A, B and C sketch rosters within the budget and compare side by side.' },
      { tag: 'NEW', text: 'Paste a list to mark many picks at once (unknown names are listed back, never guessed). Share board copies a read-only link; boards are otherwise saved only in this browser.' },
    ],
  },
  {
    version: '1.14.0', date: '2026-12-12', title: 'Teambuilder',
    notes: [
      { tag: 'NEW', text: 'Teambuilder (header: VGC | Showdown | Teambuilder): build a team of 6, or a box of any size for a draft pool, in VGC 2026 Reg M-D (default), BSS Reg M-D or Reg M-C. Only Pok\u00e9mon, moves, items and abilities legal in that format are offered, read from Pok\u00e9mon Showdown\u2019s own data. Stat Points (66, max 32 per stat), nature and Level 50 stats, Mega preview, and Showdown\u2019s checks (Species Clause, Item Clause, illegal moves).' },
      { tag: 'NEW', text: 'Find Pok\u00e9mon with filters: type, learns these moves, ability, Fake Out / Tailwind / Trick Room / Follow Me / Intimidate and other staples, base stat minimums, weak to or resists a type; sort by Reg M-D tournament usage. Items and moves show how often real tournament sheets use them on that Pok\u00e9mon, and \u201cFill popular set\u201d copies its most common item, ability and moves.' },
      { tag: 'NEW', text: 'Import and export Showdown text (a team, a box or a whole backup). Teams and boxes are saved only in this browser. Details opens any Pok\u00e9mon in the MetaLens deep dive.' },
    ],
  },
  {
    version: '1.13.4', date: '2026-12-10', title: 'Move and teammate shares',
    notes: [
      { tag: 'FIX', text: 'Smogon ladder move and teammate shares are now the share of a Pok\u00e9mon\u2019s sets, as Smogon reports them. They were divided by every move slot (four per set) and every teammate slot, so they read four to five times too low: in Reg M-C, Rillaboom\u2019s Grassy Glide showed 24.8% instead of 99.0% and its Incineroar teammate 10.3% instead of 47.8%. This fixes Moves & Tera, Pok\u00e9mon details (Moves, Teammates) and the ladder teammate heatmap, pairs and teammate rate, for every regulation and National Dex.' },
      { tag: 'IMPROVED', text: 'Moves & Tera uses the tournament team sheets when Source is Tournaments: the share of the Pok\u00e9mon in view that run each move, and a click filters to Pok\u00e9mon that run it. Reg M-D has moves there now (it has no Smogon month yet).' },
      { tag: 'FIX', text: 'Moves & Tera under the in-game ranked source says it is not available there, instead of \u201cNo ladder data\u201d.' },
    ],
  },
  {
    version: '1.13.3', date: '2026-12-09', title: 'Cleaner team sheets',
    notes: [
      { tag: 'FIX', text: 'Mega Stones written after the Pok\u00e9mon (\u201cStaraptorite\u201d for Staraptite, \u201cDragonitite\u201d for Dragoninite, \u201cRaichuite Y\u201d) now count: about 270 more teams with a Mega across the four regulations, mostly Mega Staraptor (46 teams in M-B, 52 in M-C) and Mega Dragonite (17 in each of M-A, M-B and M-C).' },
      { tag: 'FIX', text: 'Typos in hand-typed sheets are matched to the one name they clearly mean (\u201cLast Respect\u201d, \u201cLighting Rod\u201d, \u201cKing\u201d for King\u2019s Shield): about 1,200 item, move and ability entries. Known names are never changed; anything unclear stays as typed.' },
      { tag: 'FIX', text: 'Mega Meowstic-F and the Droopy and Stretchy Mega Tatsugiri show their own in-game ranked data and Mega share, not those of male Meowstic or Curly Tatsugiri. A plain \u201cMeowstic\u201d listed with Competitive (a female-only ability) counts as Meowstic-F (7 teams in M-C).' },
    ],
  },
  {
    version: '1.13.2', date: '2026-12-09', title: 'Mega Tatsugiri and Mega Meowstic',
    notes: [
      { tag: 'FIX', text: 'Tatsugiri holding Tatsugirinite and Meowstic holding Meowsticite now count as their Mega forms (Tatsugiri-Curly-Mega, Meowstic-F-Mega and the rest), like every other Mega. They were counted as the base Pok\u00e9mon before: 47 teams in Reg M-D, 158 in M-C, 25 in M-B and 38 in M-A. Archetypes are unchanged.' },
      { tag: 'FIX', text: 'The Pok\u00e9dex lists Tatsugiri-Curly-Mega and Tatsugiri-Droopy-Mega for Reg M-D, and the Team Scanner reads a pasted Tatsugiri @ Tatsugirinite as its Mega.' },
    ],
  },
  {
    version: '1.13.1', date: '2026-12-09', title: 'Threats and ranked seasons',
    notes: [
      { tag: 'FIX', text: 'Threats is shown only for National Dex. Smogon\u2019s doubles stats (every VGC regulation and NatDex Doubles) list checks and counters for almost no Pok\u00e9mon (0 to 4 a month), so the section said \u201cNo Smogon ladder data yet\u201d there, or showed a list built from 1 to 4 Pok\u00e9mon (Reg M-B, Reg M-C).' },
      { tag: 'FIX', text: 'Ranked (in-game) for Reg M-C uses season M7, which has a published ranking, instead of season M8, which has none, so the leaderboard, snapshot and Speed tiers are ranked again rather than A\u2013Z. Pok\u00e9mon details and the Team Scanner read M7 too; narrow the dates to M8\u2019s snapshot to see its sets.' },
    ],
  },
  {
    version: '1.13.0', date: '2026-12-08', title: 'Dondozo + Tatsugiri',
    notes: [
      { tag: 'NEW', text: 'Dondozo + Tatsugiri (Commander) is an archetype in Reg M-D: in the archetype split, matchup heatmap, Library, Events and the Team Scanner. A team with Dondozo and any Tatsugiri forme counts, and it comes first, so it is that team\u2019s primary archetype.' },
      { tag: 'IMPROVED', text: 'Risers and fallers say plainly when the view covers fewer than two full weeks.' },
    ],
  },
  {
    version: '1.12.0', date: '2026-12-08', title: 'Regulation M-D',
    notes: [
      { tag: 'NEW', text: 'Regulation M-D (2 Dec 2026 to 3 Mar 2027) has tournament teams. Limitless has no M-D format yet, so organizers file M-D events under M-C; an event from 2 Dec on counts for M-D when at least half its team lists use a Pokémon or item only M-D allows.' },
      { tag: 'NEW', text: 'New this regulation: the 24 Pokémon and 12 items M-D made legal (Heatran, Regidrago, Tatsugiri, Latias, Latios and more, with their Megas), with their usage and win rate in your current view, and the share of teams using any of them.' },
      { tag: 'IMPROVED', text: 'The meta clock counts down to M-D\u2019s real end date (3 March 2027).' },
      { tag: 'IMPROVED', text: 'Reg M-C now includes the Las Vegas Regional (3 December, played under M-C rules after the ranked switch).' },
      { tag: 'FIX', text: 'The Pokédex lists every Pokémon with in-game ranked sets (30 more, e.g. Kecleon, Cobalion, Grumpig), and 60 Pokémon such as Aerodactyl-Mega, Dragonite and Charizard now search by their real Champions moves instead of an older move list.' },
      { tag: 'FIX', text: 'Switching to Reg M-D while on the Ladder source now shows tournament data: M-D has no Smogon month yet (December stats arrive in early January).' },
      { tag: 'FIX', text: 'A shared link to Reg M-C opened the newest regulation instead once M-D became the default. Links keep the regulation they name.' },
    ],
  },
  {
    version: '1.11.0', date: '2026-11-25', title: 'Best users of each Pokémon',
    notes: [
      { tag: 'NEW', text: 'See who plays each Pokémon best on the Showdown ladder: a “Best user of each Pokémon” table, a “Top users” card in every Pokémon’s details, and the Pokémon a player is best with in their lookup.' },
      { tag: 'IMPROVED', text: 'The top-ladder replay sample now follows the top 200 players instead of 50, so rarer Pokémon have users too.' },
    ],
  },
  {
    version: '1.10.1', date: '2026-11-25', title: 'Every public replay',
    notes: [
      { tag: 'NEW', text: 'Player lookup lists all of a player’s public replays: this format or every format, with Load more and Load all, and a link to the same list on Showdown. (A replay is public when either player shared it.)' },
    ],
  },
  {
    version: '1.10.0', date: '2026-11-25', title: 'Players & replays (Showdown)',
    notes: [
      { tag: 'NEW', text: 'Showdown ladder top 100 for National Dex and NatDex Doubles, with each player’s peak Elo and best rank (tracked daily from today; earlier sightings can be added by hand with their source).' },
      { tag: 'NEW', text: 'Look up any Showdown player: rating, record, peak, the Pokémon they use and their recent public replays.' },
      { tag: 'NEW', text: 'Top-ladder replay stats: win rate, how often each Pokémon is sent out and leads, and the most common leads among the best players.' },
    ],
  },
  {
    version: '1.9.0', date: '2026-11-25', title: 'A better Showdown page',
    notes: [
      { tag: 'NEW', text: 'Sample teams for National Dex and NatDex Doubles, from Smogon (credited to their authors), with one-click Showdown imports; Smogon’s recommended sets in each Pokémon’s details.' },
      { tag: 'NEW', text: 'Pick the ladder rating (All, 1500+, 1630+, 1760+) and see how usage changed from one month to the next, everywhere on the Showdown page.' },
      { tag: 'IMPROVED', text: 'The Showdown page now shows the three newest months Smogon has published (it was showing two), and item and move filters work there.' },
      { tag: 'FIX', text: 'Champions-only things no longer appear in Showdown mode: Stat Points, Lv50 and win-rate notes, regulation counts, the regulation countdown and the Champions data credits. NatDex Doubles Pokémon are grouped by how much they are used instead of landing in “Untiered”.' },
    ],
  },
  {
    version: '1.8.4', date: '2026-11-24', title: 'Regulations table for the research release',
    notes: [
      { tag: 'NEW', text: 'Research releases include a regulations table: each regulation’s dates and the Pokémon and Mega forms it newly allowed, worked out from Pokémon Showdown’s rules and the tournament data rather than typed by hand.' },
    ],
  },
  {
    version: '1.8.3', date: '2026-11-24', title: 'Balanced research split',
    notes: [
      { tag: 'IMPROVED', text: 'The research release’s explore / confirm split is now balanced by event size and redrawn until about 30% of decided matches fall in “confirm”, and it flags the two very large Grand Champions Festival events so they can be left out of robustness checks.' },
    ],
  },
  {
    version: '1.8.2', date: '2026-11-24', title: 'Research release ready to freeze',
    notes: [
      { tag: 'NEW', text: 'Research releases record when a player dropped, each Pokémon’s ability after Mega Evolution, and a pre-registered explore / confirm split of events fixed at release time.' },
      { tag: 'NEW', text: 'An aggregates-only release (usage and archetype matchups by regulation and week, no individual teams or players), ready in case row-level data can’t be shared.' },
    ],
  },
  {
    version: '1.8.1', date: '2026-11-24', title: 'Safer research releases',
    notes: [
      { tag: 'IMPROVED', text: 'Published research data no longer lists each team’s country: it is left out, or grouped into world regions with small groups hidden, so players from small countries cannot be picked out. Meta by country on this site is unchanged.' },
    ],
  },
  {
    version: '1.8.0', date: '2026-11-24', title: 'Teams with more than one plan',
    notes: [
      { tag: 'NEW', text: 'Archetypes count every archetype a team matches, so a Tailwind team that also sets Sun shows up under both. The split is a bar list of “share of teams matching” (it can add up past 100%); “Primary only” brings back the one-archetype donut.' },
      { tag: 'NEW', text: 'Mega Stones filter in the filter bar: Any, None, 1 or 2+ stones carried. It stays in the link.' },
      { tag: 'IMPROVED', text: 'An archetype filter now keeps every team that matches that archetype, not only teams where it comes first. Library cards show all of a team’s archetypes and how many Mega Stones it carries; the Scanner shows the count too.' },
    ],
  },
  {
    version: '1.7.0', date: '2026-11-24', title: 'Research-grade data',
    notes: [
      { tag: 'NEW', text: 'Every match now records its round, Swiss or top cut, and best-of; every event says how many of its players published a team list.' },
      { tag: 'NEW', text: 'A research export (tables plus a codebook) and frozen, citable data releases for “The Geometry of a Metagame” by Vincent Wesley, Vin’s Atelier.' },
      { tag: 'FIX', text: 'Two different players with the same name at one event are no longer merged into one team.' },
    ],
  },
  {
    version: '1.6.0', date: '2026-11-24', title: 'Ready for Regulation M-D',
    notes: [
      { tag: 'NEW', text: 'Regulation M-D (from 2 December) appears in the regulation picker on its start date. The site keeps opening on M-C until the first M-D tournament results are in, then switches to M-D by itself.' },
      { tag: 'IMPROVED', text: 'The clock says when a regulation has no announced end date instead of counting down to nothing.' },
      { tag: 'IMPROVED', text: 'Empty cards now say what is missing (for example “No teams in view”) instead of “Insufficient data”.' },
    ],
  },
  {
    version: '1.5.6', date: '2026-11-18', title: 'Faster, private fonts',
    notes: [
      { tag: 'IMPROVED', text: 'The typefaces now load from this site instead of Google, so the page makes no font requests to third parties and text appears sooner. Nothing looks different.' },
    ],
  },
  {
    version: '1.5.5', date: '2026-11-04', title: 'Only legal Pokémon in the Pokédex',
    notes: [
      { tag: 'FIX', text: 'The VGC Pokédex no longer lists Pokémon that are not allowed in the current regulation (Calyrex-Shadow, Koraidon, Zacian and others that only came from a handful of stray team sheets).' },
      { tag: 'FIX', text: 'Switching Source to Ladder or In-game ranked with a team or item filter active no longer breaks the filter chips.' },
    ],
  },
  {
    version: '1.5.4', date: '2026-10-25', title: 'Clearer spread natures',
    notes: [
      { tag: 'IMPROVED', text: 'Spread explorer: the in-game data lists natures separately from spreads, so it now says so up front and lets you pick which of the top natures the stats assume.' },
    ],
  },
  {
    version: '1.5.3', date: '2026-10-20', title: 'Calmer charts',
    notes: [
      { tag: 'IMPROVED', text: 'Charts redraw in place instead of animating after every filter click, so the whole page settles about twice as fast on phones.' },
    ],
  },
  {
    version: '1.5.2', date: '2026-10-20', title: 'Tidier layout',
    notes: [
      { tag: 'IMPROVED', text: 'Wide screens: the trend cards pair up with Speed tiers, so no long empty column; paired cards end level.' },
      { tag: 'IMPROVED', text: 'Moves list uses the full width where there is no Tera card; Compare table is sized to its columns.' },
      { tag: 'FIX', text: 'Section nav jumps to Trends and (Showdown) Teammates again on wide screens.' },
      { tag: 'FIX', text: 'Chart axis labels no longer run together on phones; dropdowns match the other fields.' },
    ],
  },
  {
    version: '1.5.1', date: '2026-10-20', title: 'Smoother on phones',
    notes: [
      { tag: 'IMPROVED', text: 'Loading the team data no longer freezes the page: it is unpacked in small steps, so scrolling and taps keep working.' },
    ],
  },
  {
    version: '1.5.0', date: '2026-10-20', title: 'Steadier, snappier',
    notes: [
      { tag: 'FIX', text: 'The first screen no longer shifts down while data loads in.' },
      { tag: 'IMPROVED', text: 'On wide screens the filter bar is one row shorter: Copy link and Hide sit at the end of the first row.' },
      { tag: 'IMPROVED', text: 'Trend charts: hovering a line dims the others, and the tooltip lists the week’s leader first.' },
      { tag: 'IMPROVED', text: 'Leaderboard column sorting works with the keyboard and tells screen readers the sort order.' },
      { tag: 'IMPROVED', text: 'Buttons give slightly when pressed; new filter chips pop in with a small spring.' },
    ],
  },
  {
    version: '1.4.2', date: '2026-10-16', title: 'Less page jumping',
    notes: [
      { tag: 'FIX', text: 'The page no longer jumps while sections load in; filter bar and tips strip reserve their space.' },
      { tag: 'IMPROVED', text: 'Leaderboard and item rows are cleaner for screen readers.' },
    ],
  },
  {
    version: '1.4.1', date: '2026-10-16', title: 'Accessibility pass',
    notes: [
      { tag: 'FIX', text: 'Pokédex no longer scrolls sideways on tablet widths; labelled the Speed benchmark controls; screen-reader fixes.' },
    ],
  },
  {
    version: '1.4.0', date: '2026-10-12', title: 'Five new sections',
    notes: [
      { tag: 'NEW', text: 'Threats: which Pokémon check the most of the top 12 (from Smogon ladder counters).' },
      { tag: 'NEW', text: 'Moves & Tera: field-wide move usage, and Tera types in NatDex Doubles.' },
      { tag: 'NEW', text: 'Compare Periods: two Smogon months side by side with risers, fallers and item changes.' },
      { tag: 'NEW', text: 'Event Results: each tournament’s winner and top-cut archetype mix.' },
      { tag: 'NEW', text: 'Weekly Digest: a shareable text summary of the current view (copy or print).' },
      { tag: 'NEW', text: 'Showdown quadrant: rating-weighted usage vs equal-weight usage, labelled as not win rate.' },
    ],
  },
  {
    version: '1.3.1', date: '2026-10-12', title: 'Smoke-test fixes',
    notes: [
      { tag: 'FIX', text: 'Deep dive "Checks & counters" showed NaN%: Smogon changed its counter format; now shows the KO/switch rate with its spread.' },
      { tag: 'FIX', text: 'Pokédex now lists every species seen in the data (Rillaboom, many Megas and other missing Pokémon).' },
      { tag: 'FIX', text: 'Showdown mode no longer says "teams" in hints; team-only downloads and notes are hidden there; the jump bar follows the page order.' },
      { tag: 'IMPROVED', text: 'National Dex Tera card says Tera is banned instead of showing nothing.' },
    ],
  },
  {
    version: '1.3.0', date: '2026-10-09', title: 'Showdown mode: National Dex',
    notes: [
      { tag: 'NEW', text: 'VGC | Showdown switch in the header: National Dex and NatDex Doubles from the Smogon ladder (cutoff 1760).' },
      { tag: 'NEW', text: 'Showdown stats use EVs at Lv100; deep dive gains a Tera types card and Smogon EV spreads.' },
      { tag: 'NEW', text: 'Type usage, monthly trends, risers and fallers, and speed tiers work from ladder data.' },
      { tag: 'IMPROVED', text: 'Pokédex opens A–Z by default; National Dex uses official Showdown tiers, NatDex Doubles tiers by usage.' },
      { tag: 'NEW', text: 'Showdown mode: teammate co-usage heatmap and top pairs, built from Smogon’s teammate data.' },
      { tag: 'IMPROVED', text: 'Pokédex list scrolls inside a fixed-height box (the section is much shorter); Showdown mode re-orders its sections so there are no empty gaps.' },
      { tag: 'IMPROVED', text: 'Showdown Pokédex opens by tier: National Dex uses Showdown’s tiers (AG, Uber, OU…); NatDex Doubles uses Showdown’s Doubles tiers (DUber, DOU, DUU…).' },
      { tag: 'IMPROVED', text: 'Pokédex now follows the dashboard filters (type, Pokémon, weak-to chips) but clicking it still never adds one.' },
      { tag: 'FIX', text: 'Showdown leaderboard shows and sorts by usage % only (Smogon usage is rating-weighted, so the raw count ranked differently and was misleading).' },
      { tag: 'FIX', text: 'VGC ladder leaderboard column renamed "Raw uses": Smogon usage % is weighted by player rating, so it can rank differently from the raw count.' },
      { tag: 'IMPROVED', text: 'Team-sheet sections (quadrant, archetypes, countries, library, scanner) are hidden in Showdown mode.' },
    ],
  },
  {
    version: '1.2.0', date: '2026-10-09', title: 'Showdown-style Pokédex, more styles',
    notes: [
      { tag: 'NEW', text: 'Pokédex rebuilt like Pokémon Showdown’s teambuilder: tier rows, base stats, abilities, sort by tier, A–Z or any stat.' },
      { tag: 'NEW', text: 'Pokédex search finds Pokémon, types, abilities and moves; type, ability and move filters (moves match legal learnsets).' },
      { tag: 'NEW', text: 'Four more styles: Glass, Paper, Terminal and Soft (Pro stays the default).' },
      { tag: 'IMPROVED', text: 'Pokédex now sits below the usage leaderboard and quadrant.' },
      { tag: 'IMPROVED', text: 'The tips strip stays pinned while you scroll, until you dismiss it.' },
      { tag: 'FIX', text: 'Animated sprites keep their proportions (tall or wide Pokémon like Sneasler were stretched).' },
    ],
  },
  {
    version: '1.1.0', date: '2026-10-08', title: 'Settings, palettes, Pokédex',
    notes: [
      { tag: 'NEW', text: 'Settings panel (gear in the header): mode, style, palette, animated sprites, clock, tips.' },
      { tag: 'NEW', text: 'Seven colour palettes: Grass, Ghost (purple), Water (blue), Fire, Fairy (pink), Electric, Steel.' },
      { tag: 'NEW', text: 'Pokédex section, and a Pokémon search that opens details without filtering.' },
      { tag: 'NEW', text: 'Meta clock: local time, next data refresh, days left in the regulation.' },
      { tag: 'NEW', text: 'This update log.' },
      { tag: 'IMPROVED', text: 'Deep dive: type matchups, stat ranges, weekly usage and a copy-set button.' },
      { tag: 'IMPROVED', text: 'Look settings are saved per browser and no longer travel in shared links.' },
      { tag: 'IMPROVED', text: 'Weekly data refresh now runs Monday 08:00 GMT+8.' },
    ],
  },
  {
    version: '1.0.0', date: '2026-10-01', title: 'Feature-complete',
    notes: [
      { tag: 'NEW', text: 'Weekly automatic data refresh.' },
      { tag: 'NEW', text: 'Spread explorer in the deep dive and the Scanner\'s SP check.' },
      { tag: 'NEW', text: 'Team Scanner: weaknesses, matchups, item check and weakest link.' },
      { tag: 'NEW', text: 'Meta by country section and Country chip.' },
    ],
  },
  {
    version: '0.3.0', date: '2026-09-30', title: 'Cross-filters and motion',
    notes: [
      { tag: 'IMPROVED', text: 'Cross-filters never blank a chart; small samples are shown and flagged.' },
      { tag: 'NEW', text: 'Archetype share by week; item shares with one decimal.' },
      { tag: 'IMPROVED', text: 'Calmer motion: one signal per action, nothing moves while scrolling.' },
      { tag: 'NEW', text: 'Library filter scans the team, leaderboard search, Change column and Copy link.' },
    ],
  },
  {
    version: '0.2.0', date: '2026-09-29', title: 'Renamed to MetaLens VGC',
    notes: [
      { tag: 'IMPROVED', text: 'The site is now MetaLens VGC.' },
      { tag: 'NEW', text: 'Item Usage section and in-game ranked (Battle Data) source.' },
      { tag: 'NEW', text: 'Collapsible filter bar with active-filter chips and Clear all.' },
      { tag: 'FIX', text: 'Type-chart clicks and tooltip crashes; tooltips stay on screen.' },
    ],
  },
  {
    version: '0.1.0', date: '2026-09-28', title: 'First release',
    notes: [
      { tag: 'NEW', text: 'Meta snapshot, usage leaderboard, type landscape and usage vs win rate.' },
      { tag: 'NEW', text: 'Archetypes, teammates and cores, speed tiers and weekly trends.' },
      { tag: 'NEW', text: 'Deep dive drawer, team sheet library and team scanner.' },
      { tag: 'NEW', text: 'Retro and Pro skins; filters saved in the link.' },
    ],
  },
];

export const VERSION = CHANGELOG[0].version;
