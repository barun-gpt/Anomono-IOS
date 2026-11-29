/**
 * Unit tests for track-length resolution.
 *
 * Every row used to read `0:00` because imported tracks are stored with
 * `duration: 0` — a folder walk copies files without decoding them. The resolver
 * that fixes this is plain logic, so it is tested here without an audio subsystem.
 *
 *   node scripts/test-durations.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Transpile with the project's own TypeScript rather than regex-stripping types:
// the latter breaks on the first multi-line interface and is a maintenance trap.
const ts = (await import('typescript')).default;
const js = ts.transpileModule(readFileSync(join(ROOT, 'lib', 'durations.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

const dir = mkdtempSync(join(tmpdir(), 'durations-'));
const file = join(dir, 'durations.mjs');
writeFileSync(file, js);
const { createDurationResolver } = await import(`file://${file}`);

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

// --- The reported bug -----------------------------------------------------
{
  let calls = 0;
  const r = createDurationResolver({ probe: async () => { calls += 1; return 201.5; } });
  const first = await r.resolve('file:///a.wav');
  check('an unknown file resolves to its real length', Math.abs(first - 201.5) < 0.001, `got ${first}`);
  check('the resolver actually asked the probe', calls === 1);

  await r.resolve('file:///a.wav');
  check('a second lookup is served from cache', calls === 1, `probe called ${calls}×`);
}

// --- Concurrent requests for the same file share one probe ----------------
{
  let calls = 0;
  let release;
  const gate = new Promise((res) => { release = res; });
  const r = createDurationResolver({
    probe: async () => { calls += 1; await gate; return 180; },
  });
  // A list can render the same song in more than one place at once.
  const all = Promise.all([r.resolve('file:///b.wav'), r.resolve('file:///b.wav'), r.resolve('file:///b.wav')]);
  release();
  const values = await all;
  check('concurrent requests are de-duplicated', calls === 1, `probe called ${calls}×`);
  check('all concurrent callers get the length', values.every((v) => v === 180));
}

// --- Persisted values are not re-probed -----------------------------------
{
  let calls = 0;
  const r = createDurationResolver({ probe: async () => { calls += 1; return 99; } });
  r.seed('file:///c.wav', 123);
  const v = await r.resolve('file:///c.wav');
  check('a seeded length is used without probing', v === 123 && calls === 0, `value ${v}, probes ${calls}`);
  check('peek exposes a known length', r.peek('file:///c.wav') === 123);
}

// --- onResolved fires once, so the value can be persisted ------------------
{
  const seen = [];
  const r = createDurationResolver({
    probe: async () => 60,
    onResolved: (uri, s) => seen.push([uri, s]),
  });
  await r.resolve('file:///d.wav');
  await r.resolve('file:///d.wav');
  check('onResolved fires once per file, not once per lookup', seen.length === 1, JSON.stringify(seen));
  check('onResolved reports the measured seconds', seen[0]?.[1] === 60);
}

// --- Failures degrade to 0 rather than throwing or hanging ----------------
{
  const r = createDurationResolver({ probe: async () => { throw new Error('unreadable'); } });
  const v = await r.resolve('file:///broken.wav');
  check('a failing probe yields 0 instead of throwing', v === 0);
  // Important: the failure must NOT be cached as a length. The first probe runs
  // before the audio engine exists, and caching that answer would leave the row
  // permanently at 0:00.
  check('a failed probe is not cached as a length', r.peek('file:///broken.wav') === undefined);
  check('a failed file is marked retryable', r.isUnresolved('file:///broken.wav'));
}

{
  // A half-copied import that never answers must not pin a row forever.
  const r = createDurationResolver({ probe: () => new Promise(() => {}), timeoutMs: 40 });
  const v = await r.resolve('file:///never.wav');
  check('a probe that never answers times out to 0', v === 0);
}

// A resolver whose probe starts failing must recover, not stay stuck at 0.
{
  let attempt = 0;
  const r = createDurationResolver({
    probe: async () => {
      attempt += 1;
      return attempt === 1 ? 0 : 42;
    },
  });
  await r.resolve('file:///retry.wav');
  const second = await r.resolve('file:///retry.wav');
  check('an unresolved file is probed again and can succeed later', second === 42, `got ${second}`);
}

{
  const r = createDurationResolver({ probe: async () => Number.NaN });
  check('a non-finite length is treated as unknown', (await r.resolve('file:///nan.wav')) === 0);
  const r2 = createDurationResolver({ probe: async () => -12 });
  check('a negative length is treated as unknown', (await r2.resolve('file:///neg.wav')) === 0);
}

{
  const r = createDurationResolver({ probe: async () => 5 });
  check('an empty uri short-circuits to 0', (await r.resolve('')) === 0);
}

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} duration check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Track duration resolver test passed\n');
