/**
 * Regression test for the audio engine's play watchdog.
 *
 * The symptom: "sometimes music doesn't play at all, there is no sound output."
 * `play()` on the native player is fire-and-forget — the engine sets its own
 * `wanted` flag and trusts it. If the native call is refused (audio session still
 * activating, an interruption that ended a moment later, a route change) the
 * promise is swallowed, so the UI says "playing" while the file sits at 0:00 and
 * nothing is audible. Nothing ever noticed, because nothing compared the intent
 * with reality.
 *
 * The engine now checks, on every tick, that a wanted real file is actually
 * advancing and re-issues `play()` a few times when it is not.
 *
 * `expo-audio` is stubbed so the real `AudioEngine` class can be exercised
 * headlessly — jsdom cannot make sound, but it can hold a fake player.
 *
 *   node scripts/test-engine-retry.mjs
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ts = (await import('typescript')).default;


// Transpile the engine and its two dependencies into one flat directory, so the
// relative imports resolve without a bundler.
const dir = mkdtempSync(join(tmpdir(), 'engine-'));
const transpile = (file, map) => {
  const js = ts.transpileModule(readFileSync(join(ROOT, 'lib', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let out = js;
  for (const [from, to] of Object.entries(map)) out = out.split(`'${from}'`).join(`'${to}'`);
  return out;
};
writeFileSync(join(dir, 'seek.mjs'), transpile('seek.ts', {}));
// The real `audio.ts` resolves a Metro asset id per loop; any non-null value is
// enough here, because the engine only passes it through to the (stubbed) player.
writeFileSync(join(dir, 'audio.mjs'), 'export const LOOPS = [1, 2, 3, 4, 5, 6];\n');
/**
 * The stub module is generated as source so the engine can import it by path.
 * It exports the instance list, so the test can reach the player it was given.
 */
writeFileSync(
  join(dir, 'expo-audio.mjs'),
  `export class FakePlayer {
  constructor() {
    this.currentTime = 0;
    this.duration = 200;
    this.volume = 1;
    this.muted = false;
    this.loop = false;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.deaf = false;
    this.advancing = false;
  }
  play() {
    this.playCalls += 1;
    if (this.deaf) return;
    this.advancing = true;
  }
  pause() {
    this.pauseCalls += 1;
    this.advancing = false;
  }
  replace() {}
  remove() {}
  release() {}
  seekTo(seconds) {
    this.currentTime = seconds;
    return Promise.resolve();
  }
  setPlaybackRate() {}
  addListener() {
    return { remove() {} };
  }
}
export const created = [];
export const createdWithOptions = [];
export const createAudioPlayer = (_source, options = {}) => {
  const player = new FakePlayer();
  player.keepAudioSessionActive = options.keepAudioSessionActive ?? false;
  created.push(player);
  createdWithOptions.push({ player, options });
  return player;
};
export const setAudioModeAsync = async () => {};
export const setIsAudioActiveAsync = async () => {};`,
);
writeFileSync(
  join(dir, 'audioEngine.mjs'),
  transpile('audioEngine.ts', {
    'expo-audio': './expo-audio.mjs',
    './audio': './audio.mjs',
    './seek': './seek.mjs',
  }),
);

const { AudioEngine } = await import(`file://${join(dir, 'audioEngine.mjs')}`);
const expoAudio = await import(`file://${join(dir, 'expo-audio.mjs')}`);
const created = expoAudio.created;
const createdWithOptions = expoAudio.createdWithOptions;

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const makeEngine = () => {
  const events = { progress: 0, ended: 0 };
  const engine = new AudioEngine({
    onProgress: () => {
      events.progress += 1;
    },
    onEnded: () => {
      events.ended += 1;
    },
    onStatus: () => {},
  });
  return { engine, events };
};

// ------------------------------------------- a refused play is re-issued
{
  created.length = 0;
  const { engine } = makeEngine();
  // A real file, so the watchdog applies (demo loops are exempt by design).
  engine.load('file:///docs/imports/track.mp3', false, 200);
  const player = created[0];
  player.deaf = true; // the native player silently refuses to start
  engine.play();
  check('a play request reaches the native player', player.playCalls === 1, `calls: ${player.playCalls}`);

  // Well past the 2 s threshold plus a few 100 ms ticks.
  await wait(2400);
  check(
    'a play that did not start is re-issued',
    player.playCalls >= 2,
    `the player was asked ${player.playCalls} time(s); silence was never retried`,
  );

  // Once the player finally starts moving, the engine must stop re-issuing.
  player.deaf = false;
  player.advancing = true;
  player.currentTime = 3;
  // Two seconds of "real" playback: any in-flight retry lands inside this window,
  // so a surviving extra call afterwards is a genuine failure to stop.
  await wait(2000);
  const settled = player.playCalls;
  player.currentTime = 12; // keep it "moving"
  await wait(2400);
  // One in-flight retry may still land inside the settle window; two would mean
  // the watchdog is still firing after playback recovered.
  check(
    'retries stop once audio is actually flowing',
    player.playCalls - settled <= 1,
    `strategy still re-issuing play() after recovery (${player.playCalls - settled} extra calls)`,
  );
  engine.release();
}

// ------------------------------------------------- retries are bounded
{
  created.length = 0;
  const { engine } = makeEngine();
  engine.load('file:///docs/imports/stuck.mp3', false, 200);
  const player = created[0];
  player.deaf = true;
  engine.play();
  // Long enough for the watchdog to exhaust its budget several times over.
  await wait(9000);
  check(
    'a permanently dead player is not hammered forever',
    player.playCalls <= 5,
    `play() was called ${player.playCalls} times — the retry budget is not bounded`,
  );
  check('the engine keeps showing intent to play', engine.isPlaying === true, 'isPlaying went false during retries');
  engine.release();
}

// ------------------------------------- pause/resume resets the budget
{
  created.length = 0;
  const { engine } = makeEngine();
  engine.load('file:///docs/imports/two.mp3', false, 200);
  const player = created[0];
  player.deaf = true;
  engine.play();
  await wait(2400);
  const afterFirst = player.playCalls;
  check('a stuck play is retried', afterFirst >= 2, `calls: ${afterFirst}`);

  engine.pause();
  player.deaf = false;
  engine.play();
  await wait(300);
  check(
    'resuming after a pause asks the player to start again',
    player.playCalls > afterFirst,
    `calls: ${player.playCalls} (was ${afterFirst} before the pause)`,
  );
  engine.release();
}

// ------------------------- demo loops are exempt from the watchdog
{
  created.length = 0;
  const { engine } = makeEngine();
  // `asset:<n>` is a zero-based index into LOOPS.
  engine.load('asset:0', true, 4);
  check('loading a loop built a native player', created.length > 0, 'no player was created');
  const player = created[created.length - 1];
  player.deaf = true;
  // `load(..., autoplay)` issues one start already; the watchdog must add none.
  const atLoad = player.playCalls;
  await wait(2600);
  check(
    'the watchdog never touches the bundled demo loops',
    player.playCalls === atLoad,
    `the loop player was re-issued ${player.playCalls - atLoad} time(s)`,
  );
  engine.release();
}

// ------------- no player may ever deactivate the shared audio session
//
// This is the "music is playing but there is no sound" bug.
//
// expo-audio's native `pause()` ends with
//
//     player.ref.pause()
//     if !player.keepAudioSessionActive { deactivateSession() }
//
// and `deactivateSession()` is asynchronous: it sleeps 100 ms, then checks
// whether any player is playing and, if not, deactivates the one shared
// AVAudioSession. The duration probe paused itself right after measuring, so
// its delayed check could land while the user's track was still buffering —
// `timeControlStatus` is `.waitingToPlay`, not `.playing` — and tear the session
// down underneath live playback. The file keeps advancing; nothing is audible.
//
// Every player this engine creates must therefore keep the session alive.
{
  created.length = 0;
  createdWithOptions.length = 0;
  const { engine } = makeEngine();

  // 1. The main playback player.
  engine.load('file:///docs/imports/session.mp3', false, 200);

  // 2. The probe player, created by asking for a duration.
  await engine.probeDuration('file:///docs/imports/other.mp3');

  check(
    'the engine creates a player for the track and one for probing',
    createdWithOptions.length >= 2,
    `created ${createdWithOptions.length} player(s)`,
  );
  const leakers = createdWithOptions.filter((entry) => entry.options?.keepAudioSessionActive !== true);
  check(
    'no player can deactivate the shared audio session on pause',
    leakers.length === 0,
    `${leakers.length} player(s) were created without keepAudioSessionActive — ` +
      'a pause on any of them tears down the session under playback',
  );
  const probe = createdWithOptions[createdWithOptions.length - 1];
  check(
    'the duration probe specifically keeps the session alive',
    probe.options?.keepAudioSessionActive === true,
    `probe options: ${JSON.stringify(probe.options)}`,
  );
  engine.release();
}

// ------------------ a probe never pauses while the track is sounding
{
  created.length = 0;
  createdWithOptions.length = 0;
  const { engine } = makeEngine();
  engine.load('file:///docs/imports/live.mp3', false, 200);
  const main = created[created.length - 1];
  main.deaf = false;
  main.advancing = true;
  main.duration = 200;
  main.currentTime = 3;
  engine.play();

  // Measure a different file while the first one is "playing".
  await engine.probeDuration('file:///docs/imports/other2.mp3', 400);
  const probe = created[created.length - 1];
  check(
    'measuring a file does not pause the probe while music is playing',
    probe.pauseCalls === 0,
    `the probe was paused ${probe.pauseCalls} time(s) underneath live playback`,
  );
  engine.release();
}

// --------------------------- a stalled player asks for the session back
{
  created.length = 0;
  createdWithOptions.length = 0;
  const asks = [];
  const events = { progress: 0, ended: 0 };
  const engine = new AudioEngine({
    onProgress: () => {
      events.progress += 1;
    },
    onEnded: () => {
      events.ended += 1;
    },
    onStatus: () => {},
    onNeedsActivation: (reason) => asks.push(reason),
  });
  engine.load('file:///docs/imports/stalled.mp3', false, 200);
  const player = created[created.length - 1];
  player.deaf = true;
  engine.play();

  check('a stall is not reported before it is a stall', asks.length === 0, `asked ${asks.length} time(s) immediately`);

  // Long enough for the retry budget to pass the "needs activation" threshold.
  await wait(7000);
  check(
    'a player that will not advance asks the owner to re-activate the session',
    asks.length >= 1,
    'the engine retried play() but never asked for the session to be rebuilt',
  );
  check(
    'the re-activation request is bounded, like the retries',
    asks.length <= 4,
    `asked ${asks.length} times — the recovery is not bounded`,
  );
  engine.release();
}

// ------------------------------------------- skips clamp at both ends
{
  created.length = 0;
  const { engine } = makeEngine();
  engine.load('file:///docs/imports/four.mp3', false, 200);
  const player = created[created.length - 1];
  player.duration = 200;

  engine.seekTo(195);
  engine.skipBy(15);
  check('+15 at the end of a track stops at the length', engine.position <= 200 && engine.position > 190, `position: ${engine.position}`);

  engine.seekTo(4);
  engine.skipBy(-15);
  check('-15 at the start of a track stops at zero', engine.position === 0, `position: ${engine.position}`);

  // The bug this guards: the UI used to add the delta regardless of the clamp.
  engine.seekTo(10);
  const before = engine.position;
  engine.skipBy(-15);
  check('a refused skip does not move the reported position backwards past zero', engine.position === 0 && before === 10, `before ${before} → after ${engine.position}`);
  engine.release();
}

// --------------------------------------------------- release is clean
{
  created.length = 0;
  const { engine } = makeEngine();
  engine.load('file:///docs/imports/three.mp3', false, 200);
  let threw = null;
  try {
    engine.release();
    engine.release(); // double release must be harmless
  } catch (error) {
    threw = error;
  }
  check('release() is safe to call twice', threw === null, String(threw));
}

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} engine check(s) failed\n`);
  process.exit(1);
}
console.log(`\n✔ Audio engine retry test passed (${results.length} checks)\n`);
process.exit(0);
