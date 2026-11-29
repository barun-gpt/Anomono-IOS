/**
 * Unit tests for audio-session recovery.
 *
 * The reported bug is "sometimes music doesn't play at all, there is no sound".
 * It is a lifecycle problem, not an audio problem, so the policy is testable
 * without a device: what matters is that the mode is applied before activation,
 * that activation is retried, that concurrent calls are serialised, and that an
 * interruption forces a full recovery.
 *
 *   node scripts/test-audio-session.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = ts.transpileModule(readFileSync(join(ROOT, 'lib', 'audioSession.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'session-'));
const file = join(dir, 'audioSession.mjs');
writeFileSync(file, js);
const { createAudioSession } = await import(`file://${file}`);

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

/** A fake audio subsystem that records the order of every call. */
const harness = (opts = {}) => {
  const calls = [];
  let modeFailures = opts.modeFailures ?? 0;
  let activateFailures = opts.activateFailures ?? 0;
  const session = createAudioSession({
    applyMode: async () => {
      calls.push('mode');
      if (modeFailures > 0) {
        modeFailures -= 1;
        throw new Error('mode failed');
      }
    },
    activate: async () => {
      calls.push('activate');
      if (activateFailures > 0) {
        activateFailures -= 1;
        throw new Error('activate failed');
      }
    },
    deactivate: async () => {
      calls.push('deactivate');
    },
    retryDelayMs: 1,
    retries: opts.retries ?? 3,
  });
  return { session, calls };
};

// ---------------------------------------------------------------- happy path
{
  const { session, calls } = harness();
  const ok = await session.prepareForPlayback();
  check('first playback applies the mode then activates', calls.join(' → ') === 'mode → activate', calls.join(' → '));
  check('prepareForPlayback reports success', ok === true);
  check('the session is marked active', session.active === true);
}

// ------------------------------------------------- the mode must come first
{
  // Activating with the default mode gives an active-but-silent session through
  // the iPhone mute switch — the ordering here is the whole point.
  const { session, calls } = harness();
  await session.prepareForPlayback();
  check('the mode is never applied after activation', calls.indexOf('mode') < calls.indexOf('activate'), calls.join(' → '));
}

// ---------------------------------------------------------- repeat calls
{
  const { session, calls } = harness();
  await session.prepareForPlayback();
  await session.prepareForPlayback();
  await session.prepareForPlayback();
  check(
    'repeat calls do not re-apply the mode or re-activate',
    calls.join(' → ') === 'mode → activate',
    calls.join(' → '),
  );
}

// ------------------------------------------------------- activation retries
{
  const { session, calls } = harness({ activateFailures: 2 });
  const ok = await session.prepareForPlayback();
  check('a transient activation failure is retried', ok === true, `ok=${ok}`);
  check(
    'activation is attempted three times before succeeding',
    calls.filter((c) => c === 'activate').length === 3,
    calls.join(' → '),
  );
}

{
  const { session } = harness({ activateFailures: 99, retries: 2 });
  const ok = await session.prepareForPlayback();
  check('persistent activation failure is reported, not hidden', ok === false);
  check('a failed session is not reported as active', session.active === false);
}

{
  // The mode failing must not prevent a play attempt: a stale-but-live session
  // is better than refusing to play at all.
  const { session, calls } = harness({ modeFailures: 99 });
  await session.prepareForPlayback();
  check('a mode failure still attempts activation', calls.includes('activate'), calls.join(' → '));
}

// -------------------------------------------------------------- concurrency
{
  // Tapping play three times quickly must not interleave activations.
  const order = [];
  let inFlight = 0;
  let overlapped = false;
  const session = createAudioSession({
    applyMode: async () => {
      inFlight += 1;
      if (inFlight > 1) overlapped = true;
      await new Promise((r) => setTimeout(r, 5));
      order.push('mode');
      inFlight -= 1;
    },
    activate: async () => {
      inFlight += 1;
      if (inFlight > 1) overlapped = true;
      await new Promise((r) => setTimeout(r, 5));
      order.push('activate');
      inFlight -= 1;
    },
    deactivate: async () => {},
    retryDelayMs: 1,
  });
  await Promise.all([session.prepareForPlayback(), session.prepareForPlayback(), session.prepareForPlayback()]);
  check('concurrent plays are serialised, never interleaved', overlapped === false);
  check('the mode is applied exactly once', order.filter((o) => o === 'mode').length === 1, order.join(','));
}

// -------------------------------------------------------------- interruption
{
  const { session, calls } = harness();
  await session.prepareForPlayback();
  calls.length = 0;
  session.markInterrupted();
  check('markInterrupted clears the active flag', session.active === false);
  await session.prepareForPlayback();
  check(
    'after an interruption the mode is re-applied and the session re-activated',
    calls.join(' → ') === 'mode → activate',
    calls.join(' → '),
  );
}

{
  // A route change (Bluetooth reconnect, call ending) needs a full recovery even
  // though the session believed it was active.
  const { session, calls } = harness();
  await session.prepareForPlayback();
  calls.length = 0;
  const ok = await session.recover('route-change');
  check('recover() re-applies mode and activates', calls.join(' → ') === 'mode → activate', calls.join(' → '));
  check('recover() reports success', ok === true);
}

// ------------------------------------------------------------------- teardown
{
  const { session, calls } = harness();
  await session.prepareForPlayback();
  await session.shutdown();
  check('shutdown deactivates the session', calls.includes('deactivate'), calls.join(' → '));
  check('shutdown leaves the session inactive', session.active === false);
}

{
  // Teardown must never throw: it runs from an unmount effect.
  const session = createAudioSession({
    applyMode: async () => {},
    activate: async () => {},
    deactivate: async () => {
      throw new Error('native teardown failed');
    },
    retryDelayMs: 1,
  });
  let threw = false;
  try {
    await session.shutdown();
  } catch {
    threw = true;
  }
  check('a failing teardown does not throw', threw === false);
}

// -------------------------------------------------------------- error surface
{
  const errors = [];
  const session = createAudioSession({
    applyMode: async () => {},
    activate: async () => {
      throw new Error('route unavailable');
    },
    deactivate: async () => {},
    onError: (stage) => errors.push(stage),
    retryDelayMs: 1,
    retries: 1,
  });
  await session.prepareForPlayback();
  check('activation failures are reported to the caller', errors.some((s) => s.startsWith('activate')), errors.join(','));
  check('the final failure is marked, for the UI to surface', errors.includes('activate:final'), errors.join(','));
}

// ------------------------------------------------ a hang cannot block play
//
// `AVAudioSession.setActive` can simply never call back while the system is
// mid-route-change. Waiting on that forever means the user taps play and nothing
// ever happens; the session has a per-attempt ceiling instead.
{
  const calls = [];
  const session = createAudioSession({
    applyMode: async () => {
      calls.push('mode');
    },
    // Never resolves — exactly the failure mode of a stuck setActive.
    activate: () => new Promise(() => calls.push('activate')),
    deactivate: async () => {},
    retryDelayMs: 10,
    retries: 0,
    activationTimeoutMs: 120,
  });
  const started = Date.now();
  const ok = await session.prepareForPlayback();
  const elapsed = Date.now() - started;
  check('a hanging activation gives up instead of blocking forever', ok === false, `ok=${ok}`);
  check('the give-up happens near the configured ceiling', elapsed < 1500, `took ${elapsed} ms`);
  check('a timed-out session is not reported as active', session.active === false);
}

// ----------------------- the mode is re-applied on every retry attempt
//
// Activating with a stale category is what leaves a session active but silent.
// A retry that does not put the mode back is retrying a request already known
// to be invalid.
{
  let modeCount = 0;
  let activateCount = 0;
  const session = createAudioSession({
    applyMode: async () => {
      modeCount += 1;
      // Fail the first time, as a route change would.
      if (modeCount === 1) throw new Error('route changing');
    },
    activate: async () => {
      activateCount += 1;
      if (activateCount === 1) throw new Error('!act');
    },
    deactivate: async () => {},
    retryDelayMs: 5,
    retries: 3,
  });
  const ok = await session.prepareForPlayback();
  check('a failed mode is retried before the next activation', modeCount >= 2, `mode applied ${modeCount}×`);
  check('the session recovers once the mode is applied', ok === true, `ok=${ok} activate=${activateCount}`);
}

// ------------------------------------ concurrent taps share one activation
//
// Several `prepareForPlayback()` calls used to queue a fresh `setActive` each.
// A later one could land while the player was already streaming.
{
  let activateCount = 0;
  const session = createAudioSession({
    applyMode: async () => {},
    activate: async () => {
      activateCount += 1;
      await new Promise((r) => setTimeout(r, 40));
    },
    deactivate: async () => {},
    retryDelayMs: 5,
  });
  const [a, b, c] = await Promise.all([
    session.prepareForPlayback(),
    session.prepareForPlayback(),
    session.prepareForPlayback(),
  ]);
  check('three simultaneous taps all succeed', a && b && c, `${a} ${b} ${c}`);
  check('three simultaneous taps activate the session once', activateCount === 1, `activated ${activateCount}×`);
}

// --------------------------------- an error is surfaced at every failure stage
//
// Only the final stage used to be reported, so a session that failed on the way
// to its last attempt produced silence with nothing on screen.
{
  const errors = [];
  const session = createAudioSession({
    applyMode: async () => {
      throw new Error('mode refused');
    },
    activate: async () => {
      throw new Error('!act');
    },
    deactivate: async () => {},
    onError: (stage, error) => {
      if (error) errors.push(stage);
    },
    retryDelayMs: 5,
    retries: 2,
  });
  await session.prepareForPlayback();
  check('the mode failure is reported, not only the activation failure', errors.some((s) => s === 'applyMode'), errors.join(','));
  check('every activation attempt is reported', errors.filter((s) => s.startsWith('activate:')).length >= 2, errors.join(','));
}

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} audio-session check(s) failed\n`);
  process.exit(1);
}
console.log(`\n✔ Audio session test passed (${results.length} checks)\n`);
