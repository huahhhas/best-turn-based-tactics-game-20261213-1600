// Embergrid Command — static game data: terrain, unit classes, abilities,
// difficulties, boons, and the four-map campaign. Original names and
// numbers. Everything the engine and renderer need lives here, so a new
// map or class is a data change, never a rules change.

export const COLS = 12;
export const ROWS = 9;

// Terrain legend for the map strings below.
//  . plain   F pinewood (cover)   H high rock (height)   R ruin (cover)
//  ~ ashwater (impassable)        * ember vent (power, burns)   S shrine
//  L lava channel (impassable)    B basalt bridge    O obsidian (cover+height)
export const TERRAIN = {
  '.': { name: 'Ember plain', cost: 1, cover: 0, height: 0, note: 'Open ground.' },
  F: { name: 'Pinewood', cost: 2, cover: 2, height: 0, note: 'Cover: −20% to be hit, −2 damage taken.' },
  H: { name: 'High rock', cost: 2, cover: 0, height: 1, note: 'Height: +1 range and +2 damage for ranged attacks.' },
  R: { name: 'Old ruin', cost: 1, cover: 2, height: 0, note: 'Cover: −20% to be hit, −2 damage taken.' },
  '~': { name: 'Ashwater', cost: 99, cover: 0, height: 0, note: 'Impassable.' },
  '*': { name: 'Ember vent', cost: 1, cover: 0, height: 0, note: '+3 damage dealt, but burns for 2 at turn start.' },
  S: { name: 'Lantern shrine', cost: 1, cover: 1, height: 0, note: 'Heals 4 at turn start. Defend it!' },
  L: { name: 'Lava channel', cost: 99, cover: 0, height: 0, note: 'Impassable — cross at a basalt bridge.' },
  B: { name: 'Basalt bridge', cost: 1, cover: 0, height: 0, note: 'A narrow crossing. Whoever holds it holds the map.' },
  O: { name: 'Obsidian shard', cost: 2, cover: 2, height: 1, note: 'Cover AND height: −20% to be hit, +1 ranged range.' },
};

// Difficulty is chosen on the title screen and scales every enemy.
// Nightmare is the score-attack mode: tougher husks, prouder stars.
export const DIFFICULTIES = {
  story: {
    id: 'story', name: 'Story', enemyHp: 0.82, enemyAtk: -1, scoreMult: 1,
    desc: 'Gentler husks. Learn the grid, enjoy the dawn.',
  },
  command: {
    id: 'command', name: 'Command', enemyHp: 1, enemyAtk: 0, scoreMult: 2,
    desc: 'The intended fight. Every tile matters.',
  },
  nightmare: {
    id: 'nightmare', name: 'Nightmare', enemyHp: 1.28, enemyAtk: 2, scoreMult: 3,
    desc: 'Thicker ash, harder hits. For flawless commanders.',
  },
};

// Unit classes. range is [min, max] in Manhattan tiles. ability is the
// cooldown special each class brings; enemies use theirs through the AI.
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
    role: 'Living cinder. Fire ignores cover and leaves foes Burning.',
    ability: { id: 'nova', name: 'Cinder Nova', cd: 3, desc: 'Fire bursts around the mage: 7 damage and Burning to every adjacent enemy.' },
  },
  mender: {
    name: 'Mender', side: 'player', hp: 21, move: 4, atk: 5, def: 1, hit: 90,
    range: [1, 2], glyph: 'M', color: '#f4e3b2', dark: '#8a742f',
    role: 'Lantern keeper. Mends wounds and wards allies.',
    ability: { id: 'mend', name: 'Mend', cd: 1, desc: 'Restore 10 HP to an ally within 3 tiles (or self).' },
  },
  storm: {
    name: 'Stormcaller', side: 'player', hp: 18, move: 4, atk: 7, def: 0, hit: 90,
    range: [2, 3], glyph: 'W', color: '#b79cff', dark: '#4b3485',
    role: 'Sky-reader. Her lightning leaps between clustered husks.',
    ability: { id: 'chain', name: 'Chain Lightning', cd: 3, desc: 'Lightning strikes a foe for 6, then arcs to two nearby enemies for 4 and 3.' },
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
    role: 'Lobs slag from behind the line; keeps its distance.',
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
  cultist: {
    name: 'Ash Cultist', side: 'enemy', hp: 16, move: 4, atk: 6, def: 0, hit: 84,
    range: [1, 2], glyph: 'c', color: '#d9a05b', dark: '#6e4a1d',
    role: 'Tends the husks. Kill her first, or fight them twice.',
    ability: { id: 'tend', name: 'Tend Ashes', cd: 0, desc: 'Heals the most wounded nearby ally for 8 HP.' },
  },
  captain: {
    name: 'Captain Vess', side: 'enemy', hp: 46, move: 4, atk: 12, def: 3, hit: 90,
    range: [1, 2], glyph: 'C', color: '#e23b3b', dark: '#6e1414',
    role: 'She lit the first fire. End her.',
    ability: { id: 'rally', name: 'Ashen Rally', cd: 0, desc: 'Nearby husks hit harder while she stands.' },
  },
  heart: {
    name: 'The Ember Heart', side: 'enemy', hp: 64, move: 0, atk: 0, def: 2, hit: 100,
    range: [1, 1], glyph: '♥', color: '#ff7847', dark: '#7c1d08',
    role: 'The first fire, still beating. Its pulse scorches everyone close.',
    ability: { id: 'pulse', name: 'Ember Pulse', cd: 0, desc: 'At each enemy turn, wardens within 3 tiles take 3 fire damage.' },
  },
};

// The squad the player commands on every map (names are the wardens').
export const SQUAD = [
  { cls: 'vanguard', name: 'Bram' },
  { cls: 'lancer', name: 'Sef' },
  { cls: 'archer', name: 'Ila' },
  { cls: 'pyre', name: 'Odric' },
  { cls: 'mender', name: 'Pell' },
  { cls: 'storm', name: 'Wren' },
];

// Four hand-built maps. grid rows are terrain strings; spawns are [x, y].
// kind: rout (kill all) · defend (hold the shrine) · boss (kill bossCls).
export const MAPS = [
  {
    title: 'Map 1 — The Burnt Ford',
    objective: 'Rout the husks: defeat every enemy.',
    kind: 'rout',
    intro: 'Ash husks are crossing the ford at dusk. Hold the pines, ' +
      'put Ila on the high rock, and do not let the wraith reach Pell. ' +
      'Press X to see every tile the husks can strike next turn.',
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
    squad: [[1, 4], [2, 3], [1, 2], [2, 5], [0, 4], [0, 6]],
    foes: [
      { cls: 'husk', at: [8, 3] }, { cls: 'husk', at: [8, 5] },
      { cls: 'husk', at: [10, 4] }, { cls: 'spitter', at: [11, 2] },
      { cls: 'wraith', at: [9, 7] }, { cls: 'husk', at: [7, 1] },
      { cls: 'cultist', at: [10, 6] },
    ],
  },
  {
    title: 'Map 2 — Lantern Shrine',
    objective: 'Defend the shrine for 5 rounds — or rout them sooner.',
    kind: 'defend', rounds: 5, shrineHp: 26,
    intro: 'The shrine lantern keeps the valley lit. Husks will come ' +
      'for it from both treelines, and a cultist will mend them. ' +
      'Guard (4) braces a warden: +3 defence until your next turn.',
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
    squad: [[4, 4], [6, 4], [5, 6], [4, 6], [6, 6], [5, 7]],
    foes: [
      { cls: 'husk', at: [1, 1] }, { cls: 'husk', at: [10, 1] },
      { cls: 'spitter', at: [0, 4] }, { cls: 'spitter', at: [11, 4] },
      { cls: 'wraith', at: [2, 7] }, { cls: 'husk', at: [9, 7] },
      { cls: 'brute', at: [5, 0] }, { cls: 'cultist', at: [0, 0] },
    ],
    reinforcements: [
      { round: 3, foes: [{ cls: 'wraith', at: [11, 8] }, { cls: 'husk', at: [0, 8] }] },
    ],
  },
  {
    title: 'Map 3 — The Kiln Court',
    objective: 'Defeat Captain Vess. Her husks rally while she stands.',
    kind: 'boss', bossCls: 'captain',
    intro: 'Vess holds the kiln court between ember vents. Burn her ' +
      'guard down — Odric leaves foes Burning — mind the brute and ' +
      'the cultist, and finish the captain herself.',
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
    squad: [[1, 4], [2, 3], [0, 2], [2, 5], [0, 4], [1, 6]],
    foes: [
      { cls: 'captain', at: [10, 4] }, { cls: 'brute', at: [8, 4] },
      { cls: 'husk', at: [9, 2] }, { cls: 'husk', at: [9, 6] },
      { cls: 'spitter', at: [11, 1] }, { cls: 'spitter', at: [11, 7] },
      { cls: 'wraith', at: [7, 0] }, { cls: 'wraith', at: [7, 8] },
      { cls: 'cultist', at: [11, 4] },
    ],
  },
  {
    title: 'Map 4 — The First Fire',
    objective: 'Destroy the Ember Heart. Mind its pulse (3 tiles).',
    kind: 'boss', bossCls: 'heart',
    intro: 'Past the lava channel beats the first fire itself. Cross ' +
      'at the basalt bridges, spread out before its pulse, and let ' +
      'Wren\'s lightning leap through its guard. Dawn is one map away.',
    grid: [
      'H..F..L..R.H',
      '.FF...L...F.',
      '..R..BB..O..',
      '.FF.H.L.FF..',
      '....*.L.*...',
      '.FF...L..FF.',
      '..R..BB..O..',
      '.H....L....H',
      'H..R..L..R.H',
    ],
    squad: [[2, 4], [3, 3], [1, 2], [3, 5], [1, 6], [2, 6]],
    foes: [
      { cls: 'heart', at: [10, 4] }, { cls: 'brute', at: [8, 4] },
      { cls: 'husk', at: [9, 2] }, { cls: 'husk', at: [9, 6] },
      { cls: 'spitter', at: [11, 1] }, { cls: 'cultist', at: [11, 7] },
      { cls: 'wraith', at: [8, 0] }, { cls: 'wraith', at: [8, 8] },
      { cls: 'husk', at: [7, 4] },
    ],
    reinforcements: [
      { round: 4, foes: [{ cls: 'wraith', at: [0, 8] }, { cls: 'husk', at: [0, 0] }] },
    ],
  },
];

// Between-map boons: pick one, it lasts the rest of the campaign.
export const BOONS = [
  { id: 'hearts', name: 'Ember Hearts', desc: 'Every warden +6 max HP and healed to full.' },
  { id: 'edges', name: 'Sharpened Edges', desc: 'Every warden +2 attack for the rest of the campaign.' },
  { id: 'boots', name: 'Pilgrim Boots', desc: 'Every warden +1 movement for the rest of the campaign.' },
  { id: 'lanterns', name: 'Bright Lanterns', desc: 'Every warden +8% hit chance; abilities recharge 1 turn faster.' },
  { id: 'aegis', name: 'Aegis Oath', desc: 'Guard braces for +5 defence instead of +3, and guarded wardens counter for +2.' },
  { id: 'storm', name: 'Storm Sigil', desc: 'Chain Lightning +3/+2/+2 damage; Wren +2 attack and +1 maximum range.' },
];

export const HELP_LINES = [
  'Click a warden (or Tab) to select. Blue tiles are where they can move;',
  'the dotted line previews the path. Click a tile to move there.',
  'Then Attack, Ability, Wait or Guard (keys 1–4). Red tiles are targets —',
  'hover one to read the forecast: hit %, crit, damage, counter, kill.',
  'X toggles the danger zone: every tile an enemy can strike next turn,',
  'numbered by how many husks can reach it. Red numbers kill wardens.',
  'Guard braces a warden (+3 defence, shield icon) until your next turn.',
  'Terrain: pinewood/ruins/obsidian cover, high rock extends ranged fire,',
  'ember vents add damage but burn, lava blocks, bridges choke, shrine heals.',
  'Flanking: attack with an ally opposite the target for +15% hit, 20% crit.',
  'Odric sets foes Burning (2 dmg/round). Wren\'s lightning arcs to 2 more.',
  'Undo a move with right-click or Esc. E ends the turn. Progress auto-saves:',
  'Continue on the title screen resumes at the current map. H help, P pause.',
  'Every third round an ash storm blinds ranged fire (−12% hit, both sides).',
  'Kills build Momentum (+2% squad hit each, max +10%); a fall breaks it.',
  'Wardens earn XP for kills: 3 XP levels up (+4 max HP, +1 attack), for good.',
  'F cycles animation speed 1×/2×/4×. G toggles grid coordinates (a1–l9).',
];

// Contextual coaching shown in the sidebar; the game teaches itself.
export const TIPS = {
  firstMove: 'Coach: Blue tiles are movement. End in cover (pine/ruin) or press X to check the danger zone first.',
  danger: 'Coach: Numbered red tiles are where husks can strike next turn. The number is how many can reach that tile.',
  guard: 'Coach: A warden who cannot attack well can Guard (4) for +3 defence — perfect for holding a bridge.',
  cultist: 'Coach: The Ash Cultist heals her allies. Focus her down before the brute, or you will fight everyone twice.',
  heart: 'Coach: The Ember Heart pulses for 3 damage within 3 tiles each enemy turn. Hit it from range, then step out.',
  lowHp: 'Coach: A warden is badly hurt — Pell\'s Mend, the shrine, or Guard + retreat keeps them standing.',
  abilityReady: 'Coach: A glowing ability is ready. Stuns, volleys and chain lightning turn whole rounds around.',
  flank: 'Coach: Put an ally on the far side of a husk before attacking: +15% hit and double crit chance.',
};
