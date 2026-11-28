// CRUMBLE ISLES — browser game glue (vanilla JS, no libraries).
// Title screen, HUD, input, game loop, particles, end screens.
// SPDX-License-Identifier: MIT
(function () {
  'use strict';
  var CW = window.CrumbleWorld;
  var CR = window.CrumbleRender;
  var SEED = 20261128;
  var IW = 480, IH = 270; // internal render resolution (upscaled x2)
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  var off = document.createElement('canvas');
  off.width = IW; off.height = IH;
  var offCtx = off.getContext('2d');
  var img = offCtx.createImageData(IW, IH);

  var world = null, player = null, state = 'title';
  var keys = {};
  var lookDX = 0, lookDY = 0;
  var particles = [];
  var placeTypes = [CW.B.GRASS, CW.B.DIRT, CW.B.STONE, CW.B.SAND, CW.B.WOOD];
  var placeNames = ['Grass', 'Dirt', 'Stone', 'Sand', 'Wood'];
  var selPlace = 0;
  var msgTimer = 0;
  var titleYaw = 0.6;
  var lastT = 0;
  var lastCrumbleR = 25;
  var winBonusAdded = false;

  function $(id) { return document.getElementById(id); }
  function hex(c) {
    return '#' + ((1 << 24) + (c[0] << 16) + (c[1] << 8) + c[2]).toString(16).slice(1);
  }

  // Synthesised sound effects (original, no audio assets).
  // WebAudio blips, created on the first user gesture only.
  var AC = null;
  function audio() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function beep(freq, dur, type, vol, when) {
    var ac = audio();
    if (!ac) return;
    try {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.12, ac.currentTime + (when || 0));
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + (when || 0) + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(ac.currentTime + (when || 0));
      o.stop(ac.currentTime + (when || 0) + dur + 0.02);
    } catch (e) { /* audio is optional */ }
  }
  function sfx(name) {
    if (name === 'collect') { beep(880, 0.12, 'sine', 0.14); beep(1318, 0.18, 'sine', 0.12, 0.09); }
    else if (name === 'break') { beep(180, 0.07, 'square', 0.07); }
    else if (name === 'place') { beep(320, 0.07, 'triangle', 0.1); }
    else if (name === 'win') { beep(523, 0.16, 'sine', 0.14); beep(659, 0.16, 'sine', 0.14, 0.14); beep(784, 0.3, 'sine', 0.14, 0.28); }
    else if (name === 'lose') { beep(392, 0.2, 'sawtooth', 0.07); beep(262, 0.34, 'sawtooth', 0.07, 0.18); }
  }

  function msg(text) {
    var m = $('msg');
    m.textContent = text;
    m.classList.add('show');
    msgTimer = 2.4;
  }

  function buildHotbar() {
    var bar = $('hotbar');
    bar.innerHTML = '';
    for (var i = 0; i < placeTypes.length; i++) {
      var slot = document.createElement('div');
      slot.className = 'slot' + (i === selPlace ? ' sel' : '');
      slot.id = 'slot' + i;
      var c = CW.BLOCKS[placeTypes[i]].color;
      slot.innerHTML = '<div class="sw" style="background:' + hex(c) + '"></div>' +
        placeNames[i] + ' <span id="cnt' + i + '">0</span><br><span style="color:#9fd8ff">[' + (i + 1) + ']</span>';
      bar.appendChild(slot);
    }
  }

  function updateHUD() {
    $('hudSeeds').textContent = world.seedsCollected + ' / ' + CW.SEED_TOTAL;
    $('hudScore').textContent = world.score;
    var t = Math.max(0, Math.ceil(world.timeLeft));
    $('hudTime').textContent = Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2);
    $('hudEdge').textContent = Math.max(0, Math.floor(world.crumbleRadius));
    $('hudTimeBox').className = 'stat' + (world.timeLeft < 60 ? ' warn' : '');
    $('hudEdgeBox').className = 'stat' + (world.crumbleRadius <= 8 ? ' warn' : '');
    for (var i = 0; i < placeTypes.length; i++) {
      var el = $('cnt' + i);
      if (el) el.textContent = world.inventory[placeTypes[i]] || 0;
      var slot = $('slot' + i);
      if (slot) slot.className = 'slot' + (i === selPlace ? ' sel' : '');
    }
  }

  function targetBlock() {
    var eye = CW.eyePos(player);
    var dir = CW.lookDir(player);
    return world.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, 6);
  }

  function doBreak() {
    if (state !== 'playing') return;
    var hit = targetBlock();
    if (!hit) return;
    var id = world.breakBlock(hit.x, hit.y, hit.z);
    if (id !== null) {
      spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, CW.BLOCKS[id].color, 10);
      sfx('break');
    }
  }

  function doPlace() {
    if (state !== 'playing') return;
    var hit = targetBlock();
    if (!hit) return;
    var id = placeTypes[selPlace];
    if (world.placeBlock(hit.x + hit.nx, hit.y + hit.ny, hit.z + hit.nz, id)) {
      sfx('place');
    }
  }

  function spawnBurst(x, y, z, color, n) {
    for (var i = 0; i < n; i++) {
      particles.push({
        x: x, y: y, z: z,
        vx: (Math.random() - 0.5) * 4, vy: Math.random() * 4 + 1, vz: (Math.random() - 0.5) * 4,
        life: 0.7 + Math.random() * 0.4, color: color,
      });
    }
  }

  function showEnd() {
    var won = world.status === 'won';
    var bonus = 0;
    if (won && !winBonusAdded) {
      bonus = Math.floor(world.timeLeft) * 2;
      world.score += bonus;
      winBonusAdded = true;
    }
    $('endTitle').textContent = won ? 'BEACON GROWN — YOU WIN!' : 'THE ISLAND FELL';
    $('endTitle').className = won ? '' : 'lose';
    var sub = won ? 'All 8 Sky Seeds found — the Beacon Tree blooms again.'
      : world.loseReason === 'fall' ? 'You fell off the island into the clouds below.'
      : world.loseReason === 'edge' ? 'The crumbling edge reached the Beacon Tree.'
      : 'Time ran out — the edge reached the Beacon Tree.';
    $('endSub').textContent = sub;
    $('endStats').innerHTML =
      'Sky Seeds <b>' + world.seedsCollected + ' / ' + CW.SEED_TOTAL + '</b><br>' +
      'Blocks broken <b>' + world.blocksBroken + '</b><br>' +
      'Time left <b>' + Math.max(0, Math.floor(world.timeLeft)) + 's</b>' +
      (won ? '<br>Time bonus <b>+' + bonus + '</b>' : '') +
      '<br>Final score <b>' + world.score + '</b>';
    $('end').style.display = 'flex';
    sfx(won ? 'win' : 'lose');
  }

  function newRun() {
    world = CW.createWorld(SEED);
    player = CW.createPlayer(world);
    state = 'playing';
    particles = [];
    selPlace = 0;
    lastCrumbleR = 25;
    winBonusAdded = false;
    $('title').style.display = 'none';
    $('end').style.display = 'none';
    $('hud').style.display = 'flex';
    $('hotbar').style.display = 'flex';
    $('help').style.display = 'block';
    buildHotbar();
    updateHUD();
    msg('Find the 8 Sky Seeds before the edge reaches the Beacon!');
  }

  function frame(t) {
    var dt = Math.min((t - lastT) / 1000 || 0.016, 0.05);
    lastT = t;
    var cam;
    if (state === 'title') {
      titleYaw += dt * 0.07;
      var cx = Math.cos(titleYaw) * 34, cz = Math.sin(titleYaw) * 34;
      cam = CR.lookAt(cx, 26, cz, 0, 11, 0, 1.2);
      if (!world) { world = CW.createWorld(SEED); player = CW.createPlayer(world); }
    } else {
      if (keys.ArrowLeft) player.yaw -= 2.4 * dt;
      if (keys.ArrowRight) player.yaw += 2.4 * dt;
      var input = {
        forward: !!(keys.KeyW || keys.ArrowUp),
        back: !!keys.KeyS,
        left: !!keys.KeyA,
        right: !!keys.KeyD,
        jump: !!keys.Space,
        lookDX: lookDX, lookDY: lookDY,
      };
      lookDX = 0; lookDY = 0;
      CW.stepPlayer(world, player, input, dt);
      var eye = CW.eyePos(player);
      var got = world.collectSeeds(player.x, player.y + 0.9, player.z);
      if (got > 0) {
        sfx('collect');
        msg(got > 1 ? 'Sky Seeds found! +' + (got * 100) : 'Sky Seed found! +100  (' + world.seedsCollected + '/8)');
      }
      world.tick(dt);
      var cr = Math.floor(world.crumbleRadius);
      if (cr < lastCrumbleR) {
        lastCrumbleR = cr;
        if (cr === 15 || cr === 10 || cr === 6) msg('The edge is closing in! Edge: ' + cr);
        // Rim burst so the player sees the crumble happening.
        for (var i = 0; i < 6; i++) {
          var a = Math.random() * Math.PI * 2;
          var rx = Math.cos(a) * world.crumbleRadius, rz = Math.sin(a) * world.crumbleRadius;
          var ry = world.topY(Math.round(rx), Math.round(rz));
          if (ry > 0) spawnBurst(rx, ry + 0.5, rz, [200, 160, 120], 3);
        }
      }
      if (world.status !== 'playing') {
        state = world.status;
        $('hud').style.display = 'none';
        showEnd();
      }
      cam = { x: eye.x, y: eye.y, z: eye.z, yaw: player.yaw, pitch: player.pitch, fov: 1.22 };
      updateHUD();
    }

    // Render the voxel view.
    var buf = CR.render(world, cam, IW, IH, CW.BLOCKS);
    img.data.set(buf);
    offCtx.putImageData(img, 0, 0);
    ctx.drawImage(off, 0, 0, canvas.width, canvas.height);

    // Particles (projected to the internal buffer, drawn x2).
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
      pt.vy -= 12 * dt;
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(p, 1); continue; }
      var sp = CR.projectPoint(cam, IW, IH, pt.x, pt.y, pt.z);
      if (sp && sp.dist > 0.2 && sp.dist < 60) {
        var s = Math.max(2, 8 - sp.dist * 0.15);
        ctx.fillStyle = 'rgb(' + pt.color[0] + ',' + pt.color[1] + ',' + pt.color[2] + ')';
        ctx.fillRect(sp.x * 2 - s / 2, sp.y * 2 - s / 2, s, s);
      }
    }

    if (msgTimer > 0) {
      msgTimer -= dt;
      if (msgTimer <= 0) $('msg').classList.remove('show');
    }
    requestAnimationFrame(frame);
  }

  // ---- Input ----
  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space') e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'Enter' && state === 'title') newRun();
    if (e.code === 'KeyR' && (state === 'won' || state === 'lost')) newRun();
    if (e.code === 'KeyF') doBreak();
    if (e.code === 'KeyG') doPlace();
    if (e.code.indexOf('Digit') === 0) {
      var n = parseInt(e.code.slice(5), 10) - 1;
      if (n >= 0 && n < placeTypes.length) selPlace = n;
    }
  });
  document.addEventListener('keyup', function (e) { keys[e.code] = false; });

  var dragging = false, lastX = 0, lastY = 0, downT = 0, moved = 0;
  canvas.addEventListener('pointerdown', function (e) {
    dragging = true; lastX = e.clientX; lastY = e.clientY; downT = Date.now(); moved = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    lookDX += dx * 2.2; lookDY -= dy * 2.2;
  });
  canvas.addEventListener('pointerup', function (e) {
    dragging = false;
    if (Date.now() - downT < 350 && moved < 6) doBreak();
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); doPlace(); });

  $('startBtn').addEventListener('click', function () { newRun(); });
  $('againBtn').addEventListener('click', function () { newRun(); });
  $('tJump').addEventListener('touchstart', function (e) { e.preventDefault(); keys.Space = true; });
  $('tJump').addEventListener('touchend', function () { keys.Space = false; });
  $('tBreak').addEventListener('touchstart', function (e) { e.preventDefault(); doBreak(); });
  $('tPlace').addEventListener('touchstart', function (e) { e.preventDefault(); doPlace(); });

  requestAnimationFrame(frame);
})();
