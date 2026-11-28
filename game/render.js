// CRUMBLE ISLES — software voxel renderer (Node + browser, no DOM).
// Per-pixel DDA raycast through the voxel world into an RGB buffer.
// SPDX-License-Identifier: MIT
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CrumbleRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SKY_ZENITH = [111, 183, 232];
  var SKY_HORIZON = [255, 217, 168];
  var VOID_TOP = [58, 35, 80];
  var VOID_BOTTOM = [26, 15, 42];
  var SUN_DIR = norm([0.4, 0.55, 0.35]);
  var SUN_COLOR = [255, 246, 192];
  var FOG_START = 18, FOG_END = 55;

  function norm(v) {
    var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mix(a, b, t) { return a + (b - a) * t; }

  // Camera basis from yaw/pitch. Forward: yaw=0 looks toward -Z.
  function basis(yaw, pitch) {
    var cp = Math.cos(pitch);
    var fwd = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    // right = normalize(cross(fwd, up)) with up=(0,1,0):
    // cross((fx,fy,fz),(0,1,0)) = (-fz, 0, fx). up = cross(right, fwd).
    var right = norm([-fwd[2], 0, fwd[0]]);
    var upv = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0],
    ];
    return { fwd: fwd, right: right, up: upv };
  }

  function skyColor(dir) {
    if (dir[1] >= 0) {
      var t = Math.pow(clamp(dir[1], 0, 1), 0.7);
      var c = [
        mix(SKY_HORIZON[0], SKY_ZENITH[0], t),
        mix(SKY_HORIZON[1], SKY_ZENITH[1], t),
        mix(SKY_HORIZON[2], SKY_ZENITH[2], t),
      ];
      var sun = dir[0] * SUN_DIR[0] + dir[1] * SUN_DIR[1] + dir[2] * SUN_DIR[2];
      if (sun > 0.9993) {
        var s = clamp((sun - 0.9993) / 0.0007, 0, 1);
        c[0] = mix(c[0], SUN_COLOR[0], s);
        c[1] = mix(c[1], SUN_COLOR[1], s);
        c[2] = mix(c[2], SUN_COLOR[2], s);
      }
      return c;
    }
    var u = clamp(-dir[1], 0, 1);
    return [
      mix(VOID_TOP[0], VOID_BOTTOM[0], u),
      mix(VOID_TOP[1], VOID_BOTTOM[1], u),
      mix(VOID_TOP[2], VOID_BOTTOM[2], u),
    ];
  }

  // Render the world from a camera into an RGB Uint8Array (W*H*3).
  // cam: {x,y,z,yaw,pitch,fov} — fov in radians (vertical).
  function render(world, cam, W, H, BLOCKS) {
    var buf = new Uint8Array(W * H * 3);
    var bas = basis(cam.yaw, cam.pitch);
    var fwd = bas.fwd, right = bas.right, up = bas.up;
    var tanF = Math.tan(cam.fov / 2);
    var aspect = W / H;
    var ox = cam.x, oy = cam.y, oz = cam.z;

    for (var py = 0; py < H; py++) {
      var ndcY = (1 - 2 * (py + 0.5) / H) * tanF;
      for (var px = 0; px < W; px++) {
        var ndcX = (2 * (px + 0.5) / W - 1) * tanF * aspect;
        var dx = fwd[0] + right[0] * ndcX + up[0] * ndcY;
        var dy = fwd[1] + right[1] * ndcX + up[1] * ndcY;
        var dz = fwd[2] + right[2] * ndcX + up[2] * ndcY;
        var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        dx /= dl; dy /= dl; dz /= dl;
        var hit = world.raycast(ox, oy, oz, dx, dy, dz, 90);
        var o = (py * W + px) * 3;
        var r, g, b;
        if (!hit) {
          var sc = skyColor([dx, dy, dz]);
          r = sc[0]; g = sc[1]; b = sc[2];
        } else {
          var blk = BLOCKS[hit.id];
          var base = blk.color;
          var shade = 1.0;
          if (hit.ny === 1) shade = 1.0;
          else if (hit.ny === -1) shade = 0.45;
          else if (hit.nx !== 0) shade = 0.7;
          else shade = 0.55;
          r = base[0] * shade; g = base[1] * shade; b = base[2] * shade;
          if (blk.glow) { r *= 1.35; g *= 1.35; b *= 1.35; }
          // Distance fog toward the horizon colour.
          var f = clamp((hit.dist - FOG_START) / (FOG_END - FOG_START), 0, 0.75);
          r = mix(r, SKY_HORIZON[0], f);
          g = mix(g, SKY_HORIZON[1], f);
          b = mix(b, SKY_HORIZON[2], f);
        }
        buf[o] = clamp(r, 0, 255) | 0;
        buf[o + 1] = clamp(g, 0, 255) | 0;
        buf[o + 2] = clamp(b, 0, 255) | 0;
      }
    }
    return buf;
  }

  // Project a world point to screen pixels. Returns null if behind camera.
  function projectPoint(cam, W, H, x, y, z) {
    var bas = basis(cam.yaw, cam.pitch);
    var fwd = bas.fwd, right = bas.right, up = bas.up;
    var vx = x - cam.x, vy = y - cam.y, vz = z - cam.z;
    var cz = vx * fwd[0] + vy * fwd[1] + vz * fwd[2];
    if (cz < 0.1) return null;
    var cx = vx * right[0] + vy * right[1] + vz * right[2];
    var cy = vx * up[0] + vy * up[1] + vz * up[2];
    var tanF = Math.tan(cam.fov / 2);
    var sx = (cx / (cz * tanF * (W / H)) + 1) / 2 * W;
    var sy = (1 - cy / (cz * tanF)) / 2 * H;
    return { x: sx, y: sy, dist: cz };
  }

  // Camera from a look-at: returns {x,y,z,yaw,pitch} for render().
  function lookAt(px, py, pz, tx, ty, tz, fov) {
    var dx = tx - px, dy = ty - py, dz = tz - pz;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    var yaw = Math.atan2(dx, -dz);
    var pitch = Math.asin(clamp(dy / len, -1, 1));
    return { x: px, y: py, z: pz, yaw: yaw, pitch: pitch, fov: fov || 1.2 };
  }

  return {
    render: render,
    projectPoint: projectPoint,
    lookAt: lookAt,
    basis: basis,
    skyColor: skyColor,
  };
});
