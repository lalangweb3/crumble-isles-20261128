// CRUMBLE ISLES — headless screenshot renderer (Node, no browser).
// Renders 4 real frames from the game code and writes PNG screenshots.
// Run: node scripts/shot.js — exits 0 only when all 4 are within budget.
// SPDX-License-Identifier: MIT
var fs = require('node:fs');
var path = require('node:path');
var zlib = require('node:zlib');
var CW = require('../game/world.js');
var CR = require('../game/render.js');

var ROOT = path.join(__dirname, '..');
var W = 960, H = 540;
var MAX_BYTES = 256 * 1024;

// ---- Minimal PNG encoder (RGB, filter 0, zlib level 9) ----
var CRC_TABLE = (function () {
  var table = new Int32Array(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  var c = 0xFFFFFFFF;
  for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  var len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  var td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  var crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgb) {
  var src = Buffer.from(rgb);
  var raw = Buffer.alloc(h * (1 + w * 3));
  for (var y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    src.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 3x5 bitmap font (uppercase + digits + punctuation) ----
var FONT = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5],
  I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7],
  M: [5, 7, 5, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4],
  Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
  '0': [3, 5, 5, 5, 3], '1': [2, 6, 2, 2, 7], '2': [6, 1, 2, 4, 7], '3': [6, 1, 2, 1, 6],
  '4': [5, 5, 7, 1, 1], '5': [7, 4, 6, 1, 6], '6': [3, 4, 6, 5, 2], '7': [7, 1, 2, 2, 2],
  '8': [2, 5, 2, 5, 2], '9': [2, 5, 3, 1, 6],
  ' ': [0, 0, 0, 0, 0], ':': [0, 2, 0, 2, 0], '/': [1, 1, 2, 4, 4], '.': [0, 0, 0, 0, 2],
  ',': [0, 0, 0, 2, 4], '!': [2, 2, 2, 0, 2], '-': [0, 0, 7, 0, 0], '+': [0, 2, 7, 2, 0],
  '%': [5, 1, 2, 4, 5], "'": [2, 2, 0, 0, 0], '(': [1, 2, 2, 2, 1], ')': [4, 2, 2, 2, 4],
};
function textWidth(text, scale) { return text.length * 4 * scale - scale; }
function fillRect(buf, x, y, w, h, color, alpha) {
  // Floor coordinates: fractional indices never land in a Uint8Array.
  x = Math.floor(x); y = Math.floor(y);
  var a = alpha === undefined ? 1 : alpha;
  for (var j = Math.max(0, y); j < Math.min(H, y + h); j++) {
    for (var i = Math.max(0, x); i < Math.min(W, x + w); i++) {
      var o = (j * W + i) * 3;
      buf[o] = Math.round(buf[o] * (1 - a) + color[0] * a);
      buf[o + 1] = Math.round(buf[o + 1] * (1 - a) + color[1] * a);
      buf[o + 2] = Math.round(buf[o + 2] * (1 - a) + color[2] * a);
    }
  }
}
function drawText(buf, text, x, y, scale, color) {
  text = String(text).toUpperCase();
  var cx = x;
  for (var ci = 0; ci < text.length; ci++) {
    var g = FONT[text[ci]] || FONT[' '];
    for (var row = 0; row < 5; row++) {
      for (var col = 0; col < 3; col++) {
        if ((g[row] >> (2 - col)) & 1) {
          fillRect(buf, cx + col * scale, y + row * scale, scale, scale, color, 1);
        }
      }
    }
    cx += 4 * scale;
  }
}
function band(buf, y, h) { fillRect(buf, 0, y, W, h, [10, 6, 28], 0.55); }
function hudLine(buf, text, x, y, scale, color) {
  fillRect(buf, x - 8, y - 6, textWidth(text, scale) + 16, 5 * scale + 12, [10, 6, 28], 0.6);
  drawText(buf, text, x, y, scale, color || [255, 255, 255]);
}

// ---- Beacon beam (win shot): additive vertical column ----
function drawBeam(buf, cam, world) {
  var top = CR.projectPoint(cam, W, H, world.beacon.x + 0.5, world.beacon.y + 1, world.beacon.z + 0.5);
  if (!top) return;
  var cx = Math.round(top.x), baseY = Math.round(top.y);
  for (var y = 0; y <= baseY; y++) {
    var fall = 1 - (baseY - y) / Math.max(1, baseY);
    for (var dx = -7; dx <= 7; dx++) {
      var strength = Math.max(0, 1 - Math.abs(dx) / 8) * (0.35 + 0.65 * fall);
      var px = cx + dx;
      if (px < 0 || px >= W) continue;
      var o = (y * W + px) * 3;
      buf[o] = Math.min(255, buf[o] + 150 * strength);
      buf[o + 1] = Math.min(255, buf[o + 1] + 130 * strength);
      buf[o + 2] = Math.min(255, buf[o + 2] + 40 * strength);
    }
  }
}

function fmtTime(t) {
  t = Math.max(0, Math.ceil(t));
  return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
}
function tickFor(world, seconds) {
  for (var s = 0; s < seconds; s++) world.tick(1);
}
function collectAt(world, i) {
  var s = world.seeds[i];
  world.collectSeeds(s.x + 0.5, s.y + 0.5, s.z + 0.5);
}
function saveShot(name, buf) {
  var png = encodePNG(W, H, buf);
  var p = path.join(ROOT, 'screenshots', name);
  fs.writeFileSync(p, png);
  console.log('  ' + name + ' ' + png.length + ' bytes' + (png.length > MAX_BYTES ? ' OVER BUDGET' : ''));
  return png.length;
}

var failed = 0;

// Shot 1 — title: high orbit over the island, beacon in the middle.
(function () {
  var world = CW.createWorld(20261128);
  var cam = CR.lookAt(20, 20, 20, 0, 11, 0, 1.2);
  var buf = CR.render(world, cam, W, H, CW.BLOCKS);
  band(buf, 16, 84);
  drawText(buf, 'CRUMBLE ISLES', (W - textWidth('CRUMBLE ISLES', 7)) / 2, 28, 7, [255, 233, 94]);
  drawText(buf, '1 ISLAND - 6 BIOMES - 8 SEEDS - 300 SECONDS', (W - textWidth('1 ISLAND - 6 BIOMES - 8 SEEDS - 300 SECONDS', 3)) / 2, 78, 3, [159, 216, 255]);
  band(buf, H - 56, 40);
  drawText(buf, 'WASD MOVE - CLICK BREAK - FIND THE SEEDS', (W - textWidth('WASD MOVE - CLICK BREAK - FIND THE SEEDS', 3)) / 2, H - 44, 3, [255, 255, 255]);
  if (saveShot('01-title.png', buf) > MAX_BYTES) failed++;
})();

// Shot 2 — mid-play: 2 seeds found, 69s in, looking at a seed in the dunes.
(function () {
  var world = CW.createWorld(20261128);
  collectAt(world, 0);
  collectAt(world, 1);
  world.breakBlock(5, world.topY(5, 5), 5);
  world.breakBlock(6, world.topY(6, 5), 5);
  world.breakBlock(5, world.topY(5, 6), 5);
  tickFor(world, 69);
  var s = world.seeds[1];
  var cam = CR.lookAt(s.x + 5, s.y + 3.5, s.z + 5, s.x + 0.5, s.y + 0.5, s.z + 0.5, 1.22);
  var buf = CR.render(world, cam, W, H, CW.BLOCKS);
  hudLine(buf, 'SEEDS 2/8', 20, 20, 4, [255, 233, 94]);
  hudLine(buf, 'SCORE 215', 20, 56, 4);
  hudLine(buf, 'TIME 3:51', W - 20 - textWidth('TIME 3:51', 4), 20, 4);
  hudLine(buf, 'EDGE 20', W - 20 - textWidth('EDGE 20', 4), 56, 4);
  band(buf, H - 56, 40);
  drawText(buf, 'SKY SEED AHEAD - GRAB IT!', (W - textWidth('SKY SEED AHEAD - GRAB IT!', 3)) / 2, H - 44, 3, [127, 247, 255]);
  if (saveShot('02-midplay.png', buf) > MAX_BYTES) failed++;
})();

// Shot 3 — the edge closing in: 5 seeds, 180s in, camera at the crumbling rim.
(function () {
  var world = CW.createWorld(20261128);
  for (var i = 0; i < 5; i++) collectAt(world, i);
  for (var b = 0; b < 5; b++) world.breakBlock(5 + b, world.topY(5 + b, 5), 5);
  tickFor(world, 180);
  var a = 3.5, R = world.crumbleRadius;
  // Camera just outside the rim, looking inward-down across the fresh
  // crumble gap toward the island interior (edge + void in frame).
  var rx = Math.cos(a) * (R + 5), rz = Math.sin(a) * (R + 5);
  var ry = world.topY(Math.round(Math.cos(a) * (R - 2)), Math.round(Math.sin(a) * (R - 2)));
  if (ry < 0) ry = 9;
  var cam = CR.lookAt(rx, ry + 7, rz, Math.cos(a) * (R - 4), ry, Math.sin(a) * (R - 4), 1.22);
  var buf = CR.render(world, cam, W, H, CW.BLOCKS);
  band(buf, 16, 52);
  drawText(buf, 'EDGE CLOSING IN!', (W - textWidth('EDGE CLOSING IN!', 5)) / 2, 26, 5, [255, 90, 78]);
  hudLine(buf, 'SEEDS 5/8', 20, 92, 4, [255, 233, 94]);
  hudLine(buf, 'SCORE 525', 20, 128, 4);
  hudLine(buf, 'TIME 2:00', W - 20 - textWidth('TIME 2:00', 4), 92, 4);
  hudLine(buf, 'EDGE 12', W - 20 - textWidth('EDGE 12', 4), 128, 4, [255, 90, 78]);
  if (saveShot('03-edge.png', buf) > MAX_BYTES) failed++;
})();

// Shot 4 — win: all 8 seeds, beacon beam, 120s in.
(function () {
  var world = CW.createWorld(20261128);
  tickFor(world, 120);
  for (var i = 0; i < 8; i++) collectAt(world, i);
  var cam = CR.lookAt(8, 15, 8, 0, 15, 0, 1.2);
  var buf = CR.render(world, cam, W, H, CW.BLOCKS);
  drawBeam(buf, cam, world);
  var score = world.score + Math.floor(world.timeLeft) * 2;
  band(buf, 16, 52);
  drawText(buf, 'BEACON GROWN - YOU WIN!', (W - textWidth('BEACON GROWN - YOU WIN!', 5)) / 2, 26, 5, [255, 233, 94]);
  hudLine(buf, 'SEEDS 8/8', 20, 92, 4, [255, 233, 94]);
  hudLine(buf, 'SCORE ' + score, 20, 128, 4);
  hudLine(buf, 'TIME ' + fmtTime(world.timeLeft), W - 20 - textWidth('TIME ' + fmtTime(world.timeLeft), 4), 92, 4);
  if (saveShot('04-win.png', buf) > MAX_BYTES) failed++;
})();

console.log(failed === 0 ? 'SHOTS OK' : 'SHOTS FAILED: ' + failed + ' over budget');
if (failed > 0) process.exit(1);
