// Embergrid Command — static game data: terrain, unit classes, abilities, maps.
// Original names and numbers. Everything the engine and renderer need lives here.

export const COLS = 12;
export const ROWS = 9;

// Terrain legend for the map strings below.
//  . plain   F pinewood (cover)   H high rock (height)   R ruin (cover)
//  ~ ashwater (impassable)        * ember vent (power, burns)   S shrine
export const TERRAIN = {
  '.': { name: 'Ember plain', cost: 1, cover: 0, height: 0, note: 'Open ground.' },
  F: { name: 'Pinewood', cost: 2, cover: 2, height: 0, note: 'Cover: −20% to be hit, −2 damage taken.' },
  H: { name: 'High rock', cost: 2, cover: 0, height: 1, note: 'Height: +1 range and +2 damage for ranged attacks.' },
  R: { name: 'Old ruin', cost: 1, cover: 2, height: 0, note: 'Cover: −20% to be hit, −2 damage taken.' },
  '~': { name: 'Ashwater', cost: 99, cover: 0, height: 0, note: 'Impassable.' },
  '*': { name: 'Ember vent', cost: 1, cover: 0, height: 0, note: '+3 damage dealt, but burns for 2 at turn start.' },
  S: { name: 'Lantern shrine', cost: 1, cover: 1, height: 0, note: 'Heals 4 at turn start. Defend it!' },
};

// Unit classes. range is [min, max] in Manhattan tiles. ability is the
// once-per-battle (or cooldown) special each class brings.
export const CLASSES = {
  vanguard: {
    name: 'Vanguard', side: 'player', hp: 30, move: 4, atk: 9, def: 3, hit: 92,
    range: [1, 1], glyph: 'V', color: '#f2a541', dark: '#8a5216',
    role: 'Shield wall. Holds the line, stuns with Shield Slam.',
    ability: { id: 'slam', name: 'Shield Slam', cd: 2, desc: 'Melee hit that stuns: the target skips its next turn.' },
  },
  lancer: {
    name: 'Lancer', side: 'player', hp: 24, move: 5, atk: 8, def: 2, hit: 90,
    range: [1, 2], glyph: 'L', color: '#4fc3d9', dark: '#1d5f73',
    role: 'Long spear. Strikes over allies, skewers lines.',
    ability: { id: 'skewer', name: 'Skewer', cd: 2, desc: 'Spear thrust that also hits the enemy directly behind the target.' },
  },
  archer: {
    name: 'Archer', side: 'player', hp: 20, move: 4, atk: 8, def: 1, hit: 88,
    range: [2, 4], glyph: 'A', color: '#8fd14f', dark: '#3f6b1d',
    role: 'Longbow. Deadly from high rock, helpless up close.',
    ability: { id: 'volley', name: 'Rain Volley', cd: 3, desc: 'Arrows fall on a 3×3 area at range 2–4 for 5 damage.' },
  },
  pyre: {
    name: 'Pyre Mage', side: 'player', hp: 19, move: 4, atk: 10, def: 1, hit: 86,
    range: [1, 3], glyph: 'P', color: '#e4572e', dark: '#7c2a12',
    role: 'Living cinder. Splash fire that ignores cover.',
    ability: { id: 'nova', name: 'Cinder Nova', cd: 3, desc: 'Fire bursts around the mage: 7 damage to every adjacent enemy.' },
  },
  mender: {
    name: 'Mender', side: 'player', hp: 21, move: 4, atk: 5, def: 1, hit: 90,
    range: [1, 2], glyph: 'M', color: '#f4e3b2', dark: '#8a742f',
    role: 'Lantern keeper. Mends wounds and wards allies.',
    ability: { id: 'mend', name: 'Mend', cd: 1, desc: 'Restore 10 HP to an ally within 3 tiles (or self).' },
  },
  husk: {
    name: 'Ash Husk', side: 'enemy', hp: 18, move: 4, atk: 7, def: 1, hit: 84,
    range: [1, 1], glyph: 'h', color: '#9b8ec4', dark: '#463a6b',
    role: 'Burnt-out soldier, still marching.',
    ability: null,
  },
  spitter: {
    name: 'Cinder Spitter', side: 'enemy', hp: 15, move: 4, atk: 7, def: 0, hit: 82,
    range: [2, 3], glyph: 's', color: '#c86b98', dark: '#66284a',
    role: 'Lobs slag from behind the line.',
    ability: null,
  },
  brute: {
    name: 'Kiln Brute', side: 'enemy', hp: 38, move: 3, atk: 11, def: 3, hit: 80,
    range: [1, 1], glyph: 'B', color: '#b5542d', dark: '#5c2812',
    role: 'A walking furnace. Slow, enormous, angry.',
    ability: null,
  },
  wraith: {
    name: 'Smoke Wraith', side: 'enemy', hp: 16, move: 6, atk: 8, def: 0, hit: 88,
    range: [1, 1], glyph: 'w', color: '#6fd3c9', dark: '#235c57',
    role: 'Drifts through pinewood and ruin; drinks life.',
    ability: { id: 'drain', name: 'Drain', cd: 0, desc: 'Heals for half the damage it deals.' },
  },
  captain: {
    name: 'Captain Vess', side: 'enemy', hp: 46, move: 4, atk: 12, def: 3, hit: 90,
    range: [1, 2], glyph: 'C', color: '#e23b3b', dark: '#6e1414',
    role: 'She lit the first fire. End her.',
    ability: { id: 'rally', name: 'Ashen Rally', cd: 0, desc: 'Nearby husks hit harder while she stands.' },
  },
};

// The squad the player commands on every map (names are the wardens').
export const SQUAD = [
  { cls: 'vanguard', name: 'Bram' },
  { cls: 'lancer', name: 'Sef' },
  { cls: 'archer', name: 'Ila' },
  { cls: 'pyre', name: 'Odric' },
  { cls: 'mender', name: 'Pell' },
];

// Three hand-built maps. grid rows are terrain strings; spawns are [x, y].
export const MAPS = [
  {
    title: 'Map 1 — The Burnt Ford',
    objective: 'Rout the husks: defeat every enemy.',
    kind: 'rout',
    intro: 'Ash husks are crossing the ford at dusk. Hold the pines, ' +
      'put Ila on the high rock, and do not let the wraith reach Pell.',
    grid: [
      '....FF..H...',
      '.R..FF......',
      '....~~...F..',
      '..F.~~..FF..',
      '.H..~~......',
      '....~~..R...',
      '..FF~~......',
      '....~~..H.F.',
      '.R......FF..',
    ],
    squad: [[1, 4], [2, 3], [1, 2], [2, 5], [0, 4]],
    foes: [
      { cls: 'husk', at: [8, 3] }, { cls: 'husk', at: [8, 5] },
      { cls: 'husk', at: [10, 4] }, { cls: 'spitter', at: [11, 2] },
      { cls: 'wraith', at: [9, 7] }, { cls: 'husk', at: [7, 1] },
    ],
  },
  {
    title: 'Map 2 — Lantern Shrine',
    objective: 'Defend the shrine for 5 rounds — or rout them sooner.',
    kind: 'defend', rounds: 5, shrineHp: 26,
    intro: 'The shrine lantern keeps the valley lit. Husks will come ' +
      'for it from both treelines. Stand on it to mend, and keep it burning.',
    grid: [
      '.FF....FF...',
      '.FF..R...F..',
      '.....*......',
      '..R.....R...',
      '.....S......',
      '..R.....R...',
      '......*.....',
      '.F...R...FF.',
      '...FF....FF.',
    ],
    squad: [[4, 4], [6, 4], [5, 6], [4, 6], [6, 6]],
    foes: [
      { cls: 'husk', at: [1, 1] }, { cls: 'husk', at: [10, 1] },
      { cls: 'spitter', at: [0, 4] }, { cls: 'spitter', at: [11, 4] },
      { cls: 'wraith', at: [2, 7] }, { cls: 'husk', at: [9, 7] },
      { cls: 'brute', at: [5, 0] },
    ],
    reinforcements: [
      { round: 3, foes: [{ cls: 'wraith', at: [11, 8] }, { cls: 'husk', at: [0, 8] }] },
    ],
  },
  {
    title: 'Map 3 — The Kiln Court',
    objective: 'Defeat Captain Vess. Her husks rally while she stands.',
    kind: 'boss',
    intro: 'Vess holds the kiln court between ember vents. Burn her ' +
      'guard down, mind the brute, and finish the captain herself.',
    grid: [
      'H...R....R.H',
      '.....*......',
      '.FF......FF.',
      '.FF..RR..FF.',
      '.....*..*...',
      '.FF..RR..FF.',
      '.FF......FF.',
      '......*.....',
      'H...R....R.H',
    ],
    squad: [[1, 4], [2, 3], [0, 2], [2, 5], [0, 4]],
    foes: [
      { cls: 'captain', at: [10, 4] }, { cls: 'brute', at: [8, 4] },
      { cls: 'husk', at: [9, 2] }, { cls: 'husk', at: [9, 6] },
      { cls: 'spitter', at: [11, 1] }, { cls: 'spitter', at: [11, 7] },
      { cls: 'wraith', at: [7, 0] }, { cls: 'wraith', at: [7, 8] },
    ],
  },
];

// Between-map boons: pick one, it lasts the rest of the campaign.
export const BOONS = [
  { id: 'hearts', name: 'Ember Hearts', desc: 'Every warden +6 max HP and healed to full.' },
  { id: 'edges', name: 'Sharpened Edges', desc: 'Every warden +2 attack for the rest of the campaign.' },
  { id: 'boots', name: 'Pilgrim Boots', desc: 'Every warden +1 movement for the rest of the campaign.' },
  { id: 'lanterns', name: 'Bright Lanterns', desc: 'Every warden +8% hit chance; abilities recharge 1 turn faster.' },
];

export const HELP_LINES = [
  'Click a warden (or Tab) to select. Blue tiles are where they can move;',
  'the dotted line previews the path. Click a tile to move there.',
  'Then choose Attack, Ability or Wait (keys 1–3). Red tiles are targets —',
  'hover one to see the forecast: hit %, damage, and any counterattack.',
  'Terrain matters: pinewood and ruins give cover, high rock extends',
  'ranged attacks, ember vents add damage but burn, the shrine heals.',
  'Flanking: attack while an ally stands opposite the target for +15% hit.',
  'Undo a move with right-click or Esc before acting. E ends your turn.',
  'Arrows/WASD move the cursor, Enter confirms, H help, P pause, M mute.',
];
