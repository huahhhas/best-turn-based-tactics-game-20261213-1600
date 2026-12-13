// Embergrid Command — game state, input, turn flow, combat resolution,
// enemy phase sequencing, campaign progression, and screenshot staging.
// Rules live in engine.js; drawing lives in render.js; data in data.js.

import { MAPS, SQUAD, CLASSES, BOONS } from './data.js';
import {
  key, manhattan, unitAt, living, reachableTiles, pathTo, rangeOf,
  inRange, forecast, attackTilesFrom, chooseEnemyAction, makeRng,
  seedFromString,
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
};

function freshStats() {
  return { mapsCleared: 0, rounds: 0, kills: 0, fallen: 0, dealt: 0, taken: 0 };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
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

function newCampaign() {
  state.stats = freshStats();
  state.boonsTaken = [];
  state.rng = makeRng(seedFromString(seedText + ':' + Date.now() % 100000));
  state.squadState = SQUAD.map(s => {
    const cls = CLASSES[s.cls];
    return { cls: s.cls, name: s.name, hp: cls.hp, maxHp: cls.hp,
             atkBonus: 0, moveBonus: 0, hitBonus: 0, cdBonus: 0 };
  });
  loadMap(0);
  state.screen = 'brief';
}

function makeUnit(id, clsId, name, side, x, y, carry) {
  const cls = CLASSES[clsId];
  return {
    id, cls: clsId, name, side, x, y,
    hp: carry ? carry.hp : cls.hp,
    maxHp: carry ? carry.maxHp : cls.hp,
    movePts: cls.move + (carry ? carry.moveBonus : 0),
    atk: cls.atk + (carry ? carry.atkBonus : 0),
    def: cls.def,
    hit: cls.hit + (carry ? carry.hitBonus : 0),
    cdBonus: carry ? carry.cdBonus : 0,
    acted: false, cd: 0, stun: 0, px: 0, py: 0, flash: 0,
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
  log(map.title + ' — ' + map.objective);
}

function saveSquad() {
  const players = state.units.filter(u => u.side === 'player');
  state.squadState = players.map(u => {
    const old = state.squadState.find(s => s.name === u.name) || {};
    return { cls: u.cls, name: u.name, hp: Math.max(1, u.hp), maxHp: u.maxHp,
             atkBonus: old.atkBonus || 0, moveBonus: old.moveBonus || 0,
             hitBonus: old.hitBonus || 0, cdBonus: old.cdBonus || 0 };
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
    } else {
      state.stats.fallen++;
      log(target.name + ' has fallen!');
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
  return true;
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
    floater(e.x, e.y, '-7', '#f2822e', 27);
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
    if (u.cd > 0) u.cd--;
  }
  terrainTurnEffects(living(state, 'player'));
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
    const captain = state.units.find(u => u.cls === 'captain');
    if (captain && captain.hp <= 0) {
      mapCleared('Captain Vess is ash on the wind!');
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
  }
  log('Boon chosen: ' + boon.name + '.');
  sfx('heal');
  loadMap(state.mapIndex + 1);
  state.screen = 'brief';
}

function campaignEnd(won, message) {
  log(message);
  state.screen = won ? 'victory' : 'defeat';
  clearSelection();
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
    };
  }
}

function pressButton(id) {
  ensureAudio();
  sfx('click');
  if (id === 'start') newCampaign();
  else if (id === 'help' || id === 'helpbtn') state.help = true;
  else if (id === 'closehelp') state.help = false;
  else if (id === 'deploy') startBattle();
  else if (id === 'again') { state.screen = 'title'; loadTitleBackdrop(); }
  else if (id.startsWith('boon:')) {
    const boon = state.boonsOffer.find(b => 'boon:' + b.id === id);
    if (boon) applyBoon(boon);
  } else if (id === 'act:attack') enterTargetMode('target');
  else if (id === 'act:ability') enterTargetMode('ability');
  else if (id === 'act:wait') {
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
               atkBonus: 0, moveBonus: 0, hitBonus: 0, cdBonus: 0 };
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
  if (shot === 'title') {
    loadTitleBackdrop();
    state.screen = 'title';
    return;
  }
  if (shot === 'boon') {
    loadTitleBackdrop();
    state.boonsOffer = [BOONS[0], BOONS[1], BOONS[3]];
    state.screen = 'boon';
    return;
  }
  if (shot === 'move') {
    loadTitleBackdrop();
    state.screen = 'battle';
    state.round = 2;
    const [bram, sef, ila, odric, pell] = state.units.filter(u => u.side === 'player');
    place(bram, 3, 4); place(sef, 2, 3, 19); place(ila, 1, 4);
    place(odric, 2, 6, 15); place(pell, 1, 6);
    const foes = state.units.filter(u => u.side === 'enemy');
    place(foes[0], 6, 4, 12); place(foes[1], 7, 5); place(foes[2], 9, 4);
    place(foes[3], 10, 2); place(foes[4], 6, 7, 10); place(foes[5], 7, 1, 14);
    log('Round 2 — Bram holds the ford crossing.');
    log('Ila on high rock: +1 range, +2 damage.');
    log('Blue tiles show where Bram can move; the dotted line is his path.');
    selectUnit(bram);
    state.hover = { x: 3, y: 6 };
    state.cursor = { x: 3, y: 6 };
    updatePathPreview();
    return;
  }
  // cover: mid-battle at the shrine, archer forecast on the brute.
  loadTitleBackdrop();
  loadMap(1);
  state.screen = 'battle';
  state.round = 3;
  state.shrine.hp = 19;
  const [bram, sef, ila, odric, pell] = state.units.filter(u => u.side === 'player');
  place(bram, 5, 3, 24); place(sef, 6, 4, 18); place(ila, 5, 6);
  place(odric, 4, 5, 13); place(pell, 6, 6, 17);
  bram.acted = true; odric.acted = true;
  const foes = state.units.filter(u => u.side === 'enemy');
  place(foes[0], 3, 2, 11); place(foes[1], 8, 2); place(foes[2], 2, 4, 9);
  place(foes[3], 9, 5); place(foes[4], 7, 7, 12); place(foes[5], 8, 6, 14);
  const brute = foes.find(u => u.cls === 'brute');
  place(brute, 5, 2, 27);
  log('Round 3 — the Kiln Brute lumbers toward the shrine lantern.');
  log('Bram stunned a husk with Shield Slam; Odric burned two more.');
  log('Ila lines up the shot: check the forecast before you loose.');
  selectUnit(ila);
  state.mode = 'target';
  state.targetTiles = attackTilesFrom(state, ila);
  state.targetUnits = living(state, 'enemy').filter(e => inRange(state, ila, e));
  state.hover = { x: brute.x, y: brute.y };
  state.hoverUnit = brute;
  state.cursor = { x: brute.x, y: brute.y };
  state.forecastInfo = { attacker: ila, target: brute, f: forecast(state, ila, brute) };
  state.units.find(u => u.x === 3 && u.y === 2).stun = 1;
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
