[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huahhhas/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huahhhas/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# Embergrid Command

A turn-based tactics game of five ember wardens and a dying light, built for
make.fun's "Make the best turn-based tactics game" bounty.

Command Bram the Vanguard, Sef the Lancer, Ila the Archer, Odric the Pyre
Mage, and Pell the Mender across three hand-built maps: rout the husks at
the Burnt Ford, defend the Lantern Shrine for five rounds, then defeat
Captain Vess in the Kiln Court.

- **Real grid tactics** — Dijkstra movement ranges with terrain costs, path
  previews, attack ranges, counterattacks, flanking bonuses, and a damage
  forecast (hit %, damage, counter, kill) before you commit.
- **Terrain that changes the plan** — pinewood and ruins give cover, high
  rock extends ranged attacks, ember vents add damage but burn, ashwater
  blocks, and the shrine lantern heals whoever stands on it.
- **Abilities that combine** — Shield Slam stuns, Skewer pierces the enemy
  behind, Rain Volley splashes a 3×3, Cinder Nova burns every adjacent foe,
  Mend restores 10 HP. Pick a campaign boon between maps.
- **Enemy AI turns** — husks, cinder spitters, kiln brutes, life-draining
  smoke wraiths, and a rallying captain score every reachable tile and
  target: kills first, then damage, cover, and the shrine.
- **Complete game feel** — title, briefings, help, pause, turn banners,
  floating damage with miss reasons, a battle log, victory/defeat summaries
  with a star rating, WebAudio synth music and effects, and canvas art
  painted at runtime. Zero external assets, zero network.
- **Controls** — mouse, touch, or keyboard (Tab cycles wardens, arrows +
  Enter command, 1/2/3 Attack/Ability/Wait, E ends the turn, Esc undoes a
  move, H help, P pause, M mute).

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server. Node 22+ for `main.ts`, which
hands the game in: it copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the kit's `buildDossier`.

## Layout

- `game/src/data.js` — terrain, unit classes, abilities, the three maps, boons
- `game/src/engine.js` — movement ranges, paths, combat forecasts, enemy AI
- `game/src/render.js` — painted board, unit silhouettes, HUD, every screen
- `game/src/main.js` — state, input, turn flow, combat resolution, campaign
- `game/src/audio.js` — WebAudio synth score and effects
- `main.ts` — deterministic hand-in program; `vendor/makefun-game.ts` is the kit's

MIT licensed. Original names, art, music, and maps.
