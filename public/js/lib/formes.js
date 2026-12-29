// Names Showdown writes for looks that change nothing in battle (Florges-Blue) or that a Pokémon only takes during one
// (Palafin-Hero), and the Pokémon a team really brings. Showdown exports and people's pastes use them, our data has the
// base only. Facts from Pokémon Showdown's own data (cosmeticFormes, battleOnly), checked by test/paste.test.js.
const COSMETIC = {
  Vivillon: ['Archipelago', 'Continental', 'Elegant', 'Garden', 'High Plains', 'Icy Snow', 'Jungle', 'Marine', 'Modern', 'Monsoon', 'Ocean',
    'Polar', 'River', 'Sandstorm', 'Savanna', 'Sun', 'Tundra', 'Fancy', 'Pokeball'],
  Florges: ['Blue', 'Orange', 'White', 'Yellow'],
  Furfrou: ['Dandy', 'Debutante', 'Diamond', 'Heart', 'Kabuki', 'La Reine', 'Matron', 'Pharaoh', 'Star'],
  Alcremie: ['Ruby-Cream', 'Matcha-Cream', 'Mint-Cream', 'Lemon-Cream', 'Salted-Cream', 'Ruby-Swirl', 'Caramel-Swirl', 'Rainbow-Swirl'],
};
// Formes with a name of their own in Showdown, same types and stats: used only where the data has just the base.
const SAME = { Sinistcha: ['Masterpiece'], Polteageist: ['Antique'], Squawkabilly: ['Blue', 'White', 'Yellow'] };
const BATTLE_ONLY = { Aegislash: ['Blade'], Castform: ['Sunny', 'Rainy', 'Snowy'], Mimikyu: ['Busted'], Morpeko: ['Hangry'], Palafin: ['Hero'] };

const id = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const FORME_BASE = new Map([COSMETIC, SAME, BATTLE_ONLY]
  .flatMap((list) => Object.entries(list).flatMap(([base, formes]) => formes.map((x) => [id(base + x), base]))));

/** "Florges-Blue" -> "Florges", "Palafin-Hero" -> "Palafin"; null for any other name. */
export const baseOfForme = (name) => FORME_BASE.get(id(name)) || null;
