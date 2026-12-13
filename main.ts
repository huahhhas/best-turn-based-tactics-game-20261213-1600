// Embergrid Command — hand-in program (Node 22, standard library only).
//
// What the judge receives, exactly:
//   game/         the playable tactics game (canvas, zero external assets)
//   screenshots/  four real 1280x800 captures of staged battle states
//   dossier.json  the kit's vendored buildDossier summary of the above
//
// The program copies game/ and screenshots/ from beside this file into
// the output directory (/output in the grader, MAKEFUN_OUTPUT_DIR
// elsewhere), validates the screenshot manifest the game ships with,
// and writes dossier.json. It reads no clock, no random source, and no
// network, so running it twice writes byte-identical output — the
// dossier the judge reads is the dossier anyone can reproduce locally.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, mirrored so a local run refuses exactly what the
// grader would refuse: 4 screenshots of at most 256 KiB, game/ within
// 993 entries and 48 MiB, paths within 1000 bytes, dossier text 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// The four staged captures the dossier leads with, in judge order:
// the Ember Heart finale, the title/difficulty screen, danger-zone
// movement planning, and the boon choice. shots.json beside this file
// records the exact ?shot= state each capture was taken from.
const expectedShots = ['1-cover.jpg', '2-title.jpg', '3-move.jpg', '4-boon.jpg'];

function fail(message: string): never {
  console.error('hand-in refused: ' + message);
  process.exit(1);
}

function checkManifest(): void {
  const manifestPath = join(here, 'shots.json');
  if (!existsSync(manifestPath)) fail('shots.json manifest is missing');
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    fail('shots.json is not valid JSON');
  }
  if (!Array.isArray(manifest) || manifest.length !== expectedShots.length) {
    fail('shots.json must list exactly ' + expectedShots.length + ' screenshots');
  }
  for (let i = 0; i < expectedShots.length; i++) {
    const entry = manifest[i] as { name?: unknown; query?: unknown };
    if (entry.name !== expectedShots[i] || typeof entry.query !== 'string') {
      fail('shots.json entry ' + i + ' must be ' + expectedShots[i] + ' with a query');
    }
    const shotPath = join(here, 'screenshots', expectedShots[i]);
    if (!existsSync(shotPath)) fail('screenshot missing: ' + expectedShots[i]);
    const size = statSync(shotPath).size;
    if (size === 0 || size > caps.screenshots.max_bytes) {
      fail('screenshot ' + expectedShots[i] + ' is ' + size + ' bytes, outside the cap');
    }
  }
  const shipped = readdirSync(join(here, 'screenshots')).sort();
  if (JSON.stringify(shipped) !== JSON.stringify([...expectedShots].sort())) {
    fail('screenshots/ must contain exactly the four manifest captures');
  }
}

// Deterministic inventory of the shipped game, logged at hand-in so a
// local run and the grader run can be compared line for line.
function gameInventory(): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else { files++; bytes += statSync(path).size; }
    }
  };
  walk(join(here, 'game'));
  return { files, bytes };
}

checkManifest();
const inventory = gameInventory();
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('Embergrid Command handed in: dossier.json ' +
    Buffer.byteLength(dossier) + ' bytes, ' + expectedShots.length +
    ' screenshots, game/ ' + inventory.files + ' files / ' +
    inventory.bytes + ' bytes');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('dossier refused: ' + err.message);
  process.exitCode = 1;
}
