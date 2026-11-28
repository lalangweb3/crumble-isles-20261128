// CRUMBLE ISLES — shared world logic (Node + browser, no DOM).
// Seeded deterministic floating-island voxel world: 6 biomes, 8 sky seeds,
// 1 beacon tree, and a rim that crumbles inward on a 300-second clock.
// SPDX-License-Identifier: MIT
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CrumbleWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WORLD_R = 24; // island radius in blocks
  var TIME_LIMIT = 300; // seconds before the edge reaches the beacon
  var CRUMBLE_PERIOD = TIME_LIMIT / 21; // 21 rings: 24 -> 3
  var SEED_TOTAL = 8;
  var BEACON_SAFE_R = 3;

  // Block ids.
  var B = {
    AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, SNOW: 5, ICE: 6,
    MYCELIUM: 7, GLOWSHROOM: 8, WOOD: 9, LEAVES: 10, BEACON: 11,
    SEED: 12, WATER: 13, EMBER: 14, GRAVEL: 15,
  };

  // Per-block rendering + physics properties.
  // color: base RGB. solid: collides. breakable: player may break it.
  // glow: rendered brighter (light-emitting).
  var BLOCKS = [];
  BLOCKS[B.AIR] = { name: 'air', color: [0, 0, 0], solid: false, breakable: false };
  BLOCKS[B.GRASS] = { name: 'grass', color: [105, 181, 63], solid: true, breakable: true };
  BLOCKS[B.DIRT] = { name: 'dirt', color: [122, 82, 48], solid: true, breakable: true };
  BLOCKS[B.STONE] = { name: 'stone', color: [141, 141, 148], solid: true, breakable: true };
  BLOCKS[B.SAND] = { name: 'sand', color: [224, 205, 150], solid: true, breakable: true };
  BLOCKS[B.SNOW] = { name: 'snow', color: [242, 247, 247], solid: true, breakable: true };
  BLOCKS[B.ICE] = { name: 'ice', color: [168, 216, 232], solid: true, breakable: true };
  BLOCKS[B.MYCELIUM] = { name: 'mycelium', color: [122, 90, 122], solid: true, breakable: true };
  BLOCKS[B.GLOWSHROOM] = { name: 'glowshroom', color: [255, 159, 240], solid: true, breakable: true, glow: true };
  BLOCKS[B.WOOD] = { name: 'wood', color: [107, 74, 43], solid: true, breakable: true };
  BLOCKS[B.LEAVES] = { name: 'leaves', color: [47, 143, 58], solid: true, breakable: true };
  BLOCKS[B.BEACON] = { name: 'beacon', color: [255, 233, 94], solid: true, breakable: false, glow: true };
  BLOCKS[B.SEED] = { name: 'sky seed', color: [127, 247, 255], solid: true, breakable: false, glow: true };
  BLOCKS[B.WATER] = { name: 'water', color: [63, 127, 208], solid: false, breakable: false };
  BLOCKS[B.EMBER] = { name: 'ember rock', color: [224, 90, 42], solid: true, breakable: true, glow: true };
  BLOCKS[B.GRAVEL] = { name: 'gravel', color: [154, 143, 133], solid: true, breakable: true };

  // Deterministic RNG (mulberry32).
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Deterministic 2D value noise in [0,1). Pure function of coords + seed.
  function hash2(ix, iz, seed) {
    var s = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise2(x, z, seed) {
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = smooth(x - ix), fz = smooth(z - iz);
    var a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
    var c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }

  var SX = 57, SY = 25, SZ = 57; // x,z in [-28,28], y in [0,24]
  function idx(x, y, z) { return (y * SZ + (z + 28)) * SX + (x + 28); }
  function inBounds(x, y, z) {
    return x >= -28 && x <= 28 && y >= 0 && y < 25 && z >= -28 && z <= 28;
  }

  // Biome sectors (angle around the island centre, 6 x 60 degrees).
  // 0 Meadow, 1 Ember Dunes, 2 Frostcap, 3 Glowshroom Grotto,
  // 4 Stone Steps, 5 Tidal Pools.
  var BIOMES = [
    { name: 'Meadow', top: B.GRASS, sub: B.DIRT, height: 0 },
    { name: 'Ember Dunes', top: B.SAND, sub: B.SAND, height: -1 },
    { name: 'Frostcap', top: B.SNOW, sub: B.DIRT, height: 1 },
    { name: 'Glowshroom Grotto', top: B.MYCELIUM, sub: B.DIRT, height: 0 },
    { name: 'Stone Steps', top: B.STONE, sub: B.GRAVEL, height: 0 },
    { name: 'Tidal Pools', top: B.SAND, sub: B.SAND, height: -1 },
  ];
  function biomeAt(x, z) {
    var ang = Math.atan2(z, x);
    if (ang < 0) ang += Math.PI * 2;
    var wobble = (noise2(x * 0.25 + 40, z * 0.25 + 40, 7) - 0.5) * 0.6;
    var sector = Math.floor(((ang + wobble) % (Math.PI * 2)) / (Math.PI / 3));
    return BIOMES[((sector % 6) + 6) % 6];
  }

  function createWorld(seed) {
    var data = new Uint8Array(SX * SY * SZ);
    var rng = mulberry32(seed);
    var i, x, y, z;

    function set(x, y, z, id) { if (inBounds(x, y, z)) data[idx(x, y, z)] = id; }
    function get(x, y, z) { return inBounds(x, y, z) ? data[idx(x, y, z)] : B.AIR; }

    // Island columns.
    for (x = -28; x <= 28; x++) {
      for (z = -28; z <= 28; z++) {
        var edge = (noise2(x * 0.3 + 11, z * 0.3 + 11, seed) - 0.5) * 3;
        var d = Math.sqrt(x * x + z * z) + edge;
        if (d > WORLD_R) continue;
        var biome = biomeAt(x, z);
        var h = 9 + Math.floor(noise2(x * 0.15 + 9, z * 0.15 + 9, seed) * 4) + biome.height;
        var depth = 4 + Math.floor((WORLD_R - d) / 6);
        for (y = h - depth + 1; y <= h; y++) {
          var id;
          if (y === h) {
            // Tidal pools: water where the noise runs high.
            if (biome.name === 'Tidal Pools' && noise2(x * 0.2 + 3, z * 0.2 + 3, seed) > 0.62) id = B.WATER;
            else id = biome.top;
          } else if (y >= h - 2) id = biome.sub;
          else id = B.STONE;
          set(x, y, z, id);
        }
        // Surface decoration (deterministic per column).
        var top = get(x, h, z);
        if (biome.name === 'Ember Dunes' && top === B.SAND && noise2(x * 0.4 + 21, z * 0.4 + 21, seed) > 0.93) {
          set(x, h + 1, z, B.EMBER);
        } else if (biome.name === 'Glowshroom Grotto' && top === B.MYCELIUM && noise2(x * 0.4 + 33, z * 0.4 + 33, seed) > 0.94) {
          set(x, h + 1, z, B.GLOWSHROOM);
        }
      }
    }

    function topY(x, z) {
      for (var y = 24; y >= 0; y--) {
        var id = get(x, y, z);
        if (id !== B.AIR && id !== B.WATER) return y;
      }
      return -1;
    }

    // Beacon tree at the centre.
    var bx = 0, bz = 0;
    var by = topY(bx, bz);
    for (i = 0; i < 4; i++) set(bx, by + 1 + i, bz, B.WOOD);
    for (var dx = -2; dx <= 2; dx++) {
      for (var dz = -2; dz <= 2; dz++) {
        for (var dy = 0; dy <= 1; dy++) {
          if (Math.abs(dx) + Math.abs(dz) + dy <= 3) set(bx + dx, by + 5 + dy, bz + dz, B.LEAVES);
        }
      }
    }
    set(bx, by + 6, bz, B.BEACON);
    var beacon = { x: bx, y: by + 6, z: bz };

    // 8 sky seeds: one per biome sector plus two extra, at radii 9/14/19.
    var seeds = [];
    for (i = 0; i < SEED_TOTAL; i++) {
      var sectorCenter = ((i % 6) * 60 + 30) * Math.PI / 180;
      var ang = sectorCenter + (rng() - 0.5) * 0.5;
      var r = 9 + (i % 3) * 5 + rng() * 2;
      var sx = Math.round(Math.cos(ang) * r);
      var sz = Math.round(Math.sin(ang) * r);
      var sy = topY(sx, sz);
      if (sy < 0) sy = 9;
      // Small stone pedestal under the seed so it reads as a landmark.
      set(sx, sy, sz, B.STONE);
      set(sx, sy + 1, sz, B.SEED);
      seeds.push({ x: sx, y: sy + 1, z: sz, taken: false });
    }

    var world = {
      seed: seed,
      data: data,
      seeds: seeds,
      beacon: beacon,
      crumbleRadius: WORLD_R,
      crumbleAcc: 0,
      timeLeft: TIME_LIMIT,
      score: 0,
      seedsCollected: 0,
      blocksBroken: 0,
      status: 'playing', // 'playing' | 'won' | 'lost'
      loseReason: null, // 'fall' | 'edge' | 'time'
      inventory: {},
    };

    world.get = get;
    world.set = set;
    world.topY = topY;
    world.isSolid = function (x, y, z) {
      var id = get(x, y, z);
      return id !== B.AIR && BLOCKS[id].solid;
    };

    // DDA voxel raycast (Amanatides & Woo). Returns hit or null.
    world.raycast = function (ox, oy, oz, dx, dy, dz, maxDist) {
      var x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
      var stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
      var tDeltaX = dx !== 0 ? Math.abs(1 / dx) : 1e9;
      var tDeltaY = dy !== 0 ? Math.abs(1 / dy) : 1e9;
      var tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : 1e9;
      var tMaxX = dx !== 0 ? (dx > 0 ? (x + 1 - ox) : (ox - x)) * tDeltaX : 1e9;
      var tMaxY = dy !== 0 ? (dy > 0 ? (y + 1 - oy) : (oy - y)) * tDeltaY : 1e9;
      var tMaxZ = dz !== 0 ? (dz > 0 ? (z + 1 - oz) : (oz - z)) * tDeltaZ : 1e9;
      var nx = 0, ny = 0, nz = 0, t = 0;
      for (var step = 0; step < 120; step++) {
        var id = get(x, y, z);
        if (id !== B.AIR && id !== B.WATER) {
          return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz, id: id, dist: t };
        }
        if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
        else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
        else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
        if (t > maxDist) return null;
      }
      return null;
    };

    world.breakBlock = function (x, y, z) {
      var id = get(x, y, z);
      if (id === B.AIR || !BLOCKS[id].breakable) return null;
      set(x, y, z, B.AIR);
      world.inventory[id] = (world.inventory[id] || 0) + 1;
      world.blocksBroken++;
      world.score += 5;
      return id;
    };

    world.placeBlock = function (x, y, z, id) {
      var cur = get(x, y, z);
      if (cur !== B.AIR && cur !== B.WATER) return false;
      if (!inBounds(x, y, z)) return false;
      if ((world.inventory[id] || 0) <= 0) return false;
      // Must touch a solid neighbour (no floating blocks in mid-air).
      var touches = world.isSolid(x + 1, y, z) || world.isSolid(x - 1, y, z) ||
        world.isSolid(x, y + 1, z) || world.isSolid(x, y - 1, z) ||
        world.isSolid(x, y, z + 1) || world.isSolid(x, y, z - 1);
      if (!touches) return false;
      set(x, y, z, id);
      world.inventory[id]--;
      return true;
    };

    world.collectSeeds = function (px, py, pz) {
      var got = 0;
      for (var i = 0; i < world.seeds.length; i++) {
        var s = world.seeds[i];
        if (s.taken) continue;
        var dx = px - (s.x + 0.5), dy = py - (s.y + 0.5), dz = pz - (s.z + 0.5);
        if (dx * dx + dy * dy + dz * dz < 1.6 * 1.6) {
          s.taken = true;
          set(s.x, s.y, s.z, B.AIR);
          world.seedsCollected++;
          world.score += 100;
          got++;
        }
      }
      if (world.seedsCollected >= SEED_TOTAL && world.status === 'playing') {
        world.status = 'won';
      }
      return got;
    };

    // Advance the clock: timer + crumbling rim.
    world.tick = function (dt) {
      if (world.status !== 'playing') return;
      world.timeLeft -= dt;
      world.crumbleAcc += dt;
      while (world.crumbleAcc >= CRUMBLE_PERIOD) {
        world.crumbleAcc -= CRUMBLE_PERIOD;
        world.crumbleRadius -= 1;
        var R = world.crumbleRadius;
        for (var x = -28; x <= 28; x++) {
          for (var z = -28; z <= 28; z++) {
            var d = Math.sqrt(x * x + z * z);
            if (d > R && d <= R + 1) {
              for (var y = 0; y < 25; y++) {
                // Sky seeds float: the pedestal crumbles, the seed stays.
                if (get(x, y, z) !== B.SEED) set(x, y, z, B.AIR);
              }
            }
          }
        }
        if (R <= BEACON_SAFE_R) {
          world.status = 'lost';
          world.loseReason = 'edge';
          return;
        }
      }
      if (world.timeLeft <= 0) {
        world.timeLeft = 0;
        world.status = 'lost';
        world.loseReason = 'time';
      }
    };

    // FNV-1a hash of the block data (determinism check).
    world.hash = function () {
      var h = 0x811c9dc5;
      for (var i = 0; i < data.length; i++) {
        h ^= data[i];
        h = Math.imul(h, 0x01000193);
      }
      return (h >>> 0).toString(16);
    };

    world.countBlocks = function () {
      var n = 0;
      for (var i = 0; i < data.length; i++) if (data[i] !== B.AIR) n++;
      return n;
    };

    return world;
  }

  // ---- Player physics (AABB vs voxels) ----
  function createPlayer(world) {
    var sy = world.topY(3, 3);
    return {
      x: 3.5, y: sy + 1.01, z: 3.5,
      vx: 0, vy: 0, vz: 0,
      yaw: Math.PI * 0.75, pitch: -0.05,
      onGround: false, w: 0.3, h: 1.8, eye: 1.62,
    };
  }

  function collides(world, x, y, z, w, h) {
    var x0 = Math.floor(x - w), x1 = Math.floor(x + w);
    var y0 = Math.floor(y), y1 = Math.floor(y + h - 0.001);
    var z0 = Math.floor(z - w), z1 = Math.floor(z + w);
    for (var ix = x0; ix <= x1; ix++) {
      for (var iy = y0; iy <= y1; iy++) {
        for (var iz = z0; iz <= z1; iz++) {
          if (world.isSolid(ix, iy, iz)) return true;
        }
      }
    }
    return false;
  }

  // input: {forward,back,left,right,jump,lookDX,lookDY}
  function stepPlayer(world, p, input, dt) {
    p.yaw += (input.lookDX || 0) * 0.004;
    p.pitch += (input.lookDY || 0) * 0.004;
    if (p.pitch > 1.4) p.pitch = 1.4;
    if (p.pitch < -1.4) p.pitch = -1.4;

    var speed = 5;
    var mx = 0, mz = 0;
    if (input.forward) { mx += Math.sin(p.yaw); mz += -Math.cos(p.yaw); }
    if (input.back) { mx -= Math.sin(p.yaw); mz += Math.cos(p.yaw); }
    if (input.left) { mx += -Math.cos(p.yaw); mz += -Math.sin(p.yaw); }
    if (input.right) { mx += Math.cos(p.yaw); mz += Math.sin(p.yaw); }
    var len = Math.sqrt(mx * mx + mz * mz);
    if (len > 0) { mx = mx / len * speed; mz = mz / len * speed; }

    p.vy -= 22 * dt;
    if (p.vy < -30) p.vy = -30;
    if (input.jump && p.onGround) { p.vy = 8.5; p.onGround = false; }

    var nx = p.x + mx * dt;
    if (!collides(world, nx, p.y, p.z, p.w, p.h)) p.x = nx;
    var nz = p.z + mz * dt;
    if (!collides(world, p.x, p.y, nz, p.w, p.h)) p.z = nz;
    var ny = p.y + p.vy * dt;
    if (!collides(world, p.x, ny, p.z, p.w, p.h)) {
      p.y = ny;
      p.onGround = false;
    } else {
      if (p.vy < 0) p.onGround = true;
      p.vy = 0;
    }

    if (p.y < -4 && world.status === 'playing') {
      world.status = 'lost';
      world.loseReason = 'fall';
    }
  }

  function eyePos(p) {
    return { x: p.x, y: p.y + p.eye, z: p.z };
  }

  function lookDir(p) {
    var cp = Math.cos(p.pitch);
    return {
      x: Math.sin(p.yaw) * cp,
      y: Math.sin(p.pitch),
      z: -Math.cos(p.yaw) * cp,
    };
  }

  return {
    B: B,
    BLOCKS: BLOCKS,
    WORLD_R: WORLD_R,
    TIME_LIMIT: TIME_LIMIT,
    CRUMBLE_PERIOD: CRUMBLE_PERIOD,
    SEED_TOTAL: SEED_TOTAL,
    BIOMES: BIOMES,
    mulberry32: mulberry32,
    noise2: noise2,
    createWorld: createWorld,
    createPlayer: createPlayer,
    stepPlayer: stepPlayer,
    eyePos: eyePos,
    lookDir: lookDir,
  };
});
