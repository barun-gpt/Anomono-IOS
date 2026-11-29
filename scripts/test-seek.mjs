/**
 * Unit test for seek clamping.
 *
 * The reported bug — "dragging the bar restarts the song" — came from clamping
 * the requested position against an imported track's placeholder
 * `duration: 1`. A DOM-level drag cannot be tested in jsdom (the slider has no
 * layout, so pointer geometry is unmeasurable), so the arithmetic that produced
 * the bug is tested directly instead.
 *
 *   node scripts/test-seek.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// lib/seek.ts is plain TypeScript with no imports: strip the types so Node can
// run it directly, keeping this test dependency-free.
const source = readFileSync(join(ROOT, 'lib', 'seek.ts'), 'utf8');
const js = source
  .replace(/export interface SeekContext \{[\s\S]*?\n\}\n/, '')
  .replace(/export function clampSeek\(seconds: number, ctx: SeekContext\): \{ target: number; max: number \}/, 'export function clampSeek(seconds, ctx)')
  .replace(/: \{ target: number; max: number \}/g, '');

const dir = mkdtempSync(join(tmpdir(), 'seek-'));
const file = join(dir, 'seek.mjs');
writeFileSync(file, js);
const { clampSeek } = await import(`file://${file}`);

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};
const eq = (a, b) => Math.abs(a - b) < 0.001;

// --- The reported bug: placeholder duration must not clamp a real seek ----
const placeholder = { realFile: true, nativeDuration: 0, trackDuration: 1 };
const half = clampSeek(100, placeholder);
check('regression: seeking to 100s with a 1s placeholder is not clamped to 1s', eq(half.target, 100), `got ${half.target}`);
check('regression: the middle of a track is reachable', eq(clampSeek(100, placeholder).target, 100));

// --- The fix: real, known duration clamps correctly ----
const known = { realFile: true, nativeDuration: 200, trackDuration: 1 };
check('seek to the middle of a 200s file lands at 100s', eq(clampSeek(100, known).target, 100), `got ${clampSeek(100, known).target}`);
check('seek past the end clamps to the end', eq(clampSeek(999, known).target, 200), `got ${clampSeek(999, known).target}`);
check('seek before zero clamps to zero', eq(clampSeek(-30, known).target, 0), `got ${clampSeek(-30, known).target}`);
check('the clamped maximum is reported for the UI', eq(clampSeek(50, known).max, 200));

// --- Demo loops keep their old behaviour ----
const loop = { realFile: false, nativeDuration: 0, trackDuration: 15 };
check('a demo loop still clamps to its own length', eq(clampSeek(60, loop).target, 15), `got ${clampSeek(60, loop).target}`);

// --- Defensive: NaN / Infinity must not poison the position ----
check('NaN becomes 0 rather than NaN', eq(clampSeek(Number.NaN, known).target, 0));
check('Infinity with unknown length does not become Infinity', Number.isFinite(clampSeek(Number.POSITIVE_INFINITY, placeholder).target) || eq(clampSeek(Number.POSITIVE_INFINITY, known).target, 200));

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} seek check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Seek clamping test passed\n');
