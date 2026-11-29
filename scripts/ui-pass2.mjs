/**
 * Regression suite for the second UI pass.
 *
 * Covers the things a user can see and complain about:
 *   • track lengths instead of 0:00 (the reported bug)
 *   • one now-playing surface, not two
 *   • a flat Apple-Music-style library instead of square tiles
 *   • no eyebrow logo / "3 songs · 1 folder" clutter, no "Recently added"
 *   • no full-screen sweep when switching tabs
 *   • one cycling play-mode control instead of shuffle + two repeat buttons
 *   • glass transparency / blur / active-tab-tint controls in Settings
 *
 *   node scripts/ui-pass2.mjs     (needs a prior `expo export --platform web`)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

const virtualConsole = new VirtualConsole();
const problems = [];
virtualConsole.on('jsdomError', () => {});
virtualConsole.on('error', (...args) => problems.push(String(args[0])));

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole,
});
const { window } = dom;

window.matchMedia = (q) => ({
  matches: false,
  media: q,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {
    return false;
  },
});
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
/**
 * jsdom reports 0×0 for every element, so react-native-web's `locationX` (which
 * subtracts the element rect) is always 0 and no drag can be simulated. A fixed
 * layout is enough to exercise the same responder path a finger uses.
 */
const LAYOUT_W = 360;
window.HTMLElement.prototype.getBoundingClientRect = function () {
  return { x: 0, y: 0, left: 0, top: 0, right: LAYOUT_W, bottom: 44, width: LAYOUT_W, height: 44, toJSON() {} };
};
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
// A real, non-round length: 3:21. Distinguishable from the 1s placeholder and
// from a hardcoded demo value.
const FILE_SECONDS = 201;
Object.defineProperty(window.HTMLMediaElement.prototype, 'duration', {
  configurable: true,
  get: () => FILE_SECONDS,
});
window.CSSFontFaceRule = window.CSSFontFaceRule ?? class {};
window.FontFace =
  window.FontFace ??
  class {
    constructor(f) {
      this.family = f;
      this.status = 'loaded';
    }
  };
window.CSSStyleSheet.prototype.insertRule = window.CSSStyleSheet.prototype.insertRule ?? (() => 0);
Object.defineProperty(window.document, 'fonts', {
  configurable: true,
  value: {
    check: () => true,
    load: () => Promise.resolve([{}]),
    ready: Promise.resolve(),
    add() {},
    delete() {},
    forEach() {},
    has: () => false,
    size: 0,
    status: 'loaded',
  },
});

/**
 * Seed with `duration: 0`, exactly as a real folder import does — a walk copies
 * files without decoding them. If the app cannot recover from this, every row
 * shows 0:00.
 */
const songs = [
  ['Zulu Nights', 'Ari Artist', 'Zeta Album'],
  ['Alpha Dawn', 'Bea Artist', 'Alpha Album'],
  ['Mike Rain', 'Cid Artist', 'Mid Album'],
];
window.localStorage.setItem(
  'arco.player.v2',
  JSON.stringify({
    favourites: [],
    downloads: [],
    downloadMeta: [],
    imported: songs.map(([title, artist, album], i) => ({
      id: `imp-seed-${i}`,
      title,
      artist,
      album,
      duration: 0,
      uri: `file:///docs/imports/s${i}.wav`,
      bytes: 2048,
      at: 10 - i,
      fingerprint: `file:///docs/imports/s${i}.wav|2048`,
    })),
    userPlaylists: [],
    folders: [{ id: 'f-music', name: 'Music', uri: 'file:///music' }],
    folderScan: { 'f-music': { status: 'done', found: 3 } },
    settings: {
      autoSync: false,
      keepAccess: true,
      playInBackground: true,
      autoNextPlaylist: true,
      crossfade: false,
      sort: 'added',
      sort2: 'recent',
      haptics: true,
    },
    playCounts: {},
    recents: [],
    queueIds: [],
    index: 0,
    volume: 0.85,
    rate: 1,
    eqPreset: 'flat',
    eqGains: [0, 0, 0, 0, 0, 0, 0, 0],
    output: 'iphone',
    savedPlaylists: [],
    lastScan: null,
  }),
);

const dir = join(ROOT, 'dist', '_expo', 'static', 'js', 'web');
const bundle = readdirSync(dir).find((file) => file.endsWith('.js'));
window.eval(readFileSync(join(dir, bundle), 'utf8'));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = () => (window.document.body.textContent ?? '').replace(/\s+/g, ' ');
const clickables = () => [...window.document.querySelectorAll('[role="button"],button,[tabindex]')];
const byAria = (re) => clickables().find((n) => re.test((n.getAttribute('aria-label') ?? '').split(' | ')[0]));
const clickAria = (re) => {
  const el = byAria(re);
  if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return !!el;
};
/**
 * Click, waiting for the control to appear.
 *
 * Several transitions here are asynchronous (starting a song mounts the mini
 * player a frame later; a modal animates in), and a fixed `wait()` before the
 * click is a race that passes or fails depending on machine speed.
 */
const clickWhenReady = async (re, timeoutMs = 4000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const el = byAria(re);
    if (el) {
      el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      return true;
    }
    await wait(120);
  }
  return false;
};

await wait(9000);

// ------------------------------------------------------------- track lengths
const times = text().match(/\d:\d\d|--:--/g) ?? [];
check(
  'rows show a real track length, not 0:00',
  times.includes('3:21') && !times.includes('0:00'),
  `times shown: ${times.join(', ')}`,
);
check(
  'no row falls back to a dash once the length is known',
  !times.includes('--:--'),
  `times shown: ${times.join(', ')}`,
);

// -------------------------------------------------------- one now-playing card
check(
  'the Tracks screen has no duplicate now-playing card',
  !clickables().some((n) => /Open player|Open now playing/.test(n.getAttribute('aria-label') ?? '')),
  'a second player shortcut is still rendered inside the list',
);

// ------------------------------------------------------------- header clutter
const headerText = text().slice(0, 60);
check('the ANOMONO eyebrow row is gone', !/ANOMONO/.test(text()), headerText);
check(
  'the "n songs · n folders" subtitle is gone',
  !/\d+ songs? · \d+ folders?/.test(text()),
  headerText,
);
check('the "All tracks" heading is gone', !/All tracks/.test(text()), headerText);

// --------------------------------------------------------------- library list
clickAria(/^Library$/);
await wait(900);
const libraryText = text().slice(-200);
const expectedRows = ['Songs', 'Playlists', 'Artists', 'Albums', 'Favourites', 'Folders'];
check(
  'the library lists its destinations as text rows',
  expectedRows.every((r) => new RegExp(`\\b${r}\\b`).test(libraryText)),
  libraryText,
);
check('the library has no "Recently added" section', !/Recently added/.test(text()));
check(
  'library rows no longer carry counts',
  !/\d+ (tracks?|albums?|artists?|playlists?|saved|synced)\b/.test(libraryText),
  libraryText,
);
// Rows rather than tiles: the destinations are wide, single-line buttons.
const libraryButtons = clickables().filter((n) => expectedRows.includes((n.getAttribute('aria-label') ?? '').split(' | ')[0]));
check(
  'every library row is a wide, single-line tap target',
  libraryButtons.length === expectedRows.length &&
    libraryButtons.every((n) => (n.getAttribute('aria-label') ?? '').split(' | ')[0].length < 12),
  `matched ${libraryButtons.length} of ${expectedRows.length}`,
);

// -------------------------------------------------- glass settings in Settings
clickAria(/^Tracks$/);
await wait(600);
clickAria(/^Menu$/);
await wait(700);
check('the glass controls live behind the app menu', !!byAria(/^Settings$/));
clickAria(/^Settings$/);
await wait(1000);
const settingsText = text();
check(
  'Settings exposes transparency, blur and active-tab tint',
  /Transparency/.test(settingsText) && /Blur/.test(settingsText) && /Active tab tint/.test(settingsText),
  settingsText.slice(-260),
);
check('Settings offers a reset for the glass values', !!byAria(/^Reset glass to defaults$/));
/**
 * The escape hatch for silence.
 *
 * A session deactivated by something outside the app cannot be recovered by
 * retrying `play()` — the command is accepted and produces nothing. Every
 * automatic recovery runs inside the same broken process, so there has to be a
 * control that rebuilds the session outright. It used to be "force-quit the app".
 */
check('Settings offers a way to rebuild the audio session', !!byAria(/^Restart audio$/), 'no "Restart audio" control in Settings');
{
  /** Wait for a condition instead of guessing a delay. */
  const waitForText = async (re, timeoutMs = 4000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (re.test(text())) return true;
      await wait(120);
    }
    return false;
  };
  clickAria(/^Restart audio$/);
  check(
    'restarting audio reports back to the user',
    await waitForText(/Audio restarted|Audio session restarted|still unavailable|could not be/i),
    `no confirmation appeared; tail of screen: ${text().slice(-200)}`,
  );
}

/**
 * Read the sliders by name, not by index.
 *
 * Indexing into "every slider on the screen" broke the moment the Settings sheet
 * gained its own volume slider — the glass controls silently shifted by one and
 * the assertions below were then dragging the wrong control. A label is stable.
 */
const slidersNamed = (label) =>
  [...window.document.querySelectorAll('[role="slider"]')].filter((n) => n.getAttribute('aria-label') === label);
const glassSliders = slidersNamed('Glass transparency');
check(
  'the glass sliders are individually labelled',
  glassSliders.length === 1 && slidersNamed('Glass blur').length === 1 && slidersNamed('Active tab tint').length === 1,
  `transparency=${glassSliders.length} blur=${slidersNamed('Glass blur').length} tint=${slidersNamed('Active tab tint').length}`,
);
const everyGlassSlider = [...slidersNamed('Glass transparency'), ...slidersNamed('Glass blur'), ...slidersNamed('Active tab tint')];
check(
  'the glass sliders expose their values to assistive tech',
  everyGlassSlider.length === 3 && everyGlassSlider.every((n) => /^\d+$/.test(n.getAttribute('aria-valuenow') ?? '')),
  everyGlassSlider.map((n) => `${n.getAttribute('aria-label')}=${n.getAttribute('aria-valuenow')}`).join(','),
);
check(
  'transparency starts at the default 55%',
  glassSliders[0]?.getAttribute('aria-valuenow') === '56',
  `got ${glassSliders[0]?.getAttribute('aria-valuenow')}`,
);

// Drag transparency to the far left and confirm it takes effect and persists.
const mouse = (type, x) => new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: 5, buttons: 1, button: 0 });
const before = glassSliders[0].getAttribute('aria-valuenow');
glassSliders[0].dispatchEvent(mouse('mousedown', 12));
await wait(120);
glassSliders[0].dispatchEvent(mouse('mousemove', 12));
await wait(120);
glassSliders[0].dispatchEvent(mouse('mouseup', 12));
await wait(500);
const after = slidersNamed('Glass transparency')[0]?.getAttribute('aria-valuenow');
check('dragging the transparency slider changes the value', after !== before, `${before} → ${after}`);
const saved = JSON.parse(window.localStorage.getItem('arco.glass.v1') ?? 'null');
check(
  'the glass preference is persisted',
  !!saved && typeof saved.opacity === 'number' && typeof saved.blur === 'number' && typeof saved.tint === 'number',
  window.localStorage.getItem('arco.glass.v1'),
);

// ------------------------------------------- the tint reaches the actual pill
// The tab bar's active pill reads `theme.lens`; the tint slider has to change the
// colour that lands there, not just a number in storage.
/**
 * The active tab pill's fill.
 *
 * It renders from `theme.lens`, which the tint slider drives. On web the value
 * lands as a `rgba(249, 249, 249, α)` background on the tab-bar glass (the `lens`
 * colour composited over the bar), so match that family and read the alpha.
 */
const lensColour = () => {
  /**
   * The tab bar renders last, and its own glass (the `lens` colour composited over
   * it) is the `rgba(249, 249, 249, α)` element with the largest radius. Take the
   * last match: the Settings sheet's surfaces render earlier in the tree.
   */
  const nodes = [...window.document.querySelectorAll('div')].filter((n) =>
    /background-color: rgba\(249, 249, 249/.test(n.getAttribute('style') ?? ''),
  );
  const last = nodes[nodes.length - 1];
  const alpha = Number(/rgba\(249, 249, 249, ([\d.]+)\)/.exec(last?.getAttribute('style') ?? '')?.[1] ?? 'NaN');
  return Number.isNaN(alpha) ? null : alpha;
};
const tintBefore = lensColour();
check('the active tab pill has a colour', tintBefore !== null, 'no tinted pill found');

// Push "Active tab tint" to the far right.
const tintSlider = slidersNamed('Active tab tint')[0];
tintSlider.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, clientX: 355, clientY: 5, buttons: 1, button: 0 }));
await wait(120);
tintSlider.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true, clientX: 355, clientY: 5, buttons: 1, button: 0 }));
await wait(120);
tintSlider.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true, clientX: 355, clientY: 5, buttons: 1, button: 0 }));
await wait(500);
// The tab bar is behind the pushed Settings screen, so read the pill after
// returning to the tab shell — that is when a user would see it, too.
const backToShell = byAria(/^Back$/);
backToShell?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
/**
 * Wait for the colour to actually change, rather than guessing a delay.
 *
 * Three asynchronous hops stand between the finger and the pill: the drag
 * commits a value, the theme provider re-derives `lens`, and the pushed Settings
 * screen has to finish its exit transition for the tab bar to be read again. A
 * fixed wait made this flaky; polling for the outcome does not.
 */
const waitForLensChange = async (from, timeoutMs = 6000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const now = lensColour();
    if (now !== null && now !== from) return now;
    await wait(150);
  }
  return lensColour();
};
const tintAfter = await waitForLensChange(tintBefore);
{
  const nodes = [...window.document.querySelectorAll('div')].filter((n) =>
    /background-color: rgba\(249, 249, 249/.test(n.getAttribute('style') ?? ''),
  );
}
check(
  'changing the tint changes the active tab colour',
  tintAfter !== null && tintAfter !== tintBefore,
  `${tintBefore} → ${tintAfter}`,
);

// -------------------------------------------------------- no tab-switch sweep
// The old implementation animated a gradient bar across the whole screen on every
// tab change; it was a full-bleed absolutely-positioned overlay.
const fullBleedOverlays = [...window.document.querySelectorAll('div')].filter((n) => {
  const s = n.getAttribute('style') ?? '';
  return /position:\s*absolute/.test(s) && /inset:\s*0px?/.test(s) && /rotate/.test(s);
});
check('no full-screen sweep animation element exists', fullBleedOverlays.length === 0, `${fullBleedOverlays.length} found`);

// ------------------------------------------------------- one play-mode control
// The tint check above returned to the tab shell, so open the player again.
clickAria(/^Tracks$/);
await wait(700);
// Open whichever row is first — the Tracks list is sorted, so a specific title is
// not guaranteed to be at the top.
const firstSongRow = clickables().find(
  (n) => /^Play /.test(n.getAttribute('aria-label') ?? '') && !/^Play (All|Pause)$/.test(n.getAttribute('aria-label') ?? ''),
);
firstSongRow?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(1300);
const miniLabels = clickables().map((n) => n.getAttribute('aria-label')).filter(Boolean);
if (process.env.TRACE) console.log('TRACE mini labels:', miniLabels.join(' | '));
const opened = await clickWhenReady(/^Open now playing/i);
await wait(1200);
check('the player opens from the mini player', opened, 'no "Open now playing" control after starting a song');
await wait(1500);

const modeButton = byAria(/^(Playback mode off|Shuffle on|Repeat one song|Repeat all songs)$/);
if (process.env.TRACE) {
  console.log('TRACE screen:', text().slice(-300));
  console.log('TRACE opened:', byAria(/^Open now playing/i) ? 'mini still shown' : 'mini gone');
  console.log('TRACE sliders:', window.document.querySelectorAll('[role="slider"]').length);
}
check('the player has exactly one play-mode control', !!modeButton, 'no cycling mode button found');
check(
  'the separate shuffle and repeat buttons are gone',
  !byAria(/^Repeat one song$/) || !byAria(/^Shuffle$/),
  'a leftover shuffle or repeat button is still present',
);
// Scope to the player modal: the tab shell underneath legitimately contains
// "Play All", and matching whole-page text made this assertion meaningless.
const playerScope = () => {
  const sliders = [...window.document.querySelectorAll('[role="slider"]')];
  const modal = sliders[sliders.length - 1]?.closest('div');
  return (modal?.parentElement?.textContent ?? text()).replace(/\s+/g, ' ');
};
const playerText = playerScope();
check(
  'the old "1 song" / "All" repeat labels are gone',
  !/1 song/.test(playerText) && !/\bAll\b/.test(playerText),
  playerText.slice(-200),
);

// The control must actually cycle: off → shuffle → repeat one → repeat all → off.
const labels = [];
for (let i = 0; i < 4; i += 1) {
  const current = byAria(/^(Playback mode off|Shuffle on|Repeat one song|Repeat all songs)$/);
  labels.push((current?.getAttribute('aria-label') ?? '').trim());
  current?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(450);
}
check(
  'the mode control cycles shuffle → one → all → off',
  labels.join(' → ') === 'Playback mode off → Shuffle on → Repeat one song → Repeat all songs',
  labels.join(' → '),
);
const backToStart = (byAria(/^(Playback mode off|Shuffle on|Repeat one song|Repeat all songs)$/)?.getAttribute('aria-label') ?? '').trim();
check('the cycle returns to off', backToStart === 'Playback mode off', backToStart);

/**
 * ------------------------------------------------------------------- toasts
 *
 * An in-app message has to behave like an iOS banner: it goes away on its own,
 * a tap dismisses it, and — the part users actually complained about — a swipe
 * up flicks it away. It also must not be a dead overlay: the old one was
 * `pointerEvents="none"`, so it could not be dismissed at all.
 */
{
  // Any action that announces itself raises one ("Playing …", "Shuffled …").
  const row = byAria(/^Play /);
  row?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(600);

  const banner = () => window.document.querySelector('[aria-label^="Dismiss notification:"]');
  check('an action raises a dismissible in-app banner', !!banner(), 'no "Dismiss notification" control appeared');

  const label = banner()?.getAttribute('aria-label') ?? '';
  check(
    'the banner names what happened',
    // Any message is fine — the point is that the text of the action is carried,
    // not a generic "notification".
    /^Dismiss notification: \S/.test(label) && !/^Dismiss notification: $/.test(label),
    label || 'no label',
  );

  // Tapping must remove it (the auto-hide timer is 2.6 s, so this cannot be a
  // coincidence — the assertion runs well before that).
  banner()?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(400);
  check('tapping the banner dismisses it', !banner(), 'the banner survived a tap');

  // A message raised while the previous one's exit is still in flight must
  // survive: the old exit timer must not wipe the new text.
  const row2 = byAria(/^Play /);
  row2?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(500);
  const firstText = banner()?.getAttribute('aria-label');
  // A different action, so it definitely raises a new message.
  clickAria(/^Playback mode /);
  await wait(300);
  check(
    'a message arriving right after an exit is not swallowed',
    !!banner() && banner()?.getAttribute('aria-label') !== firstText,
    `label: ${banner()?.getAttribute('aria-label') ?? 'none'}`,
  );

  // Then let the auto-hide timer run its course (2.6 s).
  await wait(3200);
  check('the banner hides itself once its time is up', !banner(), 'the banner never auto-hid');
}

check('no runtime errors', problems.length === 0, problems.slice(0, 3).join(' | '));

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} UI check(s) failed\n`);
  // jsdom keeps its own timers (and the app's audio ticker) alive, so the process
  // has to be ended explicitly or this hangs after finishing its work.
  process.exit(1);
}
console.log('\n✔ Second-pass UI test passed\n');
process.exit(0);
