# CRUMBLE ISLES — 1 island, 6 biomes, 8 sky seeds, 1 beacon tree, 300 seconds before the edge reaches the beacon

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/lalangweb3/crumble-isles-20261128/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/lalangweb3/crumble-isles-20261128/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A voxel sandbox on a floating island that is falling apart. You have **300 seconds** before the crumbling rim reaches the Beacon Tree at the centre. Run across **6 biomes**, grab the **8 glowing Sky Seeds**, and grow the Beacon — while the ground shrinks under your feet.

## The twist: the island crumbles

Every ~14 seconds the outermost ring of the island breaks away and falls into the clouds. The play area shrinks from radius 24 down to the Beacon at radius 3 — exactly when the 300-second timer ends. Sky Seeds float where their pedestal crumbled, so a seed is never lost — but the ground under it is gone, and getting there costs time you don't have.

## How to run

```sh
node main.ts        # validates files, runs core tests, writes out/summary.json
```

Then open `game/index.html` in a browser (or serve the `game/` folder with any static server).

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse drag / Arrow Left-Right | Look |
| Space | Jump |
| Click / F | Break block |
| Right-click / G | Place block |
| 1–5 | Pick block to place |
| Enter | Start |
| R | Play again |

Touch buttons (JUMP / BREAK / PLACE) appear on coarse-pointer devices.

## Systems

1. **Voxel sandbox** — seeded world generation (mulberry32, fixed seed: the same island every run). Break any block to collect it, place blocks from your inventory to bridge gaps.
2. **6 biomes** — Meadow, Ember Dunes, Frostcap, Glowshroom Grotto, Stone Steps, Tidal Pools, arranged as sectors around the Beacon.
3. **8 Sky Seeds** — one per biome sector plus two extra, at radii 9 / 14 / 19. Touch one to collect it (+100). All 8 grow the Beacon: you win.
4. **Crumble clock** — 1 rim ring per 300/21 seconds. HUD shows the edge distance to the Beacon; warnings fire at 15 / 10 / 6.
5. **Win / lose** — win by growing the Beacon (time bonus: +2 per second left). Lose by falling off the island, by the edge reaching the Beacon, or by the timer hitting zero.
6. **Score** — seeds +100 each, blocks broken +5 each, win time bonus +2/second left.

HUD: seeds n/8, score, time left, edge distance — plus a 5-slot hotbar with block counts.

## Tests & screenshots

```sh
node test/test-core.js   # pure-logic tests (Node)
node scripts/shot.js     # 4 headless renders into screenshots/
```

Screenshots: `01-title.png` (title), `02-midplay.png` (mid-play, 2 seeds), `03-edge.png` (edge closing in), `04-win.png` (beacon grown).

Built with a hand-written software voxel renderer (DDA raycasting) in vanilla JavaScript — no libraries, no CDN, no network. Runs offline in any desktop browser from static files.

## License

MIT — see [LICENSE](LICENSE).
