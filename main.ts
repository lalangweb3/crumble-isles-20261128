// CRUMBLE ISLES — entrypoint / pipeline validator.
// Run: `node main.ts`  (Node 22.18+ / 24: erasable TypeScript only.)
// Verifies every file the game needs is present, runs the core-logic
// tests, checks the screenshots, and writes a build summary to out/summary.json.
// SPDX-License-Identifier: MIT
import { existsSync, statSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT: string = join(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR: string = join(ROOT, 'out');

const REQUIRED: string[] = [
  'game/index.html',
  'game/game.js',
  'game/world.js',
  'game/render.js',
  'game/style.css',
  'vendor/makefun-game.ts',
  'test/test-core.js',
  'scripts/shot.js',
  'README.md',
  'LICENSE',
  '.makefun/owner.json',
  'DOSSIER.md',
];

const SHOTS: string[] = [
  'screenshots/01-title.png',
  'screenshots/02-midplay.png',
  'screenshots/03-edge.png',
  'screenshots/04-win.png',
];

interface CheckResult {
  file: string;
  ok: boolean;
  bytes: number;
}

function checkFiles(list: string[]): CheckResult[] {
  return list.map((rel: string): CheckResult => {
    const p: string = join(ROOT, rel);
    if (!existsSync(p)) return { file: rel, ok: false, bytes: 0 };
    return { file: rel, ok: true, bytes: statSync(p).size };
  });
}

function main(): void {
  console.log('CRUMBLE ISLES — pipeline check');
  const files: CheckResult[] = checkFiles(REQUIRED);
  let failed = 0;
  for (const f of files) {
    console.log((f.ok ? '  OK  ' : '  MISS') + ' ' + f.file + ' (' + f.bytes + ' bytes)');
    if (!f.ok) failed++;
  }
  if (failed > 0) {
    console.error('FAIL: ' + failed + ' required file(s) missing.');
    process.exit(1);
  }

  // No secrets may ever ship in the repo: refuse to pass if a game file
  // contains an API-key-shaped string or a private-key block.
  // (Patterns are built from parts so the literals never appear in this
  // file itself — otherwise the scan would flag its own source.)
  const SECRET_PATTERNS: RegExp[] = [
    new RegExp('af_' + '[A-Za-z0-9]{32,}'),
    new RegExp('-----BEG' + 'IN .' + '*PRIV' + 'ATE KEY-----'),
  ];
  for (const rel of ['game/game.js', 'game/world.js', 'game/render.js', 'main.ts']) {
    const text: string = readFileSync(join(ROOT, rel), 'utf8');
    for (const pat of SECRET_PATTERNS) {
      if (pat.test(text)) {
        console.error('FAIL: secret pattern found in ' + rel);
        process.exit(1);
      }
    }
  }
  console.log('  OK   no secrets in game files');

  // Core-logic tests must pass before anything else is trusted.
  console.log('Running core tests: node test/test-core.js');
  try {
    execFileSync(process.execPath, [join(ROOT, 'test/test-core.js')], { stdio: 'inherit' });
  } catch {
    console.error('FAIL: core tests did not pass.');
    process.exit(1);
  }

  // Screenshots: present and within the 256 KiB budget each.
  const shots: CheckResult[] = checkFiles(SHOTS);
  let shotBytes = 0;
  for (const s of shots) {
    const over = s.bytes > 256 * 1024;
    console.log((s.ok && !over ? '  OK  ' : '  BAD ') + ' ' + s.file + ' (' + s.bytes + ' bytes)');
    if (!s.ok || over) failed++;
    shotBytes += s.bytes;
  }

  // Screenshot dimensions: read the PNG IHDR directly (long side <= 1280,
  // short side >= 480). A shot that is too small is unreadable at judging size.
  for (const s of shots) {
    if (!s.ok) continue;
    const buf: Buffer = readFileSync(join(ROOT, s.file));
    const w: number = buf.readUInt32BE(16);
    const h: number = buf.readUInt32BE(20);
    const longSide: number = Math.max(w, h);
    const shortSide: number = Math.min(w, h);
    const dimOk: boolean = longSide <= 1280 && shortSide >= 480;
    console.log((dimOk ? '  OK  ' : '  BAD ') + ' ' + s.file + ' (' + w + 'x' + h + ')');
    if (!dimOk) failed++;
  }

  const owner: { wallet?: string } = JSON.parse(
    readFileSync(join(ROOT, '.makefun/owner.json'), 'utf8'),
  );
  const summary = {
    game: 'CRUMBLE ISLES',
    version: 'v1 — 1 island, 6 biomes, 8 sky seeds, 1 beacon tree, 300 seconds',
    competition: 'make-minecraft-01',
    twist: 'The island rim crumbles inward on a 300-second clock — the play area shrinks toward the Beacon Tree.',
    goal: 'Collect 8 Sky Seeds across 6 biomes to grow the Beacon Tree before the edge reaches it.',
    filesChecked: files.length,
    screenshotsBytes: shotBytes,
    ownerWalletPresent: typeof owner.wallet === 'string' && owner.wallet.length > 0,
    systems: [
      'Voxel sandbox: seeded world gen (mulberry32), break + place with inventory',
      'Crumble clock: 1 rim ring per 300/21 s, edge reaches the beacon at 300 s',
      'Sky Seeds: 8 glowing seeds, one per biome sector plus two extra',
      'Win: all 8 seeds grow the Beacon. Lose: fall off, edge reaches beacon, timer ends',
      'Software DDA voxel renderer, vanilla JS, no libraries, no CDN, no network',
      'Title screen, HUD (seeds/score/time/edge), hotbar, end screens, restart',
    ],
    checksPassed: failed === 0,
    checkedAt: new Date().toISOString(),
  };
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log('Summary written to out/summary.json');
  if (failed > 0) {
    console.error('FAIL: ' + failed + ' check(s) failed.');
    process.exit(1);
  }
  console.log('ALL CHECKS PASSED — Crumble Isles is ready to play.');
}

main();
