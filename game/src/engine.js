// Embergrid Command — tactics engine: movement ranges, paths, combat
// forecasts, danger zones, chain lightning, and the enemy AI. Pure
// functions over the battle state; the renderer and input layers never
// re-derive a rule, so the numbers the player reads are the numbers
// that happen.

import { COLS, ROWS, TERRAIN, CLASSES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function terrainAt(state, x, y) {
  return TERRAIN[state.grid[y][x]];
}

export function unitAt(state, x, y) {
  return state.units.find(u => u.hp > 0 && u.x === x && u.y === y) || null;
}

export function living(state, side) {
  return state.units.filter(u => u.hp > 0 && (!side || u.side === side));
}

// Dijkstra over terrain costs. Enemies block passage; allies may be passed
// through but not stopped on. Wraiths drift: every tile costs them 1.
// The Ember Heart never moves (movePts 0), so its reach is itself.
export function reachableTiles(state, unit) {
  const start = key(unit.x, unit.y);
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const queue = [{ x: unit.x, y: unit.y, d: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d);
    const cur = queue.shift();
    if (cur.d > dist.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const t = terrainAt(state, nx, ny);
      if (t.cost >= 99) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const step = unit.cls === 'wraith' ? 1 : t.cost;
      const nd = cur.d + step;
      if (nd > unit.movePts) continue;
      const k = key(nx, ny);
      if (dist.has(k) && dist.get(k) <= nd) continue;
      dist.set(k, nd);
      prev.set(k, key(cur.x, cur.y));
      queue.push({ x: nx, y: ny, d: nd });
    }
  }
  const tiles = new Map();
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    if (unitAt(state, x, y) && !(x === unit.x && y === unit.y)) continue;
    tiles.set(k, { x, y, cost: d });
  }
  return { tiles, prev };
}

export function pathTo(reach, unit, x, y) {
  const path = [];
  let k = key(x, y);
  if (!reach.tiles.has(k)) return path;
  while (k && k !== key(unit.x, unit.y)) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
    k = reach.prev.get(k);
  }
  return path;
}

// Effective attack range, extended by high ground for ranged classes
// and by the Storm Sigil for Wren.
export function rangeOf(state, unit) {
  const base = CLASSES[unit.cls].range;
  const high = terrainAt(state, unit.x, unit.y).height > 0 && base[1] >= 2;
  const sigil = unit.cls === 'storm' && unit.chainBonus > 0 ? 1 : 0;
  return [base[0], base[1] + (high ? 1 : 0) + sigil];
}

export function inRange(state, attacker, target) {
  const [lo, hi] = rangeOf(state, attacker);
  const d = manhattan(attacker, target);
  return d >= lo && d <= hi;
}

// Flanking: an ally of the attacker stands on the tile opposite the target.
export function isFlanking(state, attacker, target) {
  const dx = Math.sign(target.x - attacker.x);
  const dy = Math.sign(target.y - attacker.y);
  if (Math.abs(target.x - attacker.x) + Math.abs(target.y - attacker.y) !== 1) return false;
  const ally = unitAt(state, target.x + dx, target.y + dy);
  return !!ally && ally.side === attacker.side && ally !== attacker;
}

// Defence a unit actually fights with: class defence plus the Guard
// stance (+3, or +5 with the Aegis Oath) while it is braced.
export function guardBonusOf(unit) {
  if (!unit.guard) return 0;
  return 3 + (unit.guardBonus || 0);
}

// Full combat forecast: everything the preview panel and the resolver
// share. Includes crit (doubled by flanking), Burning from Odric, the
// Guard stance, captain rally, vent/height bonuses, and the counter.
export function forecast(state, attacker, target, opts = {}) {
  const aCls = CLASSES[attacker.cls];
  const cover = terrainAt(state, target.x, target.y).cover;
  const vent = state.grid[attacker.y][attacker.x] === '*';
  const high = terrainAt(state, attacker.x, attacker.y).height > 0 && aCls.range[1] >= 2;
  const flank = isFlanking(state, attacker, target);
  const rally = attacker.side === 'enemy' && attacker.cls !== 'captain' &&
    living(state, 'enemy').some(u => u.cls === 'captain' && manhattan(u, attacker) <= 3);
  const ignoresCover = attacker.cls === 'pyre';
  const guardDef = guardBonusOf(target);
  const aegisCounter = opts.isCounter && attacker.guard ? (attacker.guardBonus || 0) : 0;
  // Ash storms blind ranged fire; momentum rewards a squad on a roll.
  const stormBlind = state.weather === 'ashstorm' && aCls.range[1] >= 2 &&
    manhattan(attacker, target) > 1 ? 12 : 0;
  const momentumHit = attacker.side === 'player' ? (state.momentum || 0) * 2 : 0;
  let hit = attacker.hit + (flank ? 15 : 0) + momentumHit - stormBlind -
    (ignoresCover ? 0 : cover * 10);
  hit = Math.max(30, Math.min(100, hit));
  let dmg = attacker.atk + (vent ? 3 : 0) + (high ? 2 : 0) + (rally ? 2 : 0) +
    aegisCounter - target.def - guardDef;
  if (!ignoresCover) dmg -= cover;
  dmg = Math.max(1, dmg);
  const crit = flank ? 20 : 10;
  const appliesBurn = attacker.cls === 'pyre';
  const reasons = [];
  if (cover && !ignoresCover) reasons.push('cover −' + cover * 10 + '% hit');
  if (ignoresCover && cover) reasons.push('fire ignores cover');
  if (flank) reasons.push('flanking +15% hit, crit 20%');
  if (vent) reasons.push('ember vent +3 dmg');
  if (high) reasons.push('high ground +2 dmg');
  if (rally) reasons.push('captain rally +2 dmg');
  if (guardDef) reasons.push('guarded −' + guardDef + ' dmg');
  if (appliesBurn) reasons.push('sets Burning (2/round)');
  if (stormBlind) reasons.push('ash storm −12% ranged hit');
  if (momentumHit) reasons.push('momentum +' + momentumHit + '% hit');
  const counter = !opts.noCounter && target.hp - dmg > 0 && inRange(state, target, attacker)
    ? forecast(state, target, attacker, { noCounter: true, isCounter: true })
    : null;
  return {
    hit, dmg, crit, flank, cover, reasons, counter, appliesBurn,
    kills: dmg >= target.hp,
    targetHpAfter: Math.max(0, target.hp - dmg),
    expected: Math.round(dmg * hit) / 100,
    counterKills: !!counter && counter.dmg >= attacker.hp,
  };
}

// Tiles a unit could attack from its current position (for overlays).
export function attackTilesFrom(state, unit, x = unit.x, y = unit.y) {
  const probe = { ...unit, x, y };
  const [lo, hi] = rangeOf(state, probe);
  const tiles = [];
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= lo && d <= hi) tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

// The danger zone: every tile at least one living enemy could attack
// next turn (move + range), with how many enemies can reach it and the
// hardest single hit waiting there. The Ember Heart contributes its
// pulse ring instead of an attack. This is the overlay a real tactics
// player plans around — and the AI avoids the mirror image of it.
export function computeDanger(state) {
  const danger = new Map();
  for (const foe of living(state, 'enemy')) {
    if (foe.stun > 0) continue;
    if (foe.cls === 'heart') {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (Math.abs(x - foe.x) + Math.abs(y - foe.y) <= 3) {
          addDanger(danger, x, y, 3, foe);
        }
      }
      continue;
    }
    const reach = reachableTiles(state, foe);
    const seen = new Set();
    for (const tile of reach.tiles.values()) {
      for (const t of attackTilesFrom(state, foe, tile.x, tile.y)) {
        const k = key(t.x, t.y);
        if (seen.has(k)) continue;
        seen.add(k);
        addDanger(danger, t.x, t.y, Math.max(1, foe.atk - 1), foe);
      }
    }
  }
  return danger;
}

function addDanger(danger, x, y, dmg, foe) {
  const k = key(x, y);
  const cur = danger.get(k) || { x, y, count: 0, maxDmg: 0, from: [] };
  cur.count++;
  cur.maxDmg = Math.max(cur.maxDmg, dmg);
  cur.from.push(foe.name);
  danger.set(k, cur);
}

// Chain Lightning targets: the chosen foe, then the nearest other enemy
// within 2 tiles of the previous victim, twice. Deterministic ties by id.
export function chainTargets(state, first) {
  const chain = [first];
  const hit = new Set([first.id]);
  let from = first;
  for (let arc = 0; arc < 2; arc++) {
    const next = living(state, 'enemy')
      .filter(u => !hit.has(u.id) && manhattan(from, u) <= 2)
      .sort((a, b) => manhattan(from, a) - manhattan(from, b) || a.id - b.id)[0];
    if (!next) break;
    chain.push(next);
    hit.add(next.id);
    from = next;
  }
  return chain;
}

// How exposed a tile is to the wardens next turn (move + range, roughly).
// The AI pays this as a penalty, scaled up when it is already wounded,
// so spitters and cultists stop suiciding into archer range.
function playerThreat(state, x, y) {
  let threat = 0;
  for (const p of living(state, 'player')) {
    const [, hi] = rangeOf(state, p);
    if (Math.abs(p.x - x) + Math.abs(p.y - y) <= p.movePts + hi) {
      threat += Math.max(1, p.atk - 1);
    }
  }
  return threat;
}

// Enemy AI: score every (destination, target) pair the unit can reach
// this turn and take the best. Kills dominate; then expected damage,
// finishing wounded wardens, sniping the mender/stormcaller, cover,
// shrine pressure, captain rally positioning, and staying out of the
// wardens' threat zone. Cultists tend wounded allies instead of
// attacking when that is worth more. Deterministic given the seed.
export function chooseEnemyAction(state, unit, rng) {
  if (unit.cls === 'heart') return { dest: { x: unit.x, y: unit.y }, target: null };
  const reach = reachableTiles(state, unit);
  const targets = living(state, 'player');
  const woundedAllies = living(state, 'enemy')
    .filter(u => u !== unit && u.hp < u.maxHp - 3 && u.cls !== 'heart');
  let best = null;
  const consider = (score, plan) => {
    const jitter = rng() * 0.6;
    if (!best || score + jitter > best.score) best = { ...plan, score: score + jitter };
  };
  const hpFrac = unit.hp / unit.maxHp;
  for (const tile of reach.tiles.values()) {
    const probe = { ...unit, x: tile.x, y: tile.y };
    const cover = terrainAt(state, tile.x, tile.y).cover;
    const ventPenalty = state.grid[tile.y][tile.x] === '*' ? 2.5 : 0;
    const threat = playerThreat(state, tile.x, tile.y);
    const exposure = threat * (hpFrac < 0.45 ? 0.55 : 0.28) *
      (unit.cls === 'spitter' || unit.cls === 'cultist' ? 1.5 : 1);
    let nearest = 99;
    for (const t of targets) nearest = Math.min(nearest, manhattan(probe, t));
    // Option: just advance toward the fight (or the shrine).
    let advance = -nearest * 1.4 + cover * 1.2 - ventPenalty - exposure;
    if (state.shrine && unit.cls !== 'spitter' && unit.cls !== 'cultist') {
      advance = Math.max(advance, -manhattan(probe, state.shrine) * 1.5 + cover - exposure);
    }
    // The captain stays near her husks so the rally keeps working.
    if (unit.cls === 'captain') {
      const near = living(state, 'enemy')
        .filter(u => u !== unit && manhattan(probe, u) <= 3).length;
      advance += near * 1.6;
    }
    consider(advance, { dest: tile, target: null });
    // Option: a cultist tends the most wounded ally in reach.
    if (unit.cls === 'cultist') {
      for (const ally of woundedAllies) {
        if (manhattan(probe, ally) > 3) continue;
        const healed = Math.min(8, ally.maxHp - ally.hp);
        const value = healed * 2.4 + (ally.cls === 'captain' || ally.cls === 'brute' ? 9 : 0) +
          cover - exposure;
        consider(value, { dest: tile, heal: ally });
      }
    }
    // Option: move and attack someone.
    for (const t of targets) {
      if (!inRange(state, probe, t)) continue;
      const f = forecast(state, probe, t);
      let score = f.dmg * (f.hit / 100) * 2.2 + cover * 1.2 - ventPenalty - exposure * 0.6;
      if (f.kills) score += 26;
      // Finish the wounded; snipe the support; respect the guard.
      score += (1 - t.hp / t.maxHp) * 7;
      if (t.cls === 'mender') score += 5;
      if (t.cls === 'pyre' || t.cls === 'archer' || t.cls === 'storm') score += 3;
      if (t.guard) score -= 3.5;
      if (f.counter) score -= f.counter.dmg * (f.counter.hit / 100) * 1.1;
      if (f.counterKills) score -= 14;
      if (unit.cls === 'wraith') score += f.dmg * 0.5; // drain value
      // Spitters hate melee range: they cannot shoot back point blank.
      if (unit.cls === 'spitter' && nearest <= 1) score -= 6;
      consider(score, { dest: tile, target: t });
    }
    // Option: batter the shrine (melee husks on the defend map).
    if (state.shrine && state.shrine.hp > 0 && manhattan(probe, state.shrine) === 1 &&
        CLASSES[unit.cls].range[0] === 1) {
      consider(17 + cover - ventPenalty - exposure * 0.5, { dest: tile, shrine: true });
    }
  }
  return best || { dest: { x: unit.x, y: unit.y }, target: null };
}

// Seeded RNG (mulberry32) so battles are reproducible from their seed.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
