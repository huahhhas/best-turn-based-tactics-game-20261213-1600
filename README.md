[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huahhhas/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huahhhas/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# Embergrid Command

A turn-based tactics game of six ember wardens and a dying light, built for
make.fun's "Make the best turn-based tactics game" bounty.

Command Bram the Vanguard, Sef the Lancer, Ila the Archer, Odric the Pyre
Mage, Pell the Mender, and Wren the Stormcaller across **four hand-built
maps**: rout the husks at the Burnt Ford, defend the Lantern Shrine for five
rounds, defeat Captain Vess in the Kiln Court, then cross the lava channel
and destroy the Ember Heart — the first fire itself — before its pulse
scorches the squad.

- **Real grid tactics** — Dijkstra movement ranges with terrain costs, path
  previews, attack ranges, counterattacks, flanking (+15% hit, 20% crit),
  and a forecast you can trust: hit %, crit %, damage, HP-after bar,
  counterattack (with a counter-kill warning), and every modifier named.
- **Danger-zone planning (X)** — every tile an enemy can strike next turn,
  hatched red and numbered by how many husks can reach it, including the
  Ember Heart's 3-tile pulse ring. Plan like a commander, not a gambler.
- **Guard stance (4)** — brace a warden for +3 defence (shield badge on the
  board) instead of attacking; the forecast and the enemy AI both respect
  it. Perfect for holding a basalt bridge.
- **Status effects that combine** — Odric's fire ignores cover and leaves
  foes Burning (2/round), Shield Slam stuns, Skewer pierces, Rain Volley
  splashes a 3×3, Mend restores 10 HP, and Wren's **Chain Lightning** arcs
  6 → 4 → 3 through clustered enemies, with the forecast naming every
  victim before you commit.
- **Terrain that changes the plan** — pinewood, ruins and obsidian give
  cover, high rock and obsidian extend ranged attacks, ember vents add
  damage but burn, ashwater and lava block, basalt bridges choke the
  crossing, and the shrine lantern heals whoever stands on it.
- **Enemy AI with a brain** — husks, cinder spitters, kiln brutes,
  life-draining smoke wraiths, a rallying captain, and **Ash Cultists who
  heal their allies** score every reachable tile and target: kills first,
  then finishing the wounded, sniping your support, cover, the shrine —
  and staying out of your threat zone when wounded.
- **Weather, momentum, veterans** — every third round an **ash storm**
  blinds ranged fire (−12% hit, both sides); kills build **Momentum**
  (+2% squad hit each, max +10%, broken by a fall); wardens earn XP and
  **level up** mid-campaign (+4 max HP, +1 attack), carried by the save.
- **A campaign, not a demo** — pick **Story / Command / Nightmare**
  difficulty (score ×1/×2/×3), choose a boon between maps (six, including
  Aegis Oath and Storm Sigil), reinforcements mid-battle, a contextual
  coach line that teaches as you play, **auto-save with Continue** on the
  title screen, and a scored victory screen with a star rating.
- **Complete game feel** — title, briefings, help, pause, turn banners,
  floating damage with miss reasons, lightning arcs, ash rain, a battle
  log, WebAudio synth music and effects, and canvas art painted at
  runtime. Zero external assets, zero network.
- **Controls** — mouse, touch, or keyboard (Tab cycles wardens, arrows +
  Enter command, 1 Attack / 2 Ability / 3 Wait / 4 Guard, X danger zone,
  E ends the turn, Esc undoes a move, F animation speed, G grid
  coordinates, H help, P pause, M mute).

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server. Node 22+ for `main.ts`, which
hands the game in: it validates the screenshot manifest, copies `game/` and
`screenshots/` to the output directory, and writes `dossier.json` with the
kit's `buildDossier` — byte-identical on every run.

## Layout

- `game/src/data.js` — terrain, classes, difficulties, boons, the four maps
- `game/src/engine.js` — movement, forecasts, danger zone, chain, enemy AI
- `game/src/render.js` — painted board, unit silhouettes, HUD, every screen
- `game/src/main.js` — state, input, turn flow, combat, campaign, save/load
- `game/src/audio.js` — WebAudio synth score and effects
- `main.ts` — deterministic hand-in program; `vendor/makefun-game.ts` is the kit's

MIT licensed. Original names, art, music, and maps.
