# CRUMBLE ISLES — dossier

## Concept
A voxel sandbox on a single floating island. The twist: the island's rim
crumbles inward on a 300-second clock, so the play area shrinks toward the
Beacon Tree at the centre. The player must cross 6 biomes, collect 8 glowing
Sky Seeds, and grow the Beacon before the edge reaches it.

## Quantified pitch
1 floating island · 6 biomes · 8 sky seeds · 1 beacon tree · 300 seconds
before the edge reaches the beacon · 21 crumble rings · 15 block types.

## Twist (one)
The rim crumbles: one ring of blocks falls away every 300/21 seconds.
The edge reaches the Beacon at exactly 300 seconds. Seeds float where
their pedestal crumbled, so they are never lost — but the ground is gone.

## Win / lose
- Win: collect all 8 Sky Seeds. Time bonus +2 per second left.
- Lose: fall off the island; the edge reaches the Beacon (radius 3);
  the timer hits zero.

## Systems
1. Seeded world gen (mulberry32, seed 20261128) — the same island every run.
2. Break + place with a real inventory (break gives the block, place spends it).
3. 6 biomes as sectors: Meadow, Ember Dunes, Frostcap, Glowshroom Grotto,
   Stone Steps, Tidal Pools.
4. Crumble clock with HUD edge distance and warnings at 15 / 10 / 6.
5. Score: seeds +100, blocks +5, win time bonus +2/s.
6. Title screen, HUD (seeds/score/time/edge), hotbar, end screens, restart.

## Tech
- Vanilla JavaScript, no libraries, no CDN, no network at grading.
- Software DDA voxel raycaster (`game/render.js`) shared by the browser
  game and the headless screenshot renderer (`scripts/shot.js`).
- `main.ts` (Node 22): pipeline validator — required files, secret scan,
  core tests, screenshot size + dimension checks, `out/summary.json`.
- `test/test-core.js`: pure-logic tests (determinism, break/place, seeds,
  crumble, timer, physics, raycast, renderer).

## Verification
- `node main.ts` — all checks pass, exit 0.
- `node test/test-core.js` — core tests pass.
- `node scripts/shot.js` — 4 screenshots, each 960x540, each <= 256 KiB.
- Screenshots are real renders from the game code, with HUD/title text
  drawn from the same render pipeline.

## Originality
All names, art, and sounds are original. No Minecraft names, art, or
assets are used. Sound effects are synthesised WebAudio blips.
