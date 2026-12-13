// Embergrid Command — tactics engine: movement ranges, paths, combat
// forecasts, and the enemy AI. Pure functions over the battle state; the
// renderer and input layers never re-derive a rule.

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

// Effective attack range, extended by high rock for ranged classes.
export function rangeOf(state, unit) {
  const base = CLASSES[unit.cls].range;
  const high = terrainAt(state, unit.x, unit.y).height > 0 && base[1] >= 2;
  return [base[0], base[1] + (high ? 1 : 0)];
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

// Full combat forecast: everything the preview panel and the resolver share,
// so the numbers the player reads are the numbers that happen.
export function forecast(state, attacker, target, opts = {}) {
  const aCls = CLASSES[attacker.cls];
  const cover = terrainAt(state, target.x, target.y).cover;
  const vent = state.grid[attacker.y][attacker.x] === '*';
  const high = terrainAt(state, attacker.x, attacker.y).height > 0 && aCls.range[1] >= 2;
  const flank = isFlanking(state, attacker, target);
  const rally = attacker.side === 'enemy' && attacker.cls !== 'captain' &&
    living(state, 'enemy').some(u => u.cls === 'captain' && manhattan(u, attacker) <= 3);
  const ignoresCover = attacker.cls === 'pyre';
  let hit = attacker.hit + (flank ? 15 : 0) - (ignoresCover ? 0 : cover * 10);
  hit = Math.max(30, Math.min(100, hit));
  let dmg = attacker.atk + (vent ? 3 : 0) + (high ? 2 : 0) + (rally ? 2 : 0) - target.def;
  if (!ignoresCover) dmg -= cover;
  dmg = Math.max(1, dmg);
  const reasons = [];
  if (cover && !ignoresCover) reasons.push('cover −' + cover * 10 + '% hit');
  if (ignoresCover && cover) reasons.push('fire ignores cover');
  if (flank) reasons.push('flanking +15% hit');
  if (vent) reasons.push('ember vent +3 dmg');
  if (high) reasons.push('high rock +2 dmg');
  if (rally) reasons.push('captain rally +2 dmg');
  const counter = !opts.noCounter && target.hp - dmg > 0 && inRange(state, target, attacker)
    ? forecast(state, target, attacker, { noCounter: true })
    : null;
  return { hit, dmg, crit: 10, flank, cover, reasons, counter,
           kills: dmg >= target.hp, targetHpAfter: Math.max(0, target.hp - dmg) };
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

// Enemy AI: score every (destination, target) pair the unit can reach this
// turn and take the best. Kills and shrine damage dominate; cover, staying
// out of archer range, and not clumping break ties. Deterministic given the
// battle seed so a replayed turn always plays the same.
export function chooseEnemyAction(state, unit, rng) {
  const reach = reachableTiles(state, unit);
  const targets = living(state, 'player');
  let best = null;
  const consider = (score, plan) => {
    const jitter = rng() * 0.6;
    if (!best || score + jitter > best.score) best = { ...plan, score: score + jitter };
  };
  for (const tile of reach.tiles.values()) {
    const probe = { ...unit, x: tile.x, y: tile.y };
    const cover = terrainAt(state, tile.x, tile.y).cover;
    const ventPenalty = state.grid[tile.y][tile.x] === '*' ? 2.5 : 0;
    let nearest = 99;
    for (const t of targets) nearest = Math.min(nearest, manhattan(probe, t));
    // Option: just advance toward the fight (or the shrine).
    let advance = -nearest * 1.4 + cover * 1.2 - ventPenalty;
    if (state.shrine && unit.cls !== 'spitter') {
      advance = Math.max(advance, -manhattan(probe, state.shrine) * 1.5 + cover);
    }
    consider(advance, { dest: tile, target: null });
    // Option: move and attack someone.
    for (const t of targets) {
      if (!inRange(state, probe, t)) continue;
      const f = forecast(state, probe, t);
      let score = f.dmg * (f.hit / 100) * 2.2 + cover * 1.2 - ventPenalty;
      if (f.kills) score += 26;
      if (t.cls === 'mender') score += 5;
      if (t.cls === 'pyre' || t.cls === 'archer') score += 3;
      if (f.counter) score -= f.counter.dmg * (f.counter.hit / 100) * 1.1;
      if (unit.cls === 'wraith') score += f.dmg * 0.5; // drain value
      consider(score, { dest: tile, target: t });
    }
    // Option: batter the shrine (melee husks on the defend map).
    if (state.shrine && state.shrine.hp > 0 && manhattan(probe, state.shrine) === 1 &&
        CLASSES[unit.cls].range[0] === 1) {
      consider(17 + cover - ventPenalty, { dest: tile, shrine: true });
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
