// Embergrid Command — game state, input, turn flow, combat resolution,
// enemy phase sequencing, campaign progression, and screenshot staging.
// Rules live in engine.js; drawing lives in render.js; data in data.js.

import { MAPS, SQUAD, CLASSES, BOONS, DIFFICULTIES, TIPS } from './data.js';
import {
  key, manhattan, unitAt, living, reachableTiles, pathTo, rangeOf,
  inRange, forecast, attackTilesFrom, chooseEnemyAction, makeRng,
  seedFromString, computeDanger, chainTargets,
} from './engine.js';
import { draw, layoutButtons, tileAtPixel, tileCenter, VIEW } from './render.js';
import { ensureAudio, sfx, toggleMute, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seedText = params.get('seed') || 'embergrid';

const state = {
  screen: 'title', help: false, paused: false, muted: false,
  mapIndex: 0, mapTitle: '', objective: '', intro: '', grid: null,
  units: [], round: 1, phase: 'player', selected: null, activeUnit: null,
  mode: 'select', reach: null, pathPreview: [], targetTiles: [],
  targetUnits: [], hover: null, hoverUnit: null, hoverBtn: null,
  cursor: { x: 1, y: 4 }, forecastInfo: null, log: [], banner: null,
  floaters: [], particles: [], projectiles: [], shake: 0,
  shrine: null, defendRounds: 0, boonsOffer: [], boonsTaken: [],
  stats: freshStats(), busy: false, endWarned: false, preMove: null,
  rng: makeRng(seedFromString(seedText)),
  squadState: null,
  // R2 systems: chosen difficulty, the danger-zone overlay (X), chain
  // lightning arcs waiting to fade, and the auto-saved campaign.
  difficulty: 'command', dangerOn: false, danger: new Map(),
  chainFx: [], saveInfo: readSaveInfo(), hint: TIPS.firstMove,
  // Weather cycles clear -> ash storm every third round; momentum is
  // the squad's kill streak, worth +2% hit per point (max +10%).
  weather: 'clear', momentum: 0,
  // Player comforts: animation speed (F or the sidebar button) and
  // grid coordinates (G) for calling tiles like a chess board.
  speed: 1, coords: false,
};

function freshStats() {
  return { mapsCleared: 0, rounds: 0, kills: 0, fallen: 0, dealt: 0, taken: 0 };
}

// ------------------------------------------------------------ save / load
// Progress auto-saves at every map briefing (localStorage, this browser
// only). Continue on the title screen resumes that exact campaign:
// difficulty, boons, squad wounds and all. No account, no network.
const SAVE_KEY = 'embergrid-command-save-v2';

function readSaveInfo() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const save = JSON.parse(raw);
    if (!save || typeof save.mapIndex !== 'number' || !save.squadState) return null;
    return save;
  } catch { return null; }
}

function writeSave() {
  try {
    if (!state.squadState || state.staging) return;
    const save = {
      mapIndex: state.mapIndex, difficulty: state.difficulty,
      boonsTaken: state.boonsTaken, squadState: state.squadState,
      stats: state.stats,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    state.saveInfo = save;
  } catch { /* private mode: the campaign simply will not persist */ }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  state.saveInfo = null;
}

function continueCampaign() {
  const save = readSaveInfo();
  if (!save) { sfx('error'); return; }
  state.difficulty = DIFFICULTIES[save.difficulty] ? save.difficulty : 'command';
  state.boonsTaken = save.boonsTaken || [];
  state.squadState = save.squadState;
  state.stats = { ...freshStats(), ...(save.stats || {}) };
  state.rng = makeRng(seedFromString(seedText + ':continue:' + save.mapIndex));
  loadMap(Math.min(save.mapIndex, MAPS.length - 1));
  state.screen = 'brief';
  log('Campaign resumed at ' + state.mapTitle + ' (' +
    DIFFICULTIES[state.difficulty].name + ').');
}

// The coach line under the objective: one contextual tip at a time,
// chosen from what is actually happening on the board right now.
function refreshHint() {
  if (state.screen !== 'battle') return;
  const players = living(state, 'player');
  const heart = state.units.find(u => u.cls === 'heart' && u.hp > 0);
  const cultist = state.units.find(u => u.cls === 'cultist' && u.hp > 0);
  if (players.some(u => u.hp / u.maxHp < 0.32)) state.hint = TIPS.lowHp;
  else if (heart) state.hint = TIPS.heart;
  else if (cultist && state.round <= 3) state.hint = TIPS.cultist;
  else if (state.dangerOn) state.hint = TIPS.danger;
  else if (players.some(u => !u.acted && CLASSES[u.cls].ability && u.cd <= 0) &&
           state.round >= 2) state.hint = TIPS.abilityReady;
  else if (state.mapIndex === 0 && state.round === 1) state.hint = TIPS.firstMove;
  else if (state.round % 2 === 0) state.hint = TIPS.flank;
  else state.hint = TIPS.guard;
}

function refreshDanger() {
  state.danger = computeDanger(state);
  refreshHint();
}

// Every animation wait funnels through here, so the speed setting
// (1x / 2x / 4x) accelerates movement, combat and the enemy phase
// uniformly — no system can forget to respect it.
const sleep = ms => new Promise(r =>
  setTimeout(r, ms / (state.speed || 1)));

function cycleSpeed() {
  state.speed = state.speed >= 4 ? 1 : state.speed * 2;
  sfx('click');
  log('Animation speed ' + state.speed + '× (F cycles 1× → 2× → 4×).');
}

function toggleCoords() {
  state.coords = !state.coords;
  sfx('click');
  log(state.coords
    ? 'Grid coordinates on: columns a–l, rows 1–9.'
    : 'Grid coordinates off.');
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function log(line) {
  state.log.push(line);
  if (state.log.length > 30) state.log.shift();
  statusEl.textContent = line;
}

function banner(text, sub, color) {
  state.banner = { text, sub, color, t: 1.6 };
}

function floater(x, y, text, color, size = 26) {
  const c = tileCenter(x, y);
  state.floaters.push({ x: c.x, y: c.y - 34, text, color, size, life: 1.4 });
}

function burst(x, y, color, n = 16, speed = 130) {
  const c = tileCenter(x, y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    state.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      r: 2 + Math.random() * 3.4, color, life: 0.55 + Math.random() * 0.5,
    });
  }
}

// ---------------------------------------------------------------- campaign

function newCampaign(difficulty) {
  if (difficulty && DIFFICULTIES[difficulty]) state.difficulty = difficulty;
  state.stats = freshStats();
  state.boonsTaken = [];
  state.dangerOn = false;
  state.rng = makeRng(seedFromString(seedText + ':' + Date.now() % 100000));
  state.squadState = SQUAD.map(s => {
    const cls = CLASSES[s.cls];
    return { cls: s.cls, name: s.name, hp: cls.hp, maxHp: cls.hp,
             atkBonus: 0, moveBonus: 0, hitBonus: 0, cdBonus: 0,
             guardBonus: 0, chainBonus: 0 };
  });
  loadMap(0);
  state.screen = 'brief';
  log('New campaign on ' + DIFFICULTIES[state.difficulty].name +
    ' — six wardens, four maps, one first fire to put out.');
}

function makeUnit(id, clsId, name, side, x, y, carry) {
  const cls = CLASSES[clsId];
  // Difficulty scales enemies only; wardens always fight at full strength.
  const diff = side === 'enemy' ? DIFFICULTIES[state.difficulty] : null;
  const maxHp = carry ? carry.maxHp
    : Math.max(1, Math.round(cls.hp * (diff ? diff.enemyHp : 1)));
  return {
    id, cls: clsId, name, side, x, y,
    hp: carry ? Math.min(carry.hp, maxHp) : maxHp,
    maxHp,
    movePts: cls.move + (carry ? carry.moveBonus : 0),
    atk: Math.max(0, cls.atk + (carry ? carry.atkBonus : 0) +
      (carry ? (carry.level || 1) - 1 : 0) +
      (diff && cls.atk > 0 ? diff.enemyAtk : 0)),
    def: cls.def,
    hit: cls.hit + (carry ? carry.hitBonus : 0),
    cdBonus: carry ? carry.cdBonus : 0,
    guardBonus: carry ? carry.guardBonus || 0 : 0,
    chainBonus: carry ? carry.chainBonus || 0 : 0,
    xp: carry ? carry.xp || 0 : 0,
    level: carry ? carry.level || 1 : 1,
    acted: false, cd: 0, stun: 0, burn: 0, guard: false,
    px: 0, py: 0, flash: 0,
  };
}

function loadMap(index) {
  const map = MAPS[index];
  state.mapIndex = index;
  state.mapTitle = map.title;
  state.objective = map.objective;
  state.intro = map.intro;
  state.grid = map.grid.map(row => row.split(''));
  state.round = 1;
  state.phase = 'player';
  state.selected = null;
  state.activeUnit = null;
  state.mode = 'select';
  state.reach = null;
  state.targetTiles = [];
  state.targetUnits = [];
  state.forecastInfo = null;
  state.floaters = [];
  state.particles = [];
  state.projectiles = [];
  state.log = [];
  state.defendRounds = map.kind === 'defend' ? map.rounds : 0;
  state.shrine = null;
  if (map.kind === 'defend') {
    for (let y = 0; y < state.grid.length; y++) {
      const x = state.grid[y].indexOf('S');
      if (x >= 0) state.shrine = { x, y, hp: map.shrineHp, maxHp: map.shrineHp };
    }
  }
  let id = 1;
  state.units = [];
  map.squad.forEach(([x, y], i) => {
    const carry = state.squadState ? state.squadState[i] : null;
    state.units.push(makeUnit(id++, SQUAD[i].cls, SQUAD[i].name, 'player', x, y, carry));
  });
  for (const foe of map.foes) {
    state.units.push(makeUnit(id++, foe.cls, CLASSES[foe.cls].name, 'enemy', foe.at[0], foe.at[1]));
  }
  state.cursor = { x: map.squad[0][0], y: map.squad[0][1] };
  state.chainFx = [];
  state.weather = 'clear';
  state.momentum = 0;
  refreshDanger();
  writeSave();
  log(map.title + ' — ' + map.objective);
}

function saveSquad() {
  const players = state.units.filter(u => u.side === 'player');
  state.squadState = players.map(u => {
    const old = (state.squadState || []).find(s => s.name === u.name) || {};
    return { cls: u.cls, name: u.name, hp: Math.max(1, u.hp), maxHp: u.maxHp,
             atkBonus: old.atkBonus || 0, moveBonus: old.moveBonus || 0,
             hitBonus: old.hitBonus || 0, cdBonus: old.cdBonus || 0,
             guardBonus: old.guardBonus || 0, chainBonus: old.chainBonus || 0,
             xp: u.xp || 0, level: u.level || 1 };
  });
}

function startBattle() {
  state.screen = 'battle';
  state.phase = 'player';
  banner('YOUR TURN', state.objective, '#8fd1ff');
  sfx('turn');
  const first = living(state, 'player')[0];
  if (first) selectUnit(first);
}

// ---------------------------------------------------------------- selection

function selectUnit(unit) {
  state.selected = unit;
  state.activeUnit = unit;
  state.mode = 'select';
  state.preMove = null;
  state.forecastInfo = null;
  state.targetTiles = [];
  state.targetUnits = [];
  state.reach = reachableTiles(state, unit);
  state.cursor = { x: unit.x, y: unit.y };
  updatePathPreview();
  sfx('select');
}

function clearSelection() {
  state.selected = null;
  state.activeUnit = null;
  state.reach = null;
  state.pathPreview = [];
  state.targetTiles = [];
  state.targetUnits = [];
  state.forecastInfo = null;
  state.mode = 'select';
}

function updatePathPreview() {
  const u = state.selected;
  if (!u || !state.reach || state.mode !== 'select') { state.pathPreview = []; return; }
  const dest = state.hover && state.reach.tiles.has(key(state.hover.x, state.hover.y))
    ? state.hover : state.cursor;
  state.pathPreview = dest ? pathTo(state.reach, u, dest.x, dest.y) : [];
}

function nextUnacted() {
  return living(state, 'player').find(u => !u.acted && u.stun <= 0) || null;
}

function finishUnit(unit) {
  unit.acted = true;
  state.endWarned = false;
  refreshDanger();
  if (checkBattleEnd()) return;
  const next = nextUnacted();
  if (next) selectUnit(next);
  else {
    clearSelection();
    log('All wardens have acted — end the turn (E) when ready.');
  }
}

// ---------------------------------------------------------------- movement

async function animateMove(unit, path) {
  if (!path.length) return;
  sfx('move');
  for (const step of path) {
    const from = tileCenter(unit.x, unit.y);
    const to = tileCenter(step.x, step.y);
    const dx = to.x - from.x, dy = to.y - from.y;
    const frames = 7;
    for (let i = 1; i <= frames; i++) {
      unit.px = dx * (i / frames);
      unit.py = dy * (i / frames) - Math.sin((i / frames) * Math.PI) * 7;
      await sleep(24);
    }
    unit.x = step.x; unit.y = step.y;
    unit.px = 0; unit.py = 0;
  }
}

async function playerMoveTo(tile) {
  const u = state.selected;
  if (!u || state.busy) return;
  const path = pathTo(state.reach, u, tile.x, tile.y);
  state.preMove = { x: u.x, y: u.y };
  state.busy = true;
  await animateMove(u, path);
  state.busy = false;
  state.mode = 'moved';
  state.pathPreview = [];
  log(u.name + ' moves. Attack, use an ability, or Wait. (Esc undoes the move)');
}

function undoMove() {
  const u = state.selected;
  if (!u || !state.preMove || u.acted) return false;
  u.x = state.preMove.x; u.y = state.preMove.y;
  state.preMove = null;
  selectUnit(u);
  log(u.name + ' steps back. Choose again.');
  return true;
}

// ---------------------------------------------------------------- combat

// Wardens grow during the campaign: 3 XP (kills, bosses worth more)
// earns a level — +4 max HP, healed 4, +1 attack, for good. Levels
// ride the auto-save and the between-map squad carry, so a veteran
// Bram who levels at the ford is still a veteran at the First Fire.
function gainXp(unit, amount) {
  if (!unit || unit.side !== 'player' || unit.hp <= 0) return;
  unit.xp = (unit.xp || 0) + amount;
  while (unit.xp >= 3) {
    unit.xp -= 3;
    unit.level = (unit.level || 1) + 1;
    unit.maxHp += 4;
    unit.hp = Math.min(unit.maxHp, unit.hp + 4);
    unit.atk += 1;
    floater(unit.x, unit.y, 'LEVEL ' + unit.level + '!', '#ffd98a', 27);
    burst(unit.x, unit.y, '#ffd98a', 26, 150);
    sfx('victory');
    log(unit.name + ' reaches level ' + unit.level +
      ' (+4 max HP, +1 attack)!');
  }
}

function damageUnit(target, amount, source) {
  target.hp -= amount;
  target.flash = 0.9;
  if (source && source.side === 'player') state.stats.dealt += amount;
  if (target.side === 'player') state.stats.taken += amount;
  if (target.hp <= 0) {
    target.hp = 0;
    burst(target.x, target.y, CLASSES[target.cls].color, 26, 170);
    floater(target.x, target.y, 'DEFEATED', '#ffd98a', 24);
    sfx('death');
    if (target.side === 'enemy') {
      state.stats.kills++;
      log(target.name + ' crumbles to ash!');
      // Momentum: every kill sharpens the whole squad (+2% hit each,
      // capped at +10%, decaying one point per round). A fallen
      // warden breaks the streak entirely — protect the roll.
      if (source && source.side === 'player') {
        state.momentum = Math.min(5, state.momentum + 1);
        gainXp(source, target.cls === 'captain' || target.cls === 'heart' ? 3
          : target.cls === 'brute' ? 2 : 1);
      }
    } else {
      state.stats.fallen++;
      state.momentum = 0;
      log(target.name + ' has fallen! The squad\'s momentum breaks.');
    }
  }
}

async function projectile(from, to, color, arc = 0) {
  const a = tileCenter(from.x, from.y);
  const b = tileCenter(to.x, to.y);
  const pr = { x: a.x, y: a.y - 18, vx: 0, vy: 0, color };
  state.projectiles.push(pr);
  const frames = 11;
  for (let i = 1; i <= frames; i++) {
    const f = i / frames;
    pr.x = a.x + (b.x - a.x) * f;
    pr.y = (a.y - 18) + (b.y - 18 - (a.y - 18)) * f - Math.sin(f * Math.PI) * arc;
    pr.vx = (b.x - a.x) / frames * 14;
    pr.vy = (b.y - a.y) / frames * 14;
    await sleep(26);
  }
  state.projectiles = state.projectiles.filter(p => p !== pr);
}

async function lunge(unit, target) {
  const a = tileCenter(unit.x, unit.y);
  const b = tileCenter(target.x, target.y);
  const dx = clamp(b.x - a.x, -30, 30), dy = clamp(b.y - a.y, -30, 30);
  for (let i = 1; i <= 4; i++) {
    unit.px = dx * 0.55 * (i / 4); unit.py = dy * 0.55 * (i / 4);
    await sleep(26);
  }
  unit.px = 0; unit.py = 0;
}

// One attack, fully resolved and narrated. Returns true if it hit.
async function resolveAttack(attacker, target, opts = {}) {
  const f = forecast(state, attacker, target, { noCounter: true });
  const ranged = manhattan(attacker, target) > 1;
  if (attacker.cls === 'archer' || attacker.cls === 'spitter') sfx('bow');
  else if (attacker.cls === 'pyre') sfx('fire');
  else sfx('sword');
  if (ranged) {
    await projectile(attacker, target,
      attacker.cls === 'pyre' ? '#f2822e' : '#ffe9a8',
      attacker.cls === 'archer' ? 46 : 10);
  } else {
    await lunge(attacker, target);
  }
  const roll = state.rng() * 100;
  if (roll >= f.hit) {
    floater(target.x, target.y, 'MISS', '#c9b896', 26);
    sfx('miss');
    const why = f.cover && attacker.cls !== 'pyre'
      ? ' — cover turned the blow (' + f.hit + '% to hit)'
      : ' (' + f.hit + '% to hit)';
    log(attacker.name + ' attacks ' + target.name + ' and misses' + why + '.');
    return false;
  }
  const crit = state.rng() * 100 < f.crit;
  const dmg = crit ? Math.floor(f.dmg * 1.5) : f.dmg;
  damageUnit(target, dmg, attacker);
  floater(target.x, target.y, (crit ? 'CRIT ' : '') + '-' + dmg,
    crit ? '#ffd98a' : '#ff8a75', crit ? 32 : 27);
  burst(target.x, target.y, crit ? '#ffd98a' : '#f2822e', crit ? 22 : 13);
  sfx(crit ? 'crit' : 'hit');
  if (crit) state.shake = 7;
  log(attacker.name + ' hits ' + target.name + ' for ' + dmg +
    (crit ? ' (critical!)' : '') + (f.reasons.length ? ' — ' + f.reasons.join(', ') : '') + '.');
  if (attacker.cls === 'wraith' && target.hp >= 0) {
    const healed = Math.min(attacker.maxHp - attacker.hp, Math.floor(dmg / 2));
    if (healed > 0) {
      attacker.hp += healed;
      floater(attacker.x, attacker.y, '+' + healed, '#6fd3c9', 20);
    }
  }
  if (opts.stun && target.hp > 0) {
    target.stun = 1;
    floater(target.x, target.y, 'STUNNED', '#ffd98a', 22);
    sfx('stun');
    log(target.name + ' is stunned and will skip its next turn!');
  }
  // Odric's fire lingers: Burning ticks for 2 at the start of the
  // victim's own phase, twice. The forecast promised it; here it lands.
  if (f.appliesBurn && target.hp > 0) {
    target.burn = Math.max(target.burn || 0, 2);
    floater(target.x, target.y, 'BURNING', '#f2822e', 20);
    log(target.name + ' is Burning (2 damage at its turn start, 2 rounds).');
  }
  refreshDanger();
  return true;
}

// Guard stance: the warden braces instead of attacking. +3 defence
// (+5 with Aegis Oath) until the start of your next turn, shield icon
// on the board, and the forecast/AI both respect it.
function guardUnit(unit) {
  unit.guard = true;
  const bonus = 3 + (unit.guardBonus || 0);
  floater(unit.x, unit.y, 'GUARD +' + bonus, '#8fd1ff', 22);
  burst(unit.x, unit.y, '#8fd1ff', 12, 80);
  sfx('guard');
  log(unit.name + ' braces behind their guard (+' + bonus +
    ' defence until your next turn).');
  finishUnit(unit);
}

async function attackWithCounter(attacker, target, opts = {}) {
  state.activeUnit = attacker;
  await resolveAttack(attacker, target, opts);
  await sleep(240);
  if (target.hp > 0 && attacker.hp > 0 && inRange(state, target, attacker) &&
      !opts.noCounter) {
    log(target.name + ' counterattacks!');
    await resolveAttack(target, attacker, { noCounter: true });
    await sleep(200);
  }
}

// ---------------------------------------------------------------- actions

function enterTargetMode(kind) {
  const u = state.selected;
  if (!u) return;
  state.mode = kind;
  state.forecastInfo = null;
  if (kind === 'target') {
    state.targetTiles = attackTilesFrom(state, u);
    state.targetUnits = living(state, 'enemy').filter(e => inRange(state, u, e));
    if (!state.targetUnits.length) {
      log('No enemy in ' + CLASSES[u.cls].name + ' range from here.');
      sfx('error');
    }
  } else {
    const ab = CLASSES[u.cls].ability;
    if (!ab || u.cd > 0) { sfx('error'); return; }
    if (ab.id === 'nova') { useNova(u); return; }
    if (ab.id === 'mend') {
      state.targetUnits = living(state, 'player').filter(a => manhattan(u, a) <= 3);
      state.targetTiles = state.targetUnits.map(a => ({ x: a.x, y: a.y }));
      log('Mend: choose an ally within 3 tiles.');
    } else if (ab.id === 'volley') {
      state.targetTiles = [];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
        const d = Math.abs(x - u.x) + Math.abs(y - u.y);
        if (d >= 2 && d <= 4) state.targetTiles.push({ x, y });
      }
      state.targetUnits = [];
      log('Rain Volley: choose the centre tile (3×3, 5 damage).');
    } else {
      state.targetTiles = attackTilesFrom(state, u);
      state.targetUnits = living(state, 'enemy').filter(e => inRange(state, u, e));
      log(ab.name + ': choose a target.');
    }
  }
}

function spendAbility(u) {
  const ab = CLASSES[u.cls].ability;
  u.cd = Math.max(1, ab.cd - (u.cdBonus || 0));
}

async function useNova(u) {
  if (state.busy) return;
  state.busy = true;
  spendAbility(u);
  sfx('fire');
  banner('CINDER NOVA', 'Odric lets the fire out', '#f2822e');
  for (const e of living(state, 'enemy').filter(e => manhattan(u, e) === 1)) {
    damageUnit(e, 7, u);
    if (e.hp > 0) e.burn = Math.max(e.burn || 0, 2);
    floater(e.x, e.y, '-7 BURN', '#f2822e', 25);
    burst(e.x, e.y, '#f2822e', 20, 160);
  }
  burst(u.x, u.y, '#ffd98a', 30, 200);
  state.shake = 6;
  log('Cinder Nova burns every adjacent husk for 7!');
  await sleep(650);
  state.busy = false;
  finishUnit(u);
}

async function useAbilityOn(u, tile) {
  const ab = CLASSES[u.cls].ability;
  if (state.busy) return;
  state.busy = true;
  spendAbility(u);
  state.forecastInfo = null;
  if (ab.id === 'mend') {
    const ally = unitAt(state, tile.x, tile.y);
    const healed = Math.min(ally.maxHp - ally.hp, 10);
    ally.hp += healed;
    floater(ally.x, ally.y, '+' + healed + ' HP', '#7ed957', 26);
    burst(ally.x, ally.y, '#ffe9a8', 18, 90);
    sfx('heal');
    log('Pell mends ' + ally.name + ' for ' + healed + ' HP.');
    await sleep(550);
  } else if (ab.id === 'volley') {
    sfx('bow');
    banner('RAIN VOLLEY', 'Ila darkens the sky', '#8fd14f');
    const hits = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const tx = tile.x + dx, ty = tile.y + dy;
      projectile(u, { x: tx, y: ty }, '#ffe9a8', 70);
      const e = unitAt(state, tx, ty);
      if (e && e.side === 'enemy') hits.push(e);
    }
    await sleep(420);
    for (const e of hits) {
      damageUnit(e, 5, u);
      floater(e.x, e.y, '-5', '#c8f29a', 25);
      burst(e.x, e.y, '#8fd14f', 12, 120);
    }
    log('Rain Volley strikes ' + hits.length + ' husk(s) for 5 each.');
    await sleep(500);
  } else if (ab.id === 'chain') {
    // Wren calls the sky down: 6 to the chosen foe, then the lightning
    // arcs to the nearest enemy within 2 tiles (4), and once more (3).
    // Storm Sigil raises every jump. Arcs stay drawn for a beat so the
    // player can read exactly who got struck and why.
    const first = unitAt(state, tile.x, tile.y);
    const chain = chainTargets(state, first);
    const base = [6, 4, 3];
    const sigil = u.chainBonus || 0;
    sfx('chain');
    banner('CHAIN LIGHTNING', 'Wren reads the sky aloud', '#b79cff');
    let from = { x: u.x, y: u.y };
    for (let i = 0; i < chain.length; i++) {
      const victim = chain[i];
      const dmg = base[i] + (i === 0 ? sigil : Math.ceil(sigil * 0.66));
      state.chainFx.push({
        x1: from.x, y1: from.y, x2: victim.x, y2: victim.y, life: 1.1,
      });
      await sleep(210);
      damageUnit(victim, dmg, u);
      floater(victim.x, victim.y, '-' + dmg + ' ⚡', '#d6c2ff', 26);
      burst(victim.x, victim.y, '#b79cff', 18, 150);
      state.shake = Math.max(state.shake, 3);
      from = { x: victim.x, y: victim.y };
    }
    log('Chain Lightning strikes ' + chain.map(c => c.name).join(' → ') + '!');
    await sleep(520);
  } else if (ab.id === 'slam') {
    const target = unitAt(state, tile.x, tile.y);
    log('Bram winds up a Shield Slam…');
    await attackWithCounter(u, target, { stun: true });
  } else if (ab.id === 'skewer') {
    const target = unitAt(state, tile.x, tile.y);
    const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
    const step = Math.abs(target.x - u.x) >= Math.abs(target.y - u.y)
      ? { x: dx, y: 0 } : { x: 0, y: dy };
    const behind = unitAt(state, target.x + step.x, target.y + step.y);
    await attackWithCounter(u, target);
    if (behind && behind.side === 'enemy' && behind.hp > 0) {
      log('The spear carries through into ' + behind.name + '!');
      damageUnit(behind, 5, u);
      floater(behind.x, behind.y, '-5 pierce', '#4fc3d9', 23);
      burst(behind.x, behind.y, '#4fc3d9', 14, 130);
      await sleep(450);
    }
  }
  state.busy = false;
  finishUnit(u);
}

async function playerAttack(target) {
  const u = state.selected;
  if (!u || state.busy) return;
  state.busy = true;
  state.forecastInfo = null;
  await attackWithCounter(u, target);
  state.busy = false;
  finishUnit(u);
}

// ---------------------------------------------------------------- turn flow

function terrainTurnEffects(units) {
  for (const u of units) {
    if (u.hp <= 0) continue;
    // Burning ticks first, at the start of the victim's own phase.
    if (u.burn > 0) {
      u.burn--;
      damageUnit(u, 2, null);
      floater(u.x, u.y, '-2 burn', '#f2822e', 20);
      burst(u.x, u.y, '#f2822e', 10, 90);
      log(u.name + ' burns (-2)' + (u.burn ? ', still alight.' : ', flames out.'));
      if (u.hp <= 0) continue;
    }
    const kind = state.grid[u.y][u.x];
    if (kind === '*') {
      damageUnit(u, 2, null);
      floater(u.x, u.y, '-2 burn', '#f2822e', 20);
      log(u.name + ' is scorched by the ember vent (-2).');
    } else if (kind === 'S') {
      const healed = Math.min(u.maxHp - u.hp, 4);
      if (healed > 0) {
        u.hp += healed;
        floater(u.x, u.y, '+' + healed, '#ffe9a8', 20);
        log('The shrine lantern mends ' + u.name + ' (+' + healed + ').');
      }
    }
  }
}

async function endPlayerTurn() {
  if (state.busy || state.phase !== 'player') return;
  const unacted = living(state, 'player').filter(u => !u.acted);
  if (unacted.length && !state.endWarned) {
    state.endWarned = true;
    log(unacted.length + ' warden(s) can still act — press End Turn again to confirm.');
    sfx('error');
    return;
  }
  state.endWarned = false;
  clearSelection();
  state.phase = 'enemy';
  banner('ENEMY TURN', 'The husks advance…', '#ff9d8a');
  sfx('enemyTurn');
  await sleep(950);
  await runEnemyPhase();
}

async function runEnemyPhase() {
  terrainTurnEffects(living(state, 'enemy'));
  if (checkBattleEnd()) return;
  // The Ember Heart beats: every warden within 3 tiles is scorched.
  // The danger overlay draws this ring, so it is never a surprise.
  const heart = state.units.find(u => u.cls === 'heart' && u.hp > 0);
  if (heart) {
    const caught = living(state, 'player').filter(u => manhattan(u, heart) <= 3);
    if (caught.length) {
      banner('EMBER PULSE', 'The first fire beats — ' + caught.length + ' warden(s) scorched', '#ff7847');
      sfx('pulse');
      state.shake = 6;
      for (const u of caught) {
        damageUnit(u, 3, heart);
        floater(u.x, u.y, '-3 pulse', '#ff7847', 22);
        burst(u.x, u.y, '#ff7847', 14, 120);
      }
      log('The Ember Heart pulses: ' + caught.map(u => u.name).join(', ') + ' take 3 fire damage.');
      await sleep(700);
      if (checkBattleEnd()) return;
    }
  }
  for (const foe of living(state, 'enemy')) {
    if (state.screen !== 'battle') return;
    if (foe.hp <= 0) continue;
    state.activeUnit = foe;
    if (foe.stun > 0) {
      foe.stun--;
      floater(foe.x, foe.y, 'STUNNED', '#ffd98a', 22);
      log(foe.name + ' is stunned and loses its turn.');
      await sleep(650);
      continue;
    }
    const plan = chooseEnemyAction(state, foe, state.rng);
    const reach = reachableTiles(state, foe);
    const path = pathTo(reach, foe, plan.dest.x, plan.dest.y);
    state.busy = true;
    await animateMove(foe, path);
    if (plan.shrine && state.shrine && state.shrine.hp > 0) {
      await lunge(foe, state.shrine);
      state.shrine.hp -= 6;
      floater(state.shrine.x, state.shrine.y, '-6 shrine', '#ffe9a8', 24);
      burst(state.shrine.x, state.shrine.y, '#ffe9a8', 18, 140);
      sfx('hit');
      log(foe.name + ' batters the shrine lantern (' +
        Math.max(0, state.shrine.hp) + '/' + state.shrine.maxHp + ')!');
      await sleep(420);
    } else if (plan.heal && plan.heal.hp > 0) {
      // The cultist tends her flock instead of attacking.
      const healed = Math.min(8, plan.heal.maxHp - plan.heal.hp);
      plan.heal.hp += healed;
      floater(plan.heal.x, plan.heal.y, '+' + healed + ' tended', '#d9a05b', 22);
      burst(plan.heal.x, plan.heal.y, '#d9a05b', 14, 90);
      sfx('heal');
      log(foe.name + ' tends ' + plan.heal.name + ' (+' + healed + ' HP). Kill the cultist!');
      await sleep(520);
    } else if (plan.target && plan.target.hp > 0) {
      await attackWithCounter(foe, plan.target);
    } else {
      await sleep(220);
    }
    state.busy = false;
    if (checkBattleEnd()) return;
    await sleep(180);
  }
  state.activeUnit = null;
  startPlayerRound();
}

function startPlayerRound() {
  const map = MAPS[state.mapIndex];
  state.round++;
  state.stats.rounds++;
  // Weather: an ash storm rolls in every third round and blinds
  // ranged fire (-12% hit beyond melee) for both sides. Momentum
  // decays by one each round, so the streak must be fed with kills.
  const newWeather = state.round % 3 === 0 ? 'ashstorm' : 'clear';
  if (newWeather !== state.weather) {
    state.weather = newWeather;
    if (newWeather === 'ashstorm') {
      banner('ASH STORM', 'Ranged attacks suffer −12% hit this round', '#c9b896');
      log('An ash storm rolls over the field: ranged fire is blinded (−12% hit).');
      sfx('pulse');
    } else {
      log('The ash storm passes; the air clears.');
    }
  }
  if (state.momentum > 0) state.momentum--;
  if (map.reinforcements) {
    for (const wave of map.reinforcements) {
      if (wave.round === state.round) {
        let id = Math.max(...state.units.map(u => u.id)) + 1;
        for (const foe of wave.foes) {
          if (!unitAt(state, foe.at[0], foe.at[1])) {
            state.units.push(makeUnit(id++, foe.cls, CLASSES[foe.cls].name,
              'enemy', foe.at[0], foe.at[1]));
            burst(foe.at[0], foe.at[1], '#9b8ec4', 20, 130);
          }
        }
        banner('REINFORCEMENTS', 'More husks slip from the treeline!', '#ff9d8a');
        log('Enemy reinforcements arrive!');
        sfx('enemyTurn');
      }
    }
  }
  if (state.defendRounds && state.round > state.defendRounds) {
    mapCleared('The shrine lantern still burns at dawn!');
    return;
  }
  state.phase = 'player';
  for (const u of living(state, 'player')) {
    u.acted = false;
    u.guard = false; // the brace held through the enemy turn; now it drops
    if (u.cd > 0) u.cd--;
  }
  terrainTurnEffects(living(state, 'player'));
  refreshDanger();
  if (checkBattleEnd()) return;
  banner('YOUR TURN', 'Round ' + state.round + ' — ' + state.objective, '#8fd1ff');
  sfx('turn');
  const first = nextUnacted();
  if (first) selectUnit(first);
}

function checkBattleEnd() {
  if (state.screen !== 'battle') return true;
  if (!living(state, 'player').length) {
    campaignEnd(false, 'Every warden has fallen.');
    return true;
  }
  if (state.shrine && state.shrine.hp <= 0) {
    campaignEnd(false, 'The shrine lantern shatters.');
    return true;
  }
  const map = MAPS[state.mapIndex];
  if (map.kind === 'boss') {
    const boss = state.units.find(u => u.cls === (map.bossCls || 'captain'));
    if (boss && boss.hp <= 0) {
      mapCleared(map.bossCls === 'heart'
        ? 'The Ember Heart cracks — the first fire goes out!'
        : 'Captain Vess is ash on the wind!');
      return true;
    }
  } else if (!living(state, 'enemy').length) {
    mapCleared('Every husk is ash. The ford is quiet.');
    return true;
  }
  return false;
}

function mapCleared(message) {
  state.stats.mapsCleared = Math.max(state.stats.mapsCleared, state.mapIndex + 1);
  state.stats.rounds += 0;
  saveSquad();
  // Wardens are dragged back and patched up between maps.
  for (const s of state.squadState) {
    s.maxHp += 2;
    s.hp = clamp(Math.max(s.hp, Math.ceil(s.maxHp / 2)) + 6, 1, s.maxHp);
  }
  log(message);
  if (state.mapIndex >= MAPS.length - 1) {
    campaignEnd(true, message);
    return;
  }
  sfx('victory');
  banner('MAP CLEARED', message, '#7ed957');
  const pool = [...BOONS];
  state.boonsOffer = [];
  for (let i = 0; i < 3; i++) {
    const idx = Math.floor(state.rng() * pool.length);
    state.boonsOffer.push(pool.splice(idx, 1)[0]);
  }
  state.screen = 'boon';
  clearSelection();
}

function applyBoon(boon) {
  state.boonsTaken.push(boon.name);
  for (const s of state.squadState) {
    if (boon.id === 'hearts') { s.maxHp += 6; s.hp = s.maxHp; }
    if (boon.id === 'edges') s.atkBonus += 2;
    if (boon.id === 'boots') s.moveBonus += 1;
    if (boon.id === 'lanterns') { s.hitBonus += 8; s.cdBonus += 1; }
    if (boon.id === 'aegis') s.guardBonus = (s.guardBonus || 0) + 2;
    if (boon.id === 'storm' && s.cls === 'storm') {
      s.chainBonus = (s.chainBonus || 0) + 3;
      s.atkBonus += 2;
    }
  }
  log('Boon chosen: ' + boon.name + '.');
  sfx('heal');
  loadMap(state.mapIndex + 1);
  state.screen = 'brief';
}

// Final score: maps, kills and damage, scaled by difficulty, docked
// for fallen wardens and slow campaigns. Shown on the end screen.
function campaignScore() {
  const s = state.stats;
  const base = s.mapsCleared * 1000 + s.kills * 60 + s.dealt * 2 -
    s.fallen * 350 - s.rounds * 12;
  return Math.max(0, base) * DIFFICULTIES[state.difficulty].scoreMult;
}

function campaignEnd(won, message) {
  log(message);
  state.screen = won ? 'victory' : 'defeat';
  state.finalScore = campaignScore();
  clearSelection();
  clearSave();
  sfx(won ? 'victory' : 'defeat');
}

// ---------------------------------------------------------------- input

function toViewCoords(event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / VIEW.w, rect.height / VIEW.h);
  const ox = (rect.width - VIEW.w * scale) / 2;
  const oy = (rect.height - VIEW.h * scale) / 2;
  return {
    x: (event.clientX - rect.left - ox) / scale,
    y: (event.clientY - rect.top - oy) / scale,
  };
}

function buttonAt(px, py) {
  return layoutButtons(state).find(b =>
    px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
}

function updateHover(px, py) {
  const btn = buttonAt(px, py);
  state.hoverBtn = btn ? btn.id : null;
  state.hover = tileAtPixel(px, py);
  state.hoverUnit = state.hover ? unitAt(state.hover.x, state.hover.y) : null;
  updateForecast();
  updatePathPreview();
}

function updateForecast() {
  state.forecastInfo = null;
  const u = state.selected;
  if (!u || state.phase !== 'player') return;
  if ((state.mode === 'target' || state.mode === 'ability') && state.hoverUnit &&
      state.hoverUnit.side === 'enemy' && inRange(state, u, state.hoverUnit)) {
    state.forecastInfo = {
      attacker: u, target: state.hoverUnit,
      f: forecast(state, u, state.hoverUnit),
      // Chain preview: exactly who the lightning would leap to.
      chain: state.mode === 'ability' && CLASSES[u.cls].ability &&
        CLASSES[u.cls].ability.id === 'chain'
        ? chainTargets(state, state.hoverUnit) : null,
    };
  }
}

function toggleDanger() {
  state.dangerOn = !state.dangerOn;
  refreshDanger();
  sfx('click');
  log(state.dangerOn
    ? 'Danger zone on: numbered tiles are where husks can strike next turn.'
    : 'Danger zone off.');
}

function pressButton(id) {
  ensureAudio();
  sfx('click');
  if (id === 'start') newCampaign();
  else if (id.startsWith('diff:')) {
    state.difficulty = id.slice(5);
    log('Difficulty: ' + DIFFICULTIES[state.difficulty].name + ' — ' +
      DIFFICULTIES[state.difficulty].desc);
  }
  else if (id === 'continue') continueCampaign();
  else if (id === 'dangerbtn') toggleDanger();
  else if (id === 'speedbtn') cycleSpeed();
  else if (id === 'coordsbtn') toggleCoords();
  else if (id === 'help' || id === 'helpbtn') state.help = true;
  else if (id === 'closehelp') state.help = false;
  else if (id === 'deploy') startBattle();
  else if (id === 'again') { state.screen = 'title'; loadTitleBackdrop(); }
  else if (id.startsWith('boon:')) {
    const boon = state.boonsOffer.find(b => 'boon:' + b.id === id);
    if (boon) applyBoon(boon);
  } else if (id === 'act:attack') enterTargetMode('target');
  else if (id === 'act:ability') enterTargetMode('ability');
  else if (id === 'act:guard') {
    if (state.selected && !state.busy) guardUnit(state.selected);
  } else if (id === 'act:wait') {
    if (state.selected) { log(state.selected.name + ' waits, watching.'); finishUnit(state.selected); }
  } else if (id === 'endturn') endPlayerTurn();
  else if (id === 'mutebtn') state.muted = toggleMute();
  else if (id === 'resume') state.paused = false;
  else if (id === 'restart') { state.paused = false; newCampaign(); }
  else if (id === 'quit') { state.paused = false; state.screen = 'title'; loadTitleBackdrop(); }
}

function clickTile(tile) {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.busy) return;
  const u = state.selected;
  const occupant = unitAt(state, tile.x, tile.y);
  if (state.mode === 'target') {
    if (occupant && occupant.side === 'enemy' && inRange(state, u, occupant)) {
      playerAttack(occupant);
    } else sfx('error');
    return;
  }
  if (state.mode === 'ability') {
    const ab = CLASSES[u.cls].ability;
    if (ab.id === 'mend') {
      if (occupant && occupant.side === 'player' && manhattan(u, occupant) <= 3) {
        useAbilityOn(u, tile);
      } else sfx('error');
    } else if (ab.id === 'volley') {
      const d = manhattan(u, tile);
      if (d >= 2 && d <= 4) useAbilityOn(u, tile);
      else sfx('error');
    } else if (occupant && occupant.side === 'enemy' && inRange(state, u, occupant)) {
      useAbilityOn(u, tile);
    } else sfx('error');
    return;
  }
  if (state.mode === 'moved') {
    if (occupant && occupant.side === 'enemy' && inRange(state, u, occupant)) {
      playerAttack(occupant);
    } else if (occupant && occupant.side === 'player' && !occupant.acted && occupant !== u) {
      log(u.name + ' still has an action — Attack, Ability or Wait first.');
      sfx('error');
    }
    return;
  }
  // mode 'select'
  if (occupant && occupant.side === 'player') {
    if (!occupant.acted) selectUnit(occupant);
    else { state.hoverUnit = occupant; log(occupant.name + ' has already acted this round.'); }
    return;
  }
  if (u && state.reach && state.reach.tiles.has(key(tile.x, tile.y))) {
    if (tile.x === u.x && tile.y === u.y) {
      state.preMove = { x: u.x, y: u.y };
      state.mode = 'moved';
      log(u.name + ' holds position. Attack, Ability or Wait.');
    } else {
      playerMoveTo(tile);
    }
  } else if (occupant && occupant.side === 'enemy') {
    state.hoverUnit = occupant;
    log(occupant.name + ': HP ' + occupant.hp + '/' + occupant.maxHp +
      ', move ' + occupant.movePts + ', range ' +
      CLASSES[occupant.cls].range.join('–') + '.');
  }
}

canvas.addEventListener('pointermove', event => {
  const p = toViewCoords(event);
  updateHover(p.x, p.y);
});

canvas.addEventListener('pointerdown', event => {
  ensureAudio();
  const p = toViewCoords(event);
  updateHover(p.x, p.y);
  if (event.button === 2) {
    if (!undoMove() && (state.mode === 'target' || state.mode === 'ability')) {
      state.mode = 'moved';
      state.targetTiles = [];
      state.forecastInfo = null;
    }
    return;
  }
  const btn = buttonAt(p.x, p.y);
  if (btn) { pressButton(btn.id); return; }
  if (state.help || state.paused) return;
  const tile = tileAtPixel(p.x, p.y);
  if (tile) {
    state.cursor = tile;
    clickTile(tile);
  }
});

canvas.addEventListener('contextmenu', event => event.preventDefault());

window.addEventListener('keydown', event => {
  const k = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab', ' '].includes(k)) {
    event.preventDefault();
  }
  ensureAudio();
  if (k === 'm') { state.muted = toggleMute(); return; }
  if (k === 'h') { state.help = !state.help; return; }
  if (state.help) {
    if (k === 'escape') state.help = false;
    return;
  }
  if (k === 'p') {
    if (state.screen === 'battle') state.paused = !state.paused;
    return;
  }
  if (state.paused) {
    if (k === 'escape') state.paused = false;
    return;
  }
  if (state.screen === 'title') {
    if (k === 'enter' || k === ' ') newCampaign();
    return;
  }
  if (state.screen === 'brief') {
    if (k === 'enter' || k === ' ') startBattle();
    return;
  }
  if (state.screen === 'boon') {
    const idx = ['1', '2', '3'].indexOf(k);
    if (idx >= 0 && state.boonsOffer[idx]) applyBoon(state.boonsOffer[idx]);
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat') {
    if (k === 'enter' || k === ' ') { state.screen = 'title'; loadTitleBackdrop(); }
    return;
  }
  if (state.screen !== 'battle') return;
  const dirs = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
                 arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (dirs[k]) {
    state.cursor = {
      x: clamp(state.cursor.x + dirs[k][0], 0, 11),
      y: clamp(state.cursor.y + dirs[k][1], 0, 8),
    };
    state.hover = state.cursor;
    state.hoverUnit = unitAt(state.cursor.x, state.cursor.y);
    updateForecast();
    updatePathPreview();
    return;
  }
  if (k === 'tab') {
    const ready = living(state, 'player').filter(u => !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(state.selected);
      selectUnit(ready[(idx + 1) % ready.length]);
    }
    return;
  }
  if (k === 'e') { endPlayerTurn(); return; }
  if (k === 'x') { toggleDanger(); return; }
  if (k === 'f') { cycleSpeed(); return; }
  if (k === 'g') { toggleCoords(); return; }
  if (k === 'escape') {
    if (!undoMove() && (state.mode === 'target' || state.mode === 'ability')) {
      state.mode = 'moved';
      state.targetTiles = [];
      state.forecastInfo = null;
    } else if (state.mode === 'select') state.paused = true;
    return;
  }
  if (state.mode === 'moved' || state.mode === 'target' || state.mode === 'ability') {
    if (k === '1') { enterTargetMode('target'); return; }
    if (k === '2') { enterTargetMode('ability'); return; }
    if (k === '3' && state.selected) {
      log(state.selected.name + ' waits, watching.');
      finishUnit(state.selected);
      return;
    }
    if (k === '4' && state.selected && !state.busy) {
      guardUnit(state.selected);
      return;
    }
  }
  if (k === 'enter' || k === ' ') {
    state.hover = state.cursor;
    state.hoverUnit = unitAt(state.cursor.x, state.cursor.y);
    clickTile(state.cursor);
  }
});

// ---------------------------------------------------------------- staging
// ?shot=cover|title|move|boon renders a real, staged battle state for the
// screenshots the maker takes in a browser. Same code paths as play.

function loadTitleBackdrop() {
  if (!state.squadState) {
    state.squadState = SQUAD.map(s => {
      const cls = CLASSES[s.cls];
      return { cls: s.cls, name: s.name, hp: cls.hp, maxHp: cls.hp,
               atkBonus: 0, moveBonus: 0, hitBonus: 0, cdBonus: 0,
               guardBonus: 0, chainBonus: 0 };
    });
  }
  loadMap(0);
}

function place(unit, x, y, hp) {
  unit.x = x; unit.y = y;
  if (hp) unit.hp = hp;
}

function stageShot(shot) {
  state.rng = makeRng(seedFromString(seedText));
  state.staging = true; // screenshots never write a real save
  if (shot === 'title') {
    loadTitleBackdrop();
    state.screen = 'title';
    // Show the Continue row exactly as a returning player sees it.
    state.saveInfo = { mapIndex: 2, difficulty: 'command' };
    return;
  }
  if (shot === 'boon') {
    loadTitleBackdrop();
    // The two new boons flank an old favourite: Aegis, Storm, Hearts.
    state.boonsOffer = [BOONS[4], BOONS[5], BOONS[0]];
    state.boonsTaken = ['Sharpened Edges'];
    state.screen = 'boon';
    return;
  }
  if (shot === 'move') {
    // Danger-zone planning: blue movement over numbered red threat
    // tiles, Bram already Guarding the ford, Wren covering the flank.
    loadTitleBackdrop();
    state.screen = 'battle';
    state.round = 2;
    state.dangerOn = true;
    const [bram, sef, ila, odric, pell, wren] =
      state.units.filter(u => u.side === 'player');
    place(bram, 3, 4); place(sef, 2, 3, 19); place(ila, 1, 4);
    place(odric, 2, 6, 15); place(pell, 1, 6); place(wren, 0, 5);
    bram.guard = true; bram.acted = true;
    const foes = state.units.filter(u => u.side === 'enemy');
    place(foes[0], 6, 4, 12); place(foes[1], 7, 5); place(foes[2], 9, 4);
    place(foes[3], 10, 2); place(foes[4], 6, 7, 10); place(foes[5], 7, 1, 14);
    place(foes[6], 10, 6);
    foes[0].burn = 1;
    log('Round 2 — Bram Guards the ford (+3 defence, shield icon).');
    log('Danger zone (X): numbers show how many husks can strike each tile.');
    log('Blue tiles are Sef\'s movement; the dotted line previews his path.');
    refreshDanger();
    selectUnit(sef);
    state.hover = { x: 3, y: 3 };
    state.cursor = { x: 3, y: 3 };
    updatePathPreview();
    return;
  }
  // cover: the finale. Map 4 across the lava channel, Wren's Chain
  // Lightning forecast on the Ember Heart, danger zone showing the
  // pulse ring, Bram Guarding the bridge, a husk still Burning.
  loadTitleBackdrop();
  loadMap(3);
  state.screen = 'battle';
  state.round = 4;
  state.dangerOn = true;
  state.momentum = 3;
  state.stats.mapsCleared = 3;
  state.boonsTaken = ['Sharpened Edges', 'Aegis Oath'];
  const [bram, sef, ila, odric, pell, wren] =
    state.units.filter(u => u.side === 'player');
  place(bram, 6, 2, 26); place(sef, 5, 3, 20); place(ila, 4, 1);
  place(odric, 5, 5, 14); place(pell, 4, 6, 18); place(wren, 8, 3);
  bram.guard = true; bram.acted = true; bram.guardBonus = 2;
  bram.level = 3; bram.xp = 1; wren.level = 2; wren.xp = 2; ila.xp = 2;
  odric.acted = true;
  const heart = state.units.find(u => u.cls === 'heart');
  place(heart, 10, 4, 41);
  const brute = state.units.find(u => u.cls === 'brute');
  place(brute, 9, 4, 27); brute.burn = 2;
  const foes = state.units.filter(u => u.side === 'enemy');
  const husks = foes.filter(u => u.cls === 'husk');
  place(husks[0], 9, 2, 11); place(husks[1], 9, 6, 14);
  place(husks[2], 7, 4, 9); husks[2].stun = 1;
  log('Round 4 — across the lava, the Ember Heart still beats (41 HP).');
  log('Bram Guards the basalt bridge; Odric left the brute Burning.');
  log('Wren lines up Chain Lightning: forecast shows every arc target.');
  refreshDanger();
  selectUnit(wren);
  state.mode = 'ability';
  state.targetTiles = attackTilesFrom(state, wren);
  state.targetUnits = living(state, 'enemy').filter(e => inRange(state, wren, e));
  state.hover = { x: heart.x, y: heart.y };
  state.hoverUnit = heart;
  state.cursor = { x: heart.x, y: heart.y };
  state.forecastInfo = {
    attacker: wren, target: heart,
    f: forecast(state, wren, heart),
    chain: chainTargets(state, heart),
  };
  // A frozen arc so the cover shows the lightning mid-leap.
  state.chainFx = [
    { x1: wren.x, y1: wren.y, x2: heart.x, y2: heart.y, life: 9 },
    { x1: heart.x, y1: heart.y, x2: brute.x, y2: brute.y, life: 9 },
  ];
}

// ---------------------------------------------------------------- loop

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.paused) {
    for (const f of state.floaters) { f.y -= dt * 34; f.life -= dt; }
    state.floaters = state.floaters.filter(f => f.life > 0);
    for (const arc of state.chainFx) arc.life -= dt;
    state.chainFx = state.chainFx.filter(a => a.life > 0);
    for (const p of state.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt;
    }
    state.particles = state.particles.filter(p => p.life > 0);
    for (const u of state.units) if (u.flash > 0) u.flash -= dt * 2.4;
    if (state.banner) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);
  }
  const scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#14101d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - VIEW.w * scale) / 2, (canvas.height - VIEW.h * scale) / 2);
  draw(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}

const shot = params.get('shot');
if (shot) stageShot(shot);
else {
  loadTitleBackdrop();
  state.screen = 'title';
}
state.muted = isMuted();
requestAnimationFrame(frame);
