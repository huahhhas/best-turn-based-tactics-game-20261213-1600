// Embergrid Command — renderer: painted canvas board, unit silhouettes,
// overlays, sidebar HUD, and every screen. All art is drawn at runtime.

import { COLS, ROWS, CLASSES, TERRAIN, HELP_LINES, DIFFICULTIES, MAPS } from './data.js';
import { key, terrainAt } from './engine.js';

export const VIEW = { w: 1280, h: 800 };
export const BOARD = { x: 28, y: 86, tile: 66 };
BOARD.w = COLS * BOARD.tile;
BOARD.h = ROWS * BOARD.tile;
export const SIDE = { x: 844, w: 408 };

const INK = '#f5ead6';
const DIM = '#c9b896';
const PANEL = 'rgba(32,24,44,0.92)';
const GOLD = '#f2a541';

export function tileCenter(x, y) {
  return { x: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
           y: BOARD.y + y * BOARD.tile + BOARD.tile / 2 };
}

export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

// Buttons are computed in one place so drawing and hit-testing agree.
export function layoutButtons(state) {
  const btns = [];
  const add = (id, x, y, w, h, label, sub) => btns.push({ id, x, y, w, h, label, sub });
  if (state.screen === 'title') {
    // Difficulty picker: three honest choices, selected one lit gold.
    ['story', 'command', 'nightmare'].forEach((id, i) => {
      add('diff:' + id, 340 + i * 205, 468, 195, 46,
        (state.difficulty === id ? '● ' : '○ ') + DIFFICULTIES[id].name,
        '×' + DIFFICULTIES[id].scoreMult + ' score');
    });
    add('start', 440, 526, 400, 58, '▶  BEGIN THE CAMPAIGN', '4 maps · 6 wardens · put out the first fire');
    if (state.saveInfo) {
      const saveMap = MAPS[Math.min(state.saveInfo.mapIndex, MAPS.length - 1)];
      add('continue', 440, 594, 400, 48, '↻  CONTINUE — ' + saveMap.title.split('—')[1].trim(),
        DIFFICULTIES[state.saveInfo.difficulty || 'command'].name + ' · auto-saved');
      add('help', 440, 650, 400, 42, 'HOW TO PLAY', 'H');
    } else {
      add('help', 440, 596, 400, 48, 'HOW TO PLAY', 'H');
    }
  } else if (state.screen === 'brief') {
    add('deploy', 440, 560, 400, 64, '⚔  DEPLOY', 'Enter');
  } else if (state.screen === 'boon') {
    state.boonsOffer.forEach((b, i) => {
      add('boon:' + b.id, 150 + i * 340, 330, 310, 220, b.name, b.desc);
    });
  } else if (state.screen === 'victory' || state.screen === 'defeat') {
    add('again', 440, 600, 400, 60, '↻  PLAY AGAIN', 'Enter');
  } else if (state.screen === 'battle') {
    const bx = SIDE.x + 16, bw = SIDE.w - 32;
    if (state.phase === 'player' && state.selected && !state.selected.acted &&
        (state.mode === 'moved' || state.mode === 'target' || state.mode === 'ability')) {
      const u = state.selected;
      const ab = CLASSES[u.cls].ability;
      add('act:attack', bx, 446, bw, 40, '⚔  Attack', '1');
      if (ab) {
        const ready = u.cd <= 0;
        add('act:ability', bx, 492, bw, 40,
          '✦  ' + ab.name + (ready ? '' : '  (ready in ' + u.cd + ')'), '2');
      }
      add('act:wait', bx, 538, bw / 2 - 4, 40, '◷  Wait', '3');
      add('act:guard', bx + bw / 2 + 4, 538, bw / 2 - 4, 40,
        '◆ Guard +' + (3 + (u.guardBonus || 0)), '4');
    }
    if (state.phase === 'player') {
      add('dangerbtn', bx, 586, bw, 34,
        state.dangerOn ? '✕  Danger zone ON — hide (X)' : '⚠  Show danger zone (X)', '');
      add('endturn', bx, 628, bw, 50, 'END TURN  ⏎', 'E');
    }
    add('speedbtn', SIDE.x + SIDE.w - 238, 14, 52, 36, (state.speed || 1) + '×', 'F');
    add('coordsbtn', SIDE.x + SIDE.w - 178, 14, 52, 36, state.coords ? 'a1✓' : 'a1', 'G');
    add('helpbtn', SIDE.x + SIDE.w - 118, 14, 52, 36, '?', 'H');
    add('mutebtn', SIDE.x + SIDE.w - 58, 14, 52, 36, state.muted ? '✕♪' : '♪', 'M');
  }
  if (state.help) add('closehelp', 490, 648, 300, 52, 'CLOSE', 'H / Esc');
  if (state.paused && !state.help) {
    add('resume', 490, 486, 300, 50, 'RESUME', 'P / Esc');
    add('restart', 490, 546, 300, 50, 'RESTART CAMPAIGN', '');
    add('quit', 490, 606, 300, 50, 'QUIT TO TITLE', '');
  }
  return btns;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = PANEL) {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(242,165,65,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, s, x, y, size, color = INK, align = 'left', weight = '600') {
  ctx.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

function wrap(ctx, s, x, y, maxW, size, color, lh = 24) {
  ctx.font = '500 ' + size + 'px "Segoe UI", system-ui, sans-serif';
  const words = s.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) {
      text(ctx, line, x, yy, size, color, 'left', '500');
      yy += lh; line = w;
    } else line = line ? line + ' ' + w : w;
  }
  if (line) text(ctx, line, x, yy, size, color, 'left', '500');
  return yy + lh;
}

// Deterministic speckle so tiles look painted but never flicker.
function speckle(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return (h % 1000) / 1000;
}

// The valley at dusk, painted in layers: ember sky, a low moon,
// three ridges of mountains in deepening violet, drifting embers
// rising from the kilns, and ash rain slanting through it all.
// During an ash storm the rain thickens and the embers gutter.
function drawBackground(ctx, t, stormy) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  sky.addColorStop(0, stormy ? '#2b2138' : '#2a1e42');
  sky.addColorStop(0.45, '#1d142f');
  sky.addColorStop(0.8, '#150e24');
  sky.addColorStop(1, '#100a1c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Low moon with a halo, top-left where the title leaves room.
  const moon = ctx.createRadialGradient(96, 74, 4, 96, 74, 74);
  moon.addColorStop(0, 'rgba(255,240,200,0.85)');
  moon.addColorStop(0.32, 'rgba(255,226,170,0.28)');
  moon.addColorStop(1, 'rgba(255,226,170,0)');
  ctx.fillStyle = moon;
  ctx.beginPath(); ctx.arc(96, 74, 74, 0, 7); ctx.fill();
  ctx.fillStyle = '#f7e8c4';
  ctx.beginPath(); ctx.arc(96, 74, 21, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(190,165,120,0.5)';
  for (const [ox, oy, r] of [[-7, -4, 4], [6, 7, 3], [9, -9, 2.4]]) {
    ctx.beginPath(); ctx.arc(96 + ox, 74 + oy, r, 0, 7); ctx.fill();
  }
  // Mountain ridges: seeded peaks so the horizon never flickers.
  const ridge = (baseY, amp, color, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, VIEW.h);
    for (let x = 0; x <= VIEW.w; x += 64) {
      const peak = speckle(x / 64, seed, 3) * amp;
      ctx.lineTo(x + 32, baseY - peak);
      ctx.lineTo(x + 64, baseY - speckle(x / 64 + 9, seed, 5) * amp * 0.45);
    }
    ctx.lineTo(VIEW.w, VIEW.h);
    ctx.closePath();
    ctx.fill();
  };
  ridge(742, 120, 'rgba(58,42,84,0.55)', 31);
  ridge(778, 88, 'rgba(40,29,62,0.75)', 47);
  ridge(806, 56, 'rgba(26,18,44,0.92)', 59);
  // Kiln glow along the horizon, breathing slowly.
  const glow = ctx.createLinearGradient(0, VIEW.h - 150, 0, VIEW.h);
  const breathe = 0.16 + 0.05 * Math.sin(t * 0.8);
  glow.addColorStop(0, 'rgba(242,110,46,0)');
  glow.addColorStop(1, 'rgba(242,110,46,' + breathe + ')');
  ctx.fillStyle = glow;
  ctx.fillRect(0, VIEW.h - 150, VIEW.w, 150);
  // Drifting embers rising from the valley floor.
  for (let i = 0; i < 46; i++) {
    const ex = (speckle(i, 7, 1) * VIEW.w + t * (6 + speckle(i, 7, 2) * 14)) % VIEW.w;
    const ey = VIEW.h - ((speckle(i, 7, 3) * VIEW.h + t * (10 + speckle(i, 7, 4) * 22)) % VIEW.h);
    const r = 1 + speckle(i, 7, 5) * 2.2;
    ctx.globalAlpha = (stormy ? 0.16 : 0.28) + 0.42 * Math.abs(Math.sin(t * 1.4 + i));
    ctx.fillStyle = i % 5 ? '#f2a541' : '#ffd98a';
    ctx.beginPath(); ctx.arc(ex, ey, r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ash rain: grey streaks slanting through the ember light,
  // twice as thick and faster while a storm is on the board.
  ctx.strokeStyle = stormy ? 'rgba(215,205,230,0.3)' : 'rgba(200,190,215,0.15)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  const drops = stormy ? 70 : 34;
  const fall = stormy ? 2.1 : 1;
  for (let i = 0; i < drops; i++) {
    const ax = (speckle(i, 21, 1) * (VIEW.w + 160) - t * 26 * fall) % (VIEW.w + 160) - 80;
    const ay = (speckle(i, 21, 2) * VIEW.h +
      t * (34 + speckle(i, 21, 3) * 30) * fall) % VIEW.h;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - 5 * fall, ay + 13 * fall);
    ctx.stroke();
  }
}

function drawTile(ctx, state, x, y, t) {
  const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile;
  const s = BOARD.tile, kind = state.grid[y][x];
  const checker = (x + y) % 2 === 0;
  const base = {
    '.': checker ? '#4a3b5e' : '#443659',
    F: checker ? '#2e4a3a' : '#2a4436',
    H: checker ? '#6b5a72' : '#63536c',
    R: checker ? '#5c5066' : '#554a5f',
    '~': '#2c3e5e',
    '*': checker ? '#5e3428' : '#573026',
    S: '#6e5a2e',
    L: checker ? '#7c2a12' : '#72260f',
    B: checker ? '#4e4258' : '#473c52',
    O: checker ? '#3d3350' : '#372d49',
  }[kind];
  ctx.fillStyle = base;
  ctx.fillRect(px, py, s, s);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = 'rgba(255,235,200,' + (0.03 + speckle(x, y, i) * 0.05) + ')';
    ctx.beginPath();
    ctx.arc(px + 6 + speckle(x, y, i + 9) * (s - 12),
            py + 6 + speckle(x, y, i + 20) * (s - 12), 1.6, 0, 7);
    ctx.fill();
  }
  if (kind === 'F') {
    for (const [ox, oy, sc] of [[16, 44, 1], [40, 38, 1.25], [28, 52, 0.85]]) {
      ctx.fillStyle = '#1d3327';
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 30 * sc);
      ctx.lineTo(px + ox - 11 * sc, py + oy);
      ctx.lineTo(px + ox + 11 * sc, py + oy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2f5c40';
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 30 * sc);
      ctx.lineTo(px + ox - 7 * sc, py + oy - 8 * sc);
      ctx.lineTo(px + ox + 7 * sc, py + oy - 8 * sc);
      ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'H') {
    ctx.fillStyle = '#85748f';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 56); ctx.lineTo(px + 26, py + 18);
    ctx.lineTo(px + 42, py + 34); ctx.lineTo(px + 54, py + 14);
    ctx.lineTo(px + 62, py + 56); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a793b5';
    ctx.beginPath();
    ctx.moveTo(px + 26, py + 18); ctx.lineTo(px + 34, py + 30);
    ctx.lineTo(px + 20, py + 32); ctx.closePath(); ctx.fill();
    text(ctx, '▲', px + 56, py + 12, 13, '#ffd98a', 'center', '700');
  } else if (kind === 'R') {
    ctx.fillStyle = '#8d7f9c';
    ctx.fillRect(px + 10, py + 18, 9, 38);
    ctx.fillRect(px + 44, py + 26, 9, 30);
    ctx.fillRect(px + 8, py + 12, 48, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px + 14, py + 56, 38, 5);
  } else if (kind === '~') {
    ctx.strokeStyle = 'rgba(160,200,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 17 + Math.sin(t * 2 + x + i) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 6, wy);
      ctx.quadraticCurveTo(px + 22, wy - 5, px + 36, wy);
      ctx.quadraticCurveTo(px + 48, wy + 5, px + 60, wy);
      ctx.stroke();
    }
  } else if (kind === '*') {
    const pulse = 0.75 + 0.25 * Math.sin(t * 5 + x * 2 + y);
    const g = ctx.createRadialGradient(px + 33, py + 36, 2, px + 33, py + 36, 26);
    g.addColorStop(0, 'rgba(255,214,120,' + pulse + ')');
    g.addColorStop(0.45, 'rgba(242,110,46,0.85)');
    g.addColorStop(1, 'rgba(160,50,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px + 33, py + 36, 26, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a2318';
    ctx.beginPath(); ctx.ellipse(px + 33, py + 42, 15, 7, 0, 0, 7); ctx.fill();
  } else if (kind === 'S') {
    ctx.fillStyle = '#8a7434';
    ctx.fillRect(px + 28, py + 26, 10, 32);
    const glow = 0.7 + 0.3 * Math.sin(t * 3);
    const g = ctx.createRadialGradient(px + 33, py + 20, 2, px + 33, py + 20, 30);
    g.addColorStop(0, 'rgba(255,240,180,' + glow + ')');
    g.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px + 33, py + 20, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    rr(ctx, px + 25, py + 10, 16, 20, 4); ctx.fill();
    ctx.strokeStyle = '#7a5c14'; ctx.lineWidth = 2; ctx.stroke();
  } else if (kind === 'L') {
    // Lava channel: molten core, crust plates, rising heat shimmer.
    const flow = 0.7 + 0.3 * Math.sin(t * 3.2 + x * 1.7 + y * 2.3);
    const g = ctx.createRadialGradient(px + 33, py + 33, 3, px + 33, py + 33, 34);
    g.addColorStop(0, 'rgba(255,220,130,' + flow + ')');
    g.addColorStop(0.5, 'rgba(242,110,46,0.9)');
    g.addColorStop(1, 'rgba(140,40,14,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(px, py, s, s);
    ctx.fillStyle = 'rgba(46,26,20,0.85)';
    for (const [ox, oy, w] of [[8, 12, 20], [38, 30, 18], [14, 46, 24]]) {
      ctx.beginPath();
      ctx.ellipse(px + ox + w / 2, py + oy, w / 2, 6, 0.3, 0, 7);
      ctx.fill();
    }
  } else if (kind === 'B') {
    // Basalt bridge: dark slabs with lit seams over the lava.
    ctx.fillStyle = '#5d4f6e';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + 4, py + 6 + i * 20, s - 8, 15);
    ctx.strokeStyle = 'rgba(255,170,90,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 23 + i * 20);
      ctx.lineTo(px + s - 4, py + 23 + i * 20);
      ctx.stroke();
    }
    text(ctx, '═', px + s / 2, py + 12, 13, '#ffd98a', 'center', '700');
  } else if (kind === 'O') {
    // Obsidian shard: black glass spires — cover and height in one.
    for (const [ox, h, w] of [[20, 42, 13], [36, 54, 16], [50, 34, 11]]) {
      ctx.fillStyle = '#241c38';
      ctx.beginPath();
      ctx.moveTo(px + ox - w / 2, py + 58);
      ctx.lineTo(px + ox, py + 58 - h);
      ctx.lineTo(px + ox + w / 2, py + 58);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(183,156,255,0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + ox, py + 58 - h);
      ctx.lineTo(px + ox + w / 4, py + 58);
      ctx.stroke();
    }
    text(ctx, '▲', px + 56, py + 12, 13, '#d6c2ff', 'center', '700');
  }
  ctx.strokeStyle = 'rgba(16,10,26,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

function drawOverlays(ctx, state, t) {
  const s = BOARD.tile;
  const fillTile = (x, y, color, inset = 3) => {
    rr(ctx, BOARD.x + x * s + inset, BOARD.y + y * s + inset, s - inset * 2, s - inset * 2, 8);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // Danger zone first (under movement): every tile an enemy can strike
  // next turn, hatched red and numbered by attacker count. Tiles a
  // warden currently stands on get a warning frame instead of a wash.
  if (state.dangerOn && state.danger) {
    for (const d of state.danger.values()) {
      const px = BOARD.x + d.x * s, py = BOARD.y + d.y * s;
      const heat = Math.min(1, 0.25 + d.count * 0.22);
      fillTile(d.x, d.y, 'rgba(255,60,50,' + (0.07 + heat * 0.13) + ')', 2);
      ctx.strokeStyle = 'rgba(255,110,95,' + (0.22 + heat * 0.3) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 6, py + s - 6);
      ctx.lineTo(px + s - 6, py + 6);
      ctx.stroke();
      if (d.count >= 2) {
        ctx.beginPath();
        ctx.moveTo(px + 6, py + 6);
        ctx.lineTo(px + s - 6, py + s - 6);
        ctx.stroke();
      }
      // Attacker count badge, top-left of the tile.
      ctx.fillStyle = d.count >= 3 ? '#e23b3b' : 'rgba(90,26,30,0.92)';
      ctx.beginPath(); ctx.arc(px + 13, py + 13, 10, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,200,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
      text(ctx, '' + d.count, px + 13, py + 13.5, 13, '#fff3e0', 'center', '800');
    }
  }
  // The Ember Heart's pulse telegraph: a dashed diamond exactly
  // 3 Manhattan tiles out, clipped to the board, always visible.
  const heart = state.units.find(u => u.cls === 'heart' && u.hp > 0);
  if (heart) {
    const c = tileCenter(heart.x, heart.y);
    const r = 3.5 * s;
    ctx.save();
    ctx.beginPath();
    ctx.rect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,140,80,' + (0.55 + 0.3 * Math.sin(t * 4.4)) + ')';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - r);
    ctx.lineTo(c.x + r, c.y);
    ctx.lineTo(c.x, c.y + r);
    ctx.lineTo(c.x - r, c.y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    text(ctx, 'pulse 3', c.x - r + 34, c.y + 14, 13, '#ffb59a', 'center', '800');
  }
  if (state.phase === 'player' && state.selected && !state.selected.acted) {
    if (state.mode === 'select' && state.reach) {
      for (const tile of state.reach.tiles.values()) {
        if (tile.x === state.selected.x && tile.y === state.selected.y) continue;
        fillTile(tile.x, tile.y, 'rgba(84,160,255,0.34)');
        ctx.strokeStyle = 'rgba(140,200,255,0.75)';
        ctx.lineWidth = 1.5;
        rr(ctx, BOARD.x + tile.x * s + 3, BOARD.y + tile.y * s + 3, s - 6, s - 6, 8);
        ctx.stroke();
      }
      // Path preview to the hovered / cursor tile.
      const dest = state.hover && state.reach.tiles.has(key(state.hover.x, state.hover.y))
        ? state.hover : state.cursor;
      if (dest && state.pathPreview && state.pathPreview.length) {
        ctx.fillStyle = '#ffffff';
        let prev = tileCenter(state.selected.x, state.selected.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 3;
        ctx.setLineDash([2, 7]);
        ctx.beginPath(); ctx.moveTo(prev.x, prev.y);
        for (const p of state.pathPreview) {
          const c = tileCenter(p.x, p.y);
          ctx.lineTo(c.x, c.y); prev = c;
        }
        ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(prev.x, prev.y, 6, 0, 7);
        ctx.fillStyle = '#ffd98a'; ctx.fill();
      }
    }
    if ((state.mode === 'target' || state.mode === 'ability') && state.targetTiles) {
      for (const tile of state.targetTiles) {
        const isUnit = state.targetUnits && state.targetUnits.some(u => u.x === tile.x && u.y === tile.y);
        fillTile(tile.x, tile.y, isUnit
          ? 'rgba(255,70,60,' + (0.42 + 0.18 * Math.sin(t * 6)) + ')'
          : 'rgba(255,90,80,0.30)');
        if (!isUnit) {
          ctx.strokeStyle = 'rgba(255,130,115,0.55)';
          ctx.lineWidth = 1.2;
          rr(ctx, BOARD.x + tile.x * s + 3, BOARD.y + tile.y * s + 3, s - 6, s - 6, 8);
          ctx.stroke();
        }
        if (isUnit) {
          ctx.strokeStyle = '#ff6b5e'; ctx.lineWidth = 2.5;
          rr(ctx, BOARD.x + tile.x * s + 3, BOARD.y + tile.y * s + 3, s - 6, s - 6, 8);
          ctx.stroke();
        }
      }
    }
  }
  // Optional chess-style coordinates (G): columns a–l, rows 1–9,
  // tucked into each tile's bottom-right corner.
  if (state.coords) {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        text(ctx, 'abcdefghijkl'[x] + (y + 1),
          BOARD.x + x * s + s - 5, BOARD.y + y * s + s - 9,
          10.5, 'rgba(245,234,214,0.55)', 'right', '700');
      }
    }
  }
  // Cursor + hover frames.
  const frame = (tile, color, w) => {
    if (!tile) return;
    ctx.strokeStyle = color; ctx.lineWidth = w;
    rr(ctx, BOARD.x + tile.x * s + 2, BOARD.y + tile.y * s + 2, s - 4, s - 4, 9);
    ctx.stroke();
  };
  frame(state.hover, 'rgba(255,255,255,0.55)', 2);
  frame(state.cursor, '#ffd98a', 2.5);
  if (state.selected && state.selected.hp > 0) {
    const c = tileCenter(state.selected.x, state.selected.y);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 24, 24 + Math.sin(t * 5) * 2, 9, 0, 0, 7);
    ctx.stroke();
  }
}

// One silhouette per class: cloak, head, and a signature weapon or feature.
function drawUnit(ctx, state, u, t) {
  const cls = CLASSES[u.cls];
  const c = tileCenter(u.x, u.y);
  const bob = u.hp > 0 ? Math.sin(t * 2.4 + u.id * 1.7) * 1.6 : 0;
  const cx = c.x + (u.px || 0), cy = c.y + (u.py || 0) + bob;
  const face = u.side === 'player' ? 1 : -1;
  const big = u.cls === 'heart' ? 1.45
    : u.cls === 'brute' || u.cls === 'captain' ? 1.22 : 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(face * big, big);
  if (u.acted && u.side === 'player' && state.phase === 'player') ctx.globalAlpha = 0.55;
  if (u.cls === 'wraith') ctx.globalAlpha *= 0.82;
  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 25, 19, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? 'rgba(120,200,255,0.8)' : 'rgba(255,110,95,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 25, 20, 7, 0, 0, 7); ctx.stroke();
  // Cloak body.
  const body = ctx.createLinearGradient(0, -18, 0, 26);
  body.addColorStop(0, cls.color);
  body.addColorStop(1, cls.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-13, 24);
  ctx.quadraticCurveTo(-15, -4, -8, -14);
  ctx.lineTo(8, -14);
  ctx.quadraticCurveTo(15, -4, 13, 24);
  ctx.quadraticCurveTo(0, 18, -13, 24);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,12,30,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  // Belt and chest emblem so each cloak reads as a uniform, not a blob.
  ctx.fillStyle = 'rgba(20,12,30,0.45)';
  ctx.fillRect(-11, 8, 22, 4);
  ctx.fillStyle = 'rgba(255,243,196,0.9)';
  ctx.beginPath(); ctx.arc(0, -4, 3.6, 0, 7); ctx.fill();
  // Head under a hood/helm in the class colour.
  ctx.fillStyle = u.side === 'player' ? '#f2c99a' : '#cfc4e8';
  ctx.beginPath(); ctx.arc(0, -20, 8.5, 0, 7); ctx.fill();
  ctx.fillStyle = cls.dark;
  ctx.beginPath();
  ctx.arc(0, -21, 9.5, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(0, -30, -9.5, -21);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,12,30,0.5)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, -20, 8.5, 0, 7); ctx.stroke();
  // Eyes.
  ctx.fillStyle = u.side === 'player' ? '#2a1c10' : '#ff5e4d';
  ctx.beginPath(); ctx.arc(3, -19, 1.7, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(-2.5, -19, 1.4, 0, 7); ctx.fill();
  // Class gear.
  ctx.lineCap = 'round';
  if (u.cls === 'vanguard') {
    ctx.fillStyle = '#c8d2e0';
    rr(ctx, 8, -12, 15, 30, 6); ctx.fill();
    ctx.strokeStyle = '#5a6a80'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(15.5, 2, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e8eef7'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-22, -16); ctx.stroke();
  } else if (u.cls === 'lancer') {
    ctx.strokeStyle = '#d9b380'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-14, 20); ctx.lineTo(24, -26); ctx.stroke();
    ctx.fillStyle = '#e8eef7';
    ctx.beginPath();
    ctx.moveTo(24, -26); ctx.lineTo(31, -34); ctx.lineTo(20, -30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4fc3d9';
    ctx.beginPath();
    ctx.moveTo(14, -14); ctx.lineTo(26, -10); ctx.lineTo(15, -6);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === 'archer') {
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(13, -2, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(13 + 17 * Math.cos(-1.25), -2 + 17 * Math.sin(-1.25));
    ctx.lineTo(13 + 17 * Math.cos(1.25), -2 + 17 * Math.sin(1.25));
    ctx.stroke();
    ctx.fillStyle = '#5c4020';
    ctx.fillRect(-16, -12, 6, 18);
  } else if (u.cls === 'pyre') {
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(14, 22); ctx.lineTo(18, -22); ctx.stroke();
    const fl = 1 + Math.sin(t * 9 + u.id) * 0.18;
    const g = ctx.createRadialGradient(18, -28, 1, 18, -28, 13 * fl);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.5, '#f2822e');
    g.addColorStop(1, 'rgba(200,60,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(18, -28, 13 * fl, 0, 7); ctx.fill();
    ctx.fillStyle = '#7c2a12';
    ctx.beginPath();
    ctx.moveTo(-9, -24); ctx.lineTo(0, -38); ctx.lineTo(9, -24);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === 'mender') {
    ctx.strokeStyle = '#8a742f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(20, -14); ctx.stroke();
    const g = ctx.createRadialGradient(21, -6, 1, 21, -6, 15);
    g.addColorStop(0, 'rgba(255,244,190,0.95)');
    g.addColorStop(1, 'rgba(255,210,100,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(21, -6, 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    rr(ctx, 15, -14, 12, 16, 3); ctx.fill();
    ctx.strokeStyle = '#7a5c14'; ctx.lineWidth = 1.8; ctx.stroke();
  } else if (u.cls === 'storm') {
    // Wren: tall staff crowned with a crackling storm orb, violet hood.
    ctx.strokeStyle = '#3d2c63'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(15, 24); ctx.lineTo(19, -24); ctx.stroke();
    const crackle = 1 + Math.sin(t * 13 + u.id * 2) * 0.22;
    const g = ctx.createRadialGradient(19, -30, 1, 19, -30, 14 * crackle);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#b79cff');
    g.addColorStop(1, 'rgba(110,70,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(19, -30, 14 * crackle, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e6dcff'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(14, -36); ctx.lineTo(20, -29); ctx.lineTo(16, -28); ctx.lineTo(23, -21);
    ctx.stroke();
    ctx.fillStyle = '#4b3485';
    ctx.beginPath();
    ctx.moveTo(-10, -22); ctx.lineTo(-2, -40); ctx.lineTo(9, -23);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === 'cultist') {
    // Ash cultist: censer swinging, ash-grey veil, ember beads.
    ctx.strokeStyle = '#6e4a1d'; ctx.lineWidth = 2.4;
    const swing = Math.sin(t * 2.6 + u.id) * 5;
    ctx.beginPath(); ctx.moveTo(12, -8); ctx.lineTo(20 + swing, 6); ctx.stroke();
    const g = ctx.createRadialGradient(20 + swing, 10, 1, 20 + swing, 10, 13);
    g.addColorStop(0, 'rgba(255,220,150,0.95)');
    g.addColorStop(1, 'rgba(217,160,91,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(20 + swing, 10, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a6a35';
    rr(ctx, 14 + swing, 4, 12, 12, 4); ctx.fill();
    ctx.fillStyle = 'rgba(240,230,210,0.85)';
    ctx.beginPath();
    ctx.moveTo(-9, -26); ctx.quadraticCurveTo(0, -34, 9, -26);
    ctx.lineTo(7, -12); ctx.quadraticCurveTo(0, -17, -7, -12);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === 'heart') {
    // The Ember Heart: a beating molten core in a cage of black ribs.
    const beat = 1 + Math.sin(t * 4.4) * 0.09;
    const g = ctx.createRadialGradient(0, -4, 2, 0, -4, 30 * beat);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.4, '#ff7847');
    g.addColorStop(0.75, '#c73e14'); g.addColorStop(1, 'rgba(124,29,8,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, -4, 28 * beat, 0, 7); ctx.fill();
    ctx.fillStyle = '#e23b1e';
    ctx.beginPath();
    ctx.moveTo(0, 14 * beat);
    ctx.bezierCurveTo(-20 * beat, -2, -13 * beat, -20 * beat, 0, -11 * beat);
    ctx.bezierCurveTo(13 * beat, -20 * beat, 20 * beat, -2, 0, 14 * beat);
    ctx.fill();
    ctx.strokeStyle = '#2c1408'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(sgn * 6, -20 + i * 13);
        ctx.quadraticCurveTo(sgn * 26, -14 + i * 13, sgn * 20, 2 + i * 12);
        ctx.stroke();
      }
    }
  } else if (u.cls === 'husk') {
    ctx.strokeStyle = '#463a6b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(22, 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-20, 10); ctx.stroke();
    ctx.fillStyle = '#2c2145';
    ctx.beginPath();
    ctx.moveTo(-8, -24); ctx.lineTo(-3, -34); ctx.lineTo(2, -25);
    ctx.lineTo(7, -33); ctx.lineTo(9, -23); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'spitter') {
    ctx.fillStyle = '#e08ab4';
    ctx.beginPath(); ctx.arc(-4, -2, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd3e6';
    ctx.beginPath(); ctx.arc(-7, -6, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#66284a';
    ctx.beginPath(); ctx.ellipse(7, -17, 5, 3.4, 0, 0, 7); ctx.fill();
  } else if (u.cls === 'brute') {
    ctx.fillStyle = '#3a2318';
    rr(ctx, -16, -34, 32, 12, 5); ctx.fill();
    const g = ctx.createRadialGradient(0, 2, 2, 0, 2, 16);
    g.addColorStop(0, '#ffd98a'); g.addColorStop(0.6, '#f26b2e');
    g.addColorStop(1, 'rgba(160,50,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 2, 15, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5c2812'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(13, -6); ctx.lineTo(24, 10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -6); ctx.lineTo(-24, 10); ctx.stroke();
  } else if (u.cls === 'wraith') {
    ctx.fillStyle = 'rgba(160,240,230,0.5)';
    ctx.beginPath();
    ctx.moveTo(-14, 24);
    ctx.quadraticCurveTo(-8, 12, -12, 22);
    ctx.quadraticCurveTo(-3, 14, 0, 26);
    ctx.quadraticCurveTo(5, 13, 9, 23);
    ctx.quadraticCurveTo(13, 12, 14, 24);
    ctx.quadraticCurveTo(14, -6, 0, -14);
    ctx.quadraticCurveTo(-14, -6, -14, 24);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === 'captain') {
    ctx.fillStyle = '#6e1414';
    ctx.beginPath();
    ctx.moveTo(-12, -12); ctx.lineTo(-26, 22); ctx.lineTo(-8, 24);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8eef7'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(12, 4); ctx.lineTo(26, -18); ctx.stroke();
    ctx.fillStyle = '#2c2c38';
    ctx.beginPath();
    ctx.moveTo(-9, -24); ctx.quadraticCurveTo(-18, -38, -22, -34);
    ctx.quadraticCurveTo(-13, -30, -8, -27); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(9, -24); ctx.quadraticCurveTo(18, -38, 22, -34);
    ctx.quadraticCurveTo(13, -30, 8, -27); ctx.closePath(); ctx.fill();
  }
  if (u.flash > 0) {
    ctx.globalAlpha = Math.min(0.75, u.flash);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -4, 24, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Name + HP bar (unflipped, readable at thumbnail size).
  const bw = 52, bx = cx - bw / 2, by = cy - 46 * big;
  ctx.fillStyle = 'rgba(14,10,22,0.78)';
  rr(ctx, bx - 2, by - 15, bw + 4, 26, 6); ctx.fill();
  text(ctx, u.name, cx, by - 8, 11.5, u.side === 'player' ? '#bfe3ff' : '#ffc4b8', 'center', '700');
  ctx.fillStyle = '#3a2c4e';
  ctx.fillRect(bx, by, bw, 7);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7ed957' : frac > 0.25 ? '#f2c541' : '#e23b3b';
  ctx.fillRect(bx, by, bw * frac, 7);
  text(ctx, u.hp + '', cx, by + 3.5, 9.5, '#14101d', 'center', '800');
  if (u.stun > 0) text(ctx, '★ stunned', cx, by - 24, 12, '#ffd98a', 'center', '800');
  if (u.guard) {
    // Braced shield badge: defence bonus readable at thumbnail size.
    ctx.fillStyle = 'rgba(24,52,84,0.94)';
    rr(ctx, cx + 18, by - 34, 44, 19, 6); ctx.fill();
    ctx.strokeStyle = '#8fd1ff'; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, '◆ +' + (3 + (u.guardBonus || 0)), cx + 40, by - 24, 12, '#bfe3ff', 'center', '800');
    ctx.strokeStyle = 'rgba(143,209,255,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 27, 31, 0, Math.PI * 0.15, Math.PI * 0.85, true);
    ctx.stroke();
  }
  if (u.burn > 0) {
    ctx.fillStyle = 'rgba(90,34,10,0.94)';
    rr(ctx, cx - 62, by - 34, 48, 19, 6); ctx.fill();
    ctx.strokeStyle = '#f2822e'; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, '♨ burn ' + u.burn, cx - 38, by - 24, 11.5, '#ffc49a', 'center', '800');
  }
  if (u.acted && u.side === 'player' && state.phase === 'player') {
    text(ctx, '✓', cx + 30, cy + 22, 16, '#7ed957', 'center', '800');
  }
}

function drawSidebar(ctx, state, t) {
  const x = SIDE.x;
  panel(ctx, x, 8, SIDE.w, VIEW.h - 16);
  text(ctx, 'EMBERGRID', x + 18, 30, 27, GOLD, 'left', '800');
  text(ctx, 'COMMAND', x + 18, 56, 15, DIM, 'left', '700');
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.command;
  ctx.fillStyle = state.difficulty === 'nightmare' ? 'rgba(110,20,20,0.9)'
    : state.difficulty === 'story' ? 'rgba(30,70,50,0.9)' : 'rgba(70,52,20,0.9)';
  rr(ctx, x + SIDE.w - 150, 54, 132, 28, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,170,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
  text(ctx, diff.name.toUpperCase() + ' ×' + diff.scoreMult,
    x + SIDE.w - 84, 68, 14, '#ffe9c4', 'center', '800');
  text(ctx, state.mapTitle || '', x + 18, 86, 17, INK, 'left', '700');
  // Campaign progress: four lantern pips, lit as maps are cleared,
  // the current map ringed — the whole road at a glance.
  for (let i = 0; i < MAPS.length; i++) {
    const px = x + SIDE.w - 118 + i * 28;
    const cleared = i < (state.stats ? state.stats.mapsCleared : 0);
    const current = i === state.mapIndex;
    ctx.fillStyle = cleared ? '#f2a541' : current ? '#ffe9a8' : 'rgba(201,184,150,0.3)';
    ctx.beginPath(); ctx.arc(px, 86, current ? 7 : 5.5, 0, 7); ctx.fill();
    if (current) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, 86, 10.5, 0, 7); ctx.stroke();
    }
    if (cleared) text(ctx, '✓', px, 86, 10, '#2a1a08', 'center', '800');
  }
  wrap(ctx, 'Objective: ' + (state.objective || ''), x + 18, 108, SIDE.w - 36, 14.5, '#ffd98a', 20);
  const phaseLabel = state.phase === 'player' ? 'YOUR TURN' :
    state.phase === 'enemy' ? 'ENEMY TURN' : '…';
  const weatherLabel = state.weather === 'ashstorm'
    ? '  ·  ♨ ASH STORM (ranged −12%)' : '';
  const momentumLabel = state.momentum > 0
    ? '  ·  Momentum ' + '●'.repeat(state.momentum) +
      '○'.repeat(5 - state.momentum) + ' +' + state.momentum * 2 + '% hit'
    : '';
  text(ctx, 'Round ' + state.round + '  ·  ' + phaseLabel + weatherLabel,
    x + 18, 150, 15.5,
    state.weather === 'ashstorm' ? '#e8c9a0'
      : state.phase === 'player' ? '#8fd1ff' : '#ff9d8a', 'left', '800');
  if (momentumLabel) {
    text(ctx, momentumLabel.trim(), x + SIDE.w - 18, 150, 13, '#ffd98a', 'right', '700');
  }
  // Objective progress, always visible: shrine, boss bar, or rout count.
  const map = MAPS[state.mapIndex];
  const foesLeft = state.units.filter(u => u.side === 'enemy' && u.hp > 0).length;
  if (state.shrine) {
    text(ctx, 'Shrine lantern ' + Math.max(0, state.shrine.hp) + '/' + state.shrine.maxHp +
      (state.defendRounds ? '  ·  hold ' + Math.max(0, state.defendRounds - state.round + 1) + ' more round(s)' : '') +
      '  ·  ' + foesLeft + ' husks left',
      x + 18, 176, 14, '#ffe9a8', 'left', '700');
  } else if (map && map.kind === 'boss') {
    const boss = state.units.find(u => u.cls === (map.bossCls || 'captain'));
    if (boss) {
      text(ctx, CLASSES[boss.cls].name + '  ' + Math.max(0, boss.hp) + '/' + boss.maxHp +
        ' HP  ·  ' + foesLeft + ' foes on the field',
        x + 18, 172, 14, '#ffb59a', 'left', '800');
      ctx.fillStyle = '#3a2c4e';
      rr(ctx, x + 18, 182, SIDE.w - 36, 9, 4); ctx.fill();
      ctx.fillStyle = '#e4572e';
      if (boss.hp > 0) {
        rr(ctx, x + 18, 182, (SIDE.w - 36) * Math.max(0, boss.hp / boss.maxHp), 9, 4);
        ctx.fill();
      }
    }
  } else {
    text(ctx, foesLeft + ' husks left to rout  ·  ' +
      state.units.filter(u => u.side === 'player' && u.hp > 0).length + '/6 wardens standing',
      x + 18, 176, 14, '#ffe9a8', 'left', '700');
  }
  // Turn order strip: wardens first, then husks; check = already acted.
  text(ctx, 'TURN ORDER', x + 18, 202, 12.5, DIM, 'left', '800');
  const order = [...state.units].filter(u => u.hp > 0)
    .sort((a, b) => (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
  order.forEach((u, i) => {
    const ox = x + 18 + (i % 8) * 47, oy = 218 + Math.floor(i / 8) * 44;
    const cls = CLASSES[u.cls];
    ctx.fillStyle = cls.dark;
    rr(ctx, ox, oy, 42, 38, 8); ctx.fill();
    ctx.strokeStyle = state.activeUnit === u ? '#ffffff' :
      state.selected === u ? GOLD : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = state.activeUnit === u || state.selected === u ? 2.5 : 1;
    ctx.stroke();
    text(ctx, cls.glyph, ox + 21, oy + 13, 17, cls.color, 'center', '800');
    // HP bar, then XP pips for wardens (3 pips = next level).
    ctx.fillStyle = '#3a2c4e'; ctx.fillRect(ox + 5, oy + 24, 32, 5);
    ctx.fillStyle = u.hp / u.maxHp > 0.3 ? '#7ed957' : '#e23b3b';
    ctx.fillRect(ox + 5, oy + 24, 32 * Math.max(0, u.hp / u.maxHp), 5);
    if (u.side === 'player') {
      for (let p = 0; p < 3; p++) {
        ctx.fillStyle = p < (u.xp || 0) ? '#ffd98a' : 'rgba(255,217,138,0.25)';
        ctx.beginPath();
        ctx.arc(ox + 13 + p * 8, oy + 34, 2.6, 0, 7);
        ctx.fill();
      }
      if ((u.level || 1) > 1) {
        text(ctx, 'Lv' + u.level, ox + 35, oy + 34, 9.5, '#ffd98a', 'center', '800');
      }
    }
    if (u.acted) text(ctx, '✓', ox + 36, oy + 9, 13, '#7ed957', 'center', '800');
    if (u.stun > 0) text(ctx, '★', ox + 7, oy + 9, 12, '#ffd98a', 'center', '800');
    if (u.burn > 0) text(ctx, '♨', ox + 7, oy + 20, 11, '#f2822e', 'center', '800');
    if (u.guard) text(ctx, '◆', ox + 36, oy + 20, 11, '#8fd1ff', 'center', '800');
  });
  const cardY = 218 + Math.ceil(Math.max(1, order.length) / 8) * 44 + 8;
  drawUnitCard(ctx, state, x + 16, Math.min(cardY, 330), SIDE.w - 32);
  // When no action buttons are up, the controls reminder fills the space.
  if (state.phase === 'player' && state.mode === 'select') {
    panel(ctx, x + 16, 448, SIDE.w - 32, 128, 'rgba(40,30,58,0.92)');
    text(ctx, 'COACH', x + 32, 468, 12.5, '#8fd1ff', 'left', '800');
    const hintY = wrap(ctx, (state.hint || '').replace(/^Coach: /, ''),
      x + 32, 490, SIDE.w - 64, 14, INK, 19);
    text(ctx, '1 Attack · 2 Ability · 3 Wait · 4 Guard · X Danger · E End',
      x + 32, Math.min(hintY + 8, 552), 13.5, '#ffd98a', 'left', '700');
    text(ctx, 'Tab next warden · Esc undoes a move · H help',
      x + 32, Math.min(hintY + 30, 570), 13, DIM, 'left', '500');
  }
}

function drawUnitCard(ctx, state, x, y, w) {
  const info = state.forecastInfo;
  if (info && info.f) {
    const { attacker, target, f } = info;
    panel(ctx, x, y, w, 118, 'rgba(58,30,36,0.95)');
    text(ctx, info.chain ? '⚡ CHAIN LIGHTNING FORECAST' : 'FORECAST',
      x + 14, y + 17, 13, info.chain ? '#d6c2ff' : '#ff9d8a', 'left', '800');
    text(ctx, attacker.name + ' → ' + target.name, x + 14, y + 40, 19, INK, 'left', '800');
    if (info.chain) {
      // Lightning never misses and ignores defence: say exactly that.
      const firstDmg = 6 + (attacker.chainBonus || 0);
      text(ctx, 'always hits', x + 14, y + 66, 18, '#d6c2ff', 'left', '800');
      text(ctx, firstDmg + ' dmg first strike  ·  leaves ' +
        Math.max(0, target.hp - firstDmg) + ' HP',
        x + 150, y + 66, 16.5, INK, 'left', '700');
    } else {
      text(ctx, f.hit + '% hit · ' + f.crit + '% crit', x + 14, y + 66, 18, '#ffd98a', 'left', '800');
      text(ctx, f.dmg + ' dmg' + (f.kills ? '  ·  DEFEATS!' : '  ·  leaves ' + f.targetHpAfter + ' HP'),
        x + 196, y + 66, 16.5, f.kills ? '#7ed957' : INK, 'left', '700');
    }
    // Target HP bar with the forecast damage carved out in red.
    const shownDmg = info.chain ? 6 + (attacker.chainBonus || 0) : f.dmg;
    const hpAfter = Math.max(0, target.hp - shownDmg);
    ctx.fillStyle = '#3a2c4e';
    rr(ctx, x + 14, y + 80, w - 28, 8, 4); ctx.fill();
    ctx.fillStyle = '#7ed957';
    if (hpAfter > 0) {
      rr(ctx, x + 14, y + 80, (w - 28) * hpAfter / target.maxHp, 8, 4); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,90,70,0.85)';
    const lostX = x + 14 + (w - 28) * hpAfter / target.maxHp;
    ctx.fillRect(lostX, y + 80, (w - 28) * Math.min(shownDmg, target.hp) / target.maxHp, 8);
    if (info.chain) {
      const arcs = info.chain.map((c, i) => c.name + ' −' + [6, 4, 3][i]).join('  ⚡  ');
      text(ctx, 'Arcs: ' + arcs, x + 14, y + 103, 13.5, '#d6c2ff', 'left', '700');
    } else {
      const sub = f.reasons.length ? f.reasons.join(' · ') : 'clean shot, no modifiers';
      text(ctx, sub, x + 14, y + 103, 13, DIM, 'left', '600');
      if (f.counter) {
        text(ctx, f.counterKills
          ? '⚠ Counter KILLS ' + attacker.name + '!'
          : 'Counter: ' + f.counter.hit + '% for ' + f.counter.dmg,
          x + w - 14, y + 103, 13, f.counterKills ? '#ff6b5e' : '#ff9d8a', 'right', '800');
      }
    }
    return;
  }
  const u = state.hoverUnit || state.selected;
  if (!u) {
    panel(ctx, x, y, w, 104);
    text(ctx, state.phase === 'player' ? 'Select a warden to move.' : 'The husks are moving…',
      x + 14, y + 30, 17, INK, 'left', '700');
    wrap(ctx, 'Blue tiles = movement. Red tiles = attack range. ' +
      'Hover any unit or tile to inspect it.', x + 14, y + 58, w - 28, 14, DIM, 20);
    return;
  }
  const cls = CLASSES[u.cls];
  panel(ctx, x, y, w, 118);
  ctx.fillStyle = cls.dark;
  rr(ctx, x + 12, y + 12, 46, 46, 9); ctx.fill();
  text(ctx, cls.glyph, x + 35, y + 36, 26, cls.color, 'center', '800');
  text(ctx, u.name + '  ·  ' + cls.name +
    (u.side === 'player' ? '  ·  Lv' + (u.level || 1) : ''),
    x + 70, y + 26, 19, INK, 'left', '800');
  text(ctx, 'HP ' + u.hp + '/' + u.maxHp + '   Move ' + u.movePts +
    '   Atk ' + u.atk + '   Def ' + u.def + '   Range ' +
    cls.range[0] + '–' + cls.range[1] +
    (u.side === 'player' ? '   XP ' + (u.xp || 0) + '/3' : ''),
    x + 70, y + 50, 14.5, '#ffd98a', 'left', '700');
  wrap(ctx, cls.role, x + 14, y + 76, w - 28, 13.5, DIM, 17);
  const status = [
    u.guard ? '◆ Guarding +' + (3 + (u.guardBonus || 0)) : '',
    u.burn > 0 ? '♨ Burning ' + u.burn : '',
    u.stun > 0 ? '★ Stunned' : '',
  ].filter(Boolean).join('   ');
  if (cls.ability) {
    text(ctx, '✦ ' + cls.ability.name + (u.cd > 0 ? ' (ready in ' + u.cd + ')' : ' — ready') +
      (status ? '    ' + status : ''),
      x + 14, y + 104, 13.5, u.cd > 0 ? DIM : '#8fd1ff', 'left', '700');
  } else if (status) {
    text(ctx, status, x + 14, y + 104, 13.5, '#ffd98a', 'left', '700');
  }
}

function drawButtons(ctx, state) {
  for (const b of layoutButtons(state)) {
    const hot = state.hoverBtn === b.id;
    const disabled = b.id === 'act:ability' && state.selected && state.selected.cd > 0;
    const primary = ['start', 'deploy', 'endturn', 'again', 'continue'].includes(b.id) ||
      (b.id.startsWith('diff:') && state.difficulty === b.id.slice(5)) ||
      (b.id === 'dangerbtn' && state.dangerOn);
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = disabled ? 'rgba(70,60,85,0.9)' :
      primary ? (hot ? '#ffb84d' : GOLD) : hot ? 'rgba(84,64,110,0.95)' : 'rgba(52,40,74,0.95)';
    ctx.fill();
    ctx.strokeStyle = primary ? '#8a5216' : 'rgba(242,165,65,0.5)';
    ctx.lineWidth = 1.5; ctx.stroke();
    if (b.id.startsWith('boon:')) {
      text(ctx, '✦', b.x + b.w / 2, b.y + 52, 40, GOLD, 'center', '800');
      text(ctx, b.label, b.x + b.w / 2, b.y + 104, 23, INK, 'center', '800');
      ctx.save();
      ctx.translate(b.x + 24, 0);
      wrap(ctx, b.sub, 0, b.y + 142, b.w - 48, 16, DIM, 23);
      ctx.restore();
    } else {
      // Wide buttons with a descriptive sub-line stack label over sub;
      // compact action buttons keep their key hint at the right edge.
      const stacked = b.sub && (b.h > 56 || b.id.startsWith('diff:') ||
        b.id === 'continue');
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 - (stacked ? 10 : 0),
        b.h > 56 ? 24 : 19, primary ? '#2a1a08' : disabled ? '#9a8fb0' : INK, 'center', '800');
      if (stacked) {
        text(ctx, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 15, 13,
          primary ? '#5c3d10' : DIM, 'center', '600');
      } else if (b.sub) {
        text(ctx, b.sub, b.x + b.w - 16, b.y + b.h / 2, 14, DIM, 'right', '700');
      }
    }
  }
}

// Battle log with a colour language: gold for triumphs and level-ups,
// red for danger and falls, violet for lightning, green for healing,
// ash-grey for weather. The newest line is always brightest.
function logStyle(line) {
  if (/level|crumbles|cleared|still burns|goes out|Boon chosen/i.test(line)) {
    return { icon: '★', color: '#ffd98a' };
  }
  if (/fallen|shatters|batters|pulses|reinforcements|momentum breaks/i.test(line)) {
    return { icon: '⚠', color: '#ff9d8a' };
  }
  if (/Chain Lightning|lightning/i.test(line)) return { icon: '⚡', color: '#d6c2ff' };
  if (/mends|tends|heals|patched/i.test(line)) return { icon: '✚', color: '#9fe870' };
  if (/ash storm|Burning|burns|scorched/i.test(line)) return { icon: '♨', color: '#f2a56b' };
  if (/Danger zone|braces|Guard/i.test(line)) return { icon: '◆', color: '#8fd1ff' };
  if (/misses/i.test(line)) return { icon: '·', color: '#c9b896' };
  return { icon: '›', color: INK };
}

function drawLog(ctx, state) {
  panel(ctx, BOARD.x, BOARD.y + BOARD.h + 12, BOARD.w, 92);
  const lines = state.log.slice(-4);
  lines.forEach((line, i) => {
    const style = logStyle(line);
    const newest = i === lines.length - 1;
    const y = BOARD.y + BOARD.h + 32 + i * 21;
    ctx.globalAlpha = newest ? 1 : 0.55 + i * 0.14;
    text(ctx, style.icon, BOARD.x + 18, y, 15, style.color, 'center', '800');
    text(ctx, line, BOARD.x + 36, y, 15.5,
      newest ? style.color : DIM, 'left', newest ? '700' : '500');
    ctx.globalAlpha = 1;
  });
  // Terrain readout lives in the header (drawn with the map title), so the
  // log lines below never collide with it.
}

function drawFx(ctx, state, t) {
  // Chain lightning arcs: jagged violet bolts between victims, with a
  // white core. Segment jitter is seeded by position so bolts crackle
  // in place instead of swimming.
  for (const arc of state.chainFx || []) {
    const a = tileCenter(arc.x1, arc.y1);
    const b = tileCenter(arc.x2, arc.y2);
    const alpha = Math.min(1, arc.life * 1.6);
    for (const [width, color] of [[5, 'rgba(150,110,255,' + alpha * 0.55 + ')'],
                                  [2.2, 'rgba(240,235,255,' + alpha + ')']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 16);
      const segs = 6;
      for (let i = 1; i < segs; i++) {
        const f = i / segs;
        const jx = (speckle(arc.x1 * 7 + i, arc.y2 * 3, Math.floor(t * 14)) - 0.5) * 26;
        const jy = (speckle(arc.y1 * 5 + i, arc.x2 * 3, Math.floor(t * 14) + 9) - 0.5) * 26;
        ctx.lineTo(a.x + (b.x - a.x) * f + jx, (a.y - 16) + (b.y - 16 - (a.y - 16)) * f + jy);
      }
      ctx.lineTo(b.x, b.y - 16);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(230,220,255,' + alpha + ')';
    ctx.beginPath(); ctx.arc(b.x, b.y - 16, 6, 0, 7); ctx.fill();
  }
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const pr of state.projectiles) {
    ctx.strokeStyle = pr.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pr.x - pr.vx * 0.05, pr.y - pr.vy * 0.05);
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(pr.x, pr.y, 4, 0, 7); ctx.fill();
  }
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = '800 ' + f.size + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(16,10,26,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  if (state.banner && state.banner.t > 0) {
    const a = Math.min(1, state.banner.t * 2.2);
    ctx.globalAlpha = a;
    const bw = 560, bx = (BOARD.x + BOARD.w / 2) - bw / 2, by = 330;
    panel(ctx, bx, by, bw, 104, 'rgba(24,16,38,0.88)');
    text(ctx, state.banner.text, BOARD.x + BOARD.w / 2, by + 40, 42,
      state.banner.color || GOLD, 'center', '800');
    if (state.banner.sub) {
      text(ctx, state.banner.sub, BOARD.x + BOARD.w / 2, by + 76, 18, INK, 'center', '600');
    }
    ctx.globalAlpha = 1;
  }
}

function drawTitle(ctx, state, t) {
  // A living backdrop: the first map, wardens and husks facing off.
  if (state.grid) {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, t);
    ctx.fillStyle = 'rgba(16,10,28,0.45)';
    ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    for (const u of state.units) if (u.hp > 0) drawUnit(ctx, state, u, t);
  }
  panel(ctx, 220, 72, 840, 384, 'rgba(24,16,38,0.92)');
  text(ctx, 'EMBERGRID', 640, 148, 84, GOLD, 'center', '800');
  text(ctx, 'C O M M A N D', 640, 214, 44, INK, 'center', '800');
  text(ctx, 'A turn-based tactics game of six wardens and a dying light.',
    640, 272, 21, DIM, 'center', '600');
  text(ctx, 'Danger-zone planning · guard stance · burning & chain lightning',
    640, 310, 18.5, '#ffd98a', 'center', '700');
  text(ctx, '4 maps: ford → shrine → Captain Vess → the Ember Heart itself',
    640, 340, 18.5, '#ffd98a', 'center', '700');
  text(ctx, 'Forecasts you can trust · enemy AI that heals, flanks and retreats',
    640, 370, 17, INK, 'center', '600');
  text(ctx, 'Pick a difficulty — progress auto-saves. Mouse, keys & touch command.',
    640, 404, 16, DIM, 'center', '500');
  text(ctx, 'Bram · Sef · Ila · Odric · Pell · Wren the Stormcaller',
    640, 432, 16, '#b79cff', 'center', '700');
}

function drawBrief(ctx, state) {
  panel(ctx, 290, 170, 700, 340, 'rgba(24,16,38,0.94)');
  text(ctx, state.mapTitle, 640, 228, 40, GOLD, 'center', '800');
  text(ctx, state.objective, 640, 282, 22, '#ffd98a', 'center', '700');
  ctx.save(); ctx.translate(370, 0);
  wrap(ctx, state.intro, 0, 336, 540, 19, INK, 28);
  ctx.restore();
  const alive = state.units.filter(u => u.side === 'player' && u.hp > 0).length;
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.command;
  text(ctx, 'Wardens standing: ' + alive + ' / 6   ·   ' + diff.name +
    ' (score ×' + diff.scoreMult + ')' +
    (state.boonsTaken.length ? '   ·   Boons: ' + state.boonsTaken.join(', ') : ''),
    640, 470, 16.5, DIM, 'center', '600');
  text(ctx, 'Progress auto-saved — Continue resumes here from the title screen.',
    640, 498, 14.5, '#8fd1ff', 'center', '600');
}

function drawBoon(ctx, state) {
  panel(ctx, 190, 150, 900, 140, 'rgba(24,16,38,0.94)');
  text(ctx, 'THE LANTERN HOLDS', 640, 200, 44, GOLD, 'center', '800');
  text(ctx, 'Choose one boon for the road ahead. It lasts the whole campaign.',
    640, 252, 20, INK, 'center', '600');
  text(ctx, 'Wardens are patched up between maps (+2 max HP each). ' +
    'Keys 1–3 also choose.', 640, 606, 17, DIM, 'center', '500');
  if (state.boonsTaken && state.boonsTaken.length) {
    text(ctx, 'Boons already sworn: ' + state.boonsTaken.join(' · ') +
      '   ·   Next: ' + (MAPS[state.mapIndex + 1]
        ? MAPS[state.mapIndex + 1].title : 'dawn'),
      640, 640, 16, '#8fd1ff', 'center', '600');
  }
}

function drawEnd(ctx, state, won) {
  panel(ctx, 290, 150, 700, 420, 'rgba(24,16,38,0.94)');
  text(ctx, won ? 'DAWN OVER THE VALLEY' : 'THE LIGHT GOES OUT', 640, 222, 46,
    won ? GOLD : '#ff9d8a', 'center', '800');
  text(ctx, won ? 'The first fire is out, and the lanterns still burn.'
                : 'The husks keep the valley tonight. Regroup and return.',
    640, 276, 20, INK, 'center', '600');
  const s = state.stats;
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.command;
  const rows = [
    ['Maps cleared', s.mapsCleared + ' / 4'],
    ['Difficulty', diff.name + ' (score ×' + diff.scoreMult + ')'],
    ['Rounds fought', s.rounds],
    ['Husks defeated', s.kills],
    ['Wardens fallen', s.fallen],
    ['Damage dealt / taken', s.dealt + ' / ' + s.taken],
    ['Final score', state.finalScore || 0],
  ];
  rows.forEach((r, i) => {
    text(ctx, r[0], 470, 322 + i * 33, 18.5, DIM, 'left', '600');
    text(ctx, '' + r[1], 810, 322 + i * 33, 18.5,
      i === rows.length - 1 ? GOLD : INK, 'right', '800');
  });
  if (won) {
    const stars = s.fallen === 0 ? '★★★  FLAWLESS COMMAND' :
      s.fallen <= 2 ? '★★☆  A HARD-WON DAWN' : '★☆☆  DAWN, AT A PRICE';
    text(ctx, stars, 640, 556, 24, GOLD, 'center', '800');
  }
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(10,6,18,0.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 220, 56, 840, 688, 'rgba(24,16,38,0.97)');
  text(ctx, 'HOW TO COMMAND', 640, 102, 38, GOLD, 'center', '800');
  HELP_LINES.forEach((line, i) => {
    text(ctx, line, 272, 140 + i * 26.5, 17, INK, 'left', '500');
  });
  text(ctx, 'Abilities: Shield Slam stuns · Skewer pierces · Rain Volley splashes ·',
    272, 596, 16.5, '#8fd1ff', 'left', '600');
  text(ctx, 'Cinder Nova burns · Mend heals 10 · Chain Lightning arcs to 2 more foes.',
    272, 620, 16.5, '#8fd1ff', 'left', '600');
}

function drawPaused(ctx, state) {
  ctx.fillStyle = 'rgba(10,6,18,0.66)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 420, 140, 440, 556, 'rgba(24,16,38,0.96)');
  text(ctx, 'PAUSED', 640, 192, 44, GOLD, 'center', '800');
  text(ctx, state.mapTitle || '', 640, 230, 17, DIM, 'center', '600');
  // Live settings readout: every toggle the player can flip mid-battle,
  // with its current value and key, so pause doubles as the manual.
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.command;
  const rows = [
    ['Difficulty', diff.name + ' (score ×' + diff.scoreMult + ')'],
    ['Animation speed', (state.speed || 1) + '×   ·   F'],
    ['Danger zone', (state.dangerOn ? 'shown' : 'hidden') + '   ·   X'],
    ['Grid coordinates', (state.coords ? 'shown' : 'hidden') + '   ·   G'],
    ['Sound', (state.muted ? 'muted' : 'on') + '   ·   M'],
    ['Momentum', state.momentum > 0
      ? '●'.repeat(state.momentum) + ' +' + state.momentum * 2 + '% hit'
      : 'none — score a kill'],
    ['Weather', state.weather === 'ashstorm'
      ? 'ash storm (ranged −12%)' : 'clear'],
    ['Campaign', 'map ' + (state.mapIndex + 1) + ' of ' + MAPS.length +
      '   ·   auto-saved'],
  ];
  rows.forEach((row, i) => {
    const y = 268 + i * 26;
    text(ctx, row[0], 470, y, 15.5, DIM, 'left', '600');
    text(ctx, row[1], 810, y, 15.5, INK, 'right', '700');
  });
}

export function draw(ctx, state, t) {
  drawBackground(ctx, t, state.weather === 'ashstorm');
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  if (state.screen === 'title') {
    drawTitle(ctx, state, t);
  } else if (state.screen === 'battle' || state.screen === 'brief') {
    text(ctx, state.mapTitle || '', BOARD.x, 34, 24, INK, 'left', '800');
    text(ctx, state.objective || '', BOARD.x, 62, 16.5, '#ffd98a', 'left', '600');
    const tile = state.hover || state.cursor;
    if (tile && state.screen === 'battle') {
      const terr = terrainAt(state, tile.x, tile.y);
      text(ctx, terr.name + ' — ' + terr.note, BOARD.x + BOARD.w, 40, 14.5,
        '#ffd98a', 'right', '700');
    }
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, t);
    if (state.screen === 'battle') drawOverlays(ctx, state, t);
    const sorted = [...state.units].filter(u => u.hp > 0).sort((a, b) => a.y - b.y);
    for (const u of sorted) drawUnit(ctx, state, u, t);
    drawSidebar(ctx, state, t);
    drawLog(ctx, state);
    if (state.screen === 'brief') drawBrief(ctx, state);
  } else if (state.screen === 'boon') {
    drawBoon(ctx, state);
  } else if (state.screen === 'victory') {
    drawEnd(ctx, state, true);
  } else if (state.screen === 'defeat') {
    drawEnd(ctx, state, false);
  }
  drawFx(ctx, state, t);
  ctx.restore();
  drawButtons(ctx, state);
  if (state.paused && !state.help) drawPaused(ctx, state), drawButtons(ctx, state);
  if (state.help) drawHelp(ctx), drawButtons(ctx, state);
}

export { TERRAIN };
