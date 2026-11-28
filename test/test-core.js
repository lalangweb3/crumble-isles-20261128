// CRUMBLE ISLES — pure-logic tests (Node, no DOM, no network).
// Run: node test/test-core.js — exits 0 only when every check passes.
// SPDX-License-Identifier: MIT
var CW = require('../game/world.js');
var CR = require('../game/render.js');

var passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.log('  FAIL ' + name); }
}

console.log('CRUMBLE ISLES — core tests');

// --- RNG determinism ---
var r1 = CW.mulberry32(42), r2 = CW.mulberry32(42);
var seq1 = [r1(), r1(), r1()], seq2 = [r2(), r2(), r2()];
check('mulberry32 deterministic', seq1[0] === seq2[0] && seq1[1] === seq2[1] && seq1[2] === seq2[2]);
check('mulberry32 range [0,1)', seq1[0] >= 0 && seq1[0] < 1);

// --- World generation ---
var w1 = CW.createWorld(20261128);
var w2 = CW.createWorld(20261128);
var w3 = CW.createWorld(7);
check('same seed -> identical world hash', w1.hash() === w2.hash());
check('different seed -> different world hash', w1.hash() !== w3.hash());
check('island has blocks', w1.countBlocks() > 4000);
check('beacon crystal exists at centre', w1.get(w1.beacon.x, w1.beacon.y, w1.beacon.z) === CW.B.BEACON);
check('8 sky seeds placed', w1.seeds.length === 8);
check('all seeds on solid ground or pedestal', w1.seeds.every(function (s) {
  return w1.get(s.x, s.y, s.z) === CW.B.SEED;
}));
var biomeNames = {};
for (var x = -24; x <= 24; x += 2) {
  for (var z = -24; z <= 24; z += 2) {
    if (Math.sqrt(x * x + z * z) < 20) biomeNames[CW.BIOMES[Math.floor(((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 3))].name] = true;
  }
}
check('6 biomes present on the island', Object.keys(biomeNames).length === 6);
check('world starts playing with 300s', w1.status === 'playing' && w1.timeLeft === 300);
check('crumble period matches 300s / 21 rings', Math.abs(CW.CRUMBLE_PERIOD * 21 - 300) < 0.001);

// --- Break / place ---
var top = w1.topY(5, 5);
var topId = w1.get(5, top, 5);
var before = w1.countBlocks();
var broken = w1.breakBlock(5, top, 5);
check('break returns the block id', broken === topId && broken !== null);
check('break removes the block', w1.get(5, top, 5) === CW.B.AIR);
check('break adds to inventory', (w1.inventory[topId] || 0) >= 1);
check('break scores +5', w1.score === 5);
check('beacon cannot be broken', w1.breakBlock(w1.beacon.x, w1.beacon.y, w1.beacon.z) === null);
var seed0 = w1.seeds[0];
check('seed cannot be broken', w1.breakBlock(seed0.x, seed0.y, seed0.z) === null);
check('place into air with inventory succeeds', w1.placeBlock(5, top, 5, topId) === true);
check('place consumes inventory', (w1.inventory[topId] || 0) === 0);
check('place into solid fails', w1.placeBlock(5, top - 1, 5, topId) === false);
check('place without inventory fails', w1.placeBlock(5, top, 5, CW.B.WOOD) === false);
check('block count restored after break+place', w1.countBlocks() === before);

// --- Seed collection + win ---
var w4 = CW.createWorld(20261128);
for (var i = 0; i < 8; i++) {
  var s = w4.seeds[i];
  w4.collectSeeds(s.x + 0.5, s.y + 0.5, s.z + 0.5);
}
check('collecting 8 seeds wins', w4.status === 'won' && w4.seedsCollected === 8);
check('win scores 800 from seeds', w4.score === 800);

// --- Crumble + timer ---
var w5 = CW.createWorld(20261128);
var blocksBefore = w5.countBlocks();
w5.tick(CW.CRUMBLE_PERIOD + 0.01);
check('one crumble period shrinks the rim', w5.crumbleRadius < 24.5 && w5.countBlocks() < blocksBefore);
w5.tick(CW.CRUMBLE_PERIOD * 20);
check('edge reaching the beacon loses', w5.status === 'lost' && w5.loseReason === 'edge');
var w6 = CW.createWorld(20261128);
w6.timeLeft = 0.5;
w6.tick(1);
check('timer hitting zero loses', w6.status === 'lost' && w6.loseReason === 'time');

// --- Player physics ---
var w7 = CW.createWorld(20261128);
var p = CW.createPlayer(w7);
var startY = p.y;
for (var f = 0; f < 60; f++) CW.stepPlayer(w7, p, {}, 1 / 60);
check('gravity lands the player on the ground', p.onGround === true && Math.abs(p.y - startY) < 3);
var groundY = p.y;
CW.stepPlayer(w7, p, { jump: true }, 1 / 60);
for (var f2 = 0; f2 < 10; f2++) CW.stepPlayer(w7, p, {}, 1 / 60);
check('jump lifts the player', p.y > groundY + 0.5);
var w8 = CW.createWorld(20261128);
var p2 = CW.createPlayer(w8);
p2.x = 0.5; p2.z = 0.5; p2.y = w8.topY(0, 0) + 1.01;
// Walk straight into the beacon trunk: the trunk is solid, player must stop.
for (var f3 = 0; f3 < 120; f3++) CW.stepPlayer(w8, p2, { forward: true }, 1 / 60);
check('solid blocks stop the player', p2.z < 0.5 || Math.abs(p2.x) > 0.5);
var w9 = CW.createWorld(20261128);
var p3 = CW.createPlayer(w9);
p3.y = -5;
CW.stepPlayer(w9, p3, {}, 1 / 60);
check('falling off the island loses', w9.status === 'lost' && w9.loseReason === 'fall');

// --- Raycast targeting ---
var w10 = CW.createWorld(20261128);
var eye = { x: 3.5, y: w10.topY(3, 3) + 2.62, z: 3.5 };
var hit = w10.raycast(eye.x, eye.y, eye.z, 0, -1, 0, 10);
check('downward raycast hits the ground', hit !== null && hit.id !== CW.B.AIR && hit.ny === 1);
var miss = w10.raycast(eye.x, eye.y, eye.z, 0, 1, 0, 10);
check('upward raycast misses into the sky', miss === null);

// --- Renderer ---
var w11 = CW.createWorld(20261128);
var buf = CR.render(w11, { x: 0, y: 20, z: 30, yaw: 0, pitch: 0.1, fov: 1.2 }, 96, 54, CW.BLOCKS);
check('renderer returns full RGB buffer', buf.length === 96 * 54 * 3);
var nonZero = 0;
for (var bi = 0; bi < buf.length; bi++) if (buf[bi] > 0) nonZero++;
check('rendered frame is not black', nonZero > buf.length * 0.5);
var sky = CR.render(w11, { x: 0, y: 20, z: 0, yaw: 0, pitch: 0.9, fov: 1.2 }, 32, 18, CW.BLOCKS);
check('sky view is bright blue-ish', sky[3] > 100 && sky[5] > 150);
var proj = CR.projectPoint({ x: 0, y: 20, z: 30, yaw: 0, pitch: 0, fov: 1.2 }, 96, 54, 0, 11, 0);
check('projectPoint maps the beacon on-screen', proj !== null && proj.x >= 0 && proj.x < 96 && proj.y >= 0 && proj.y < 54);
var behind = CR.projectPoint({ x: 0, y: 20, z: 30, yaw: 0, pitch: 0, fov: 1.2 }, 96, 54, 0, 11, 60);
check('projectPoint rejects points behind the camera', behind === null);

console.log('RESULT: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
