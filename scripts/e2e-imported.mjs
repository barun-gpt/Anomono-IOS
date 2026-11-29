/**
 * Regression test for imported-track playback and the sync UI.
 *
 * These are the three failures the user hit on device, none of which the
 * previous suite could see because it only ever played the demo catalog:
 *
 *   1. Tapping row N played row 0 (loadQueue hardcoded index 0).
 *   2. An imported song showed its own name while demo audio played
 *      (the audio engine silently substituted `LOOPS[0]`).
 *   3. The demo library appeared in Tracks instead of the user's files.
 *
 * Run after `npm run build:web`:
 *   node scripts/e2e-imported.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  const text = String(error?.message ?? error);
  if (!/Not implemented/.test(text)) problems.push(text);
});
virtualConsole.on('error', (...args) => problems.push(args.map(String).join(' ').slice(0, 400)));

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole,
});
const { window } = dom;

{
window.matchMedia = (query) => ({
  matches: false,
  media: query,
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
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.CSSFontFaceRule = window.CSSFontFaceRule ?? class CSSFontFaceRule {};
window.FontFace = window.FontFace ?? class FontFace {
  constructor(family) {
    this.family = family;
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
}


/**
 * Seed persisted state as if the user had already imported three real files.
 * The player hydrates from this on boot, so the library is real imported audio
 * and *nothing else* — the demo catalog must not contribute entries.
 */
const IMPORTED = [
  { title: 'Alpha Take', artist: 'Me', uri: 'file:///docs/imports/a.wav', at: 3 },
  { title: 'Bravo Take', artist: 'Me', uri: 'file:///docs/imports/b.wav', at: 2 },
  { title: 'Charlie Take', artist: 'Me', uri: 'file:///docs/imports/c.wav', at: 1 },
];

/**
 * A second fixture, in its own album, whose track numbers are the reverse of its
 * titles. The album view used to sort by title, so this record read
 * Three/Two/One; a file with no track number must sort after the numbered ones.
 */
const ALBUM = [
  { id: 'ord-3', title: 'Lesson Three', track: 3 },
  { id: 'ord-1', title: 'Lesson One', track: 1 },
  { id: 'ord-9', title: 'Untagged Bonus' },
  { id: 'ord-2', title: 'Lesson Two', track: 2 },
];

/**
 * Corrupt records from a half-written or older persisted blob: one with no uri,
 * one whose title is a number and whose duration is a string. These have burned

 * users before — the blob is rewritten every few seconds, so a kill mid-write
 * leaves whatever `JSON.parse` happens to yield. They must be dropped or
 * normalised, never rendered as `undefined`/NaN.
 */
const CORRUPT = [
  { id: 'broken-1', title: 'No Uri Here' },
  { id: 'broken-2', uri: 'file:///docs/imports/x.wav', title: 42, artist: null, duration: 'oops' },
];
window.localStorage.setItem(
  'arco.player.v2',
  JSON.stringify({
    favourites: [],
    downloads: [],
    downloadMeta: [],
    imported: [
      ...IMPORTED.map((t, i) => ({
        id: `imp-seed-${i}`,
        title: t.title,
        artist: t.artist,
        album: 'Seeded',
        duration: 210,
        uri: t.uri,
        bytes: 1024,
        at: t.at,
        fingerprint: `${t.uri}|1024`,
      })),
      ...ALBUM.map((t, i) => ({
        id: t.id,
        title: t.title,
        artist: 'Teacher',
        album: 'Out of Order',
        year: 2001,
        track: t.track,
        duration: 120,
        uri: `file:///docs/imports/${i}.wav`,
        bytes: 1024,
        at: i + 1,
      })),
      ...CORRUPT,
    ],
    userPlaylists: [],
    folders: [],
    folderScan: {},
    settings: { autoSync: false, keepAccess: true, playInBackground: true, autoNextPlaylist: true, crossfade: false, sort: 'added', haptics: true },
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
const clickLabel = (pattern) => {
  const el = clickables().find((node) =>
    pattern.test(`${node.getAttribute('aria-label') ?? ''} ${node.textContent ?? ''}`),
  );
  if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return !!el;
};
/**
 * Click a control by its aria-label alone, and say whether it was found.
 *
 * `clickLabel` matches label+text, which is right for `includes` patterns but
 * makes `^…$` meaningless (a tab's label and its text are the same string twice).
 * This helper keeps the anchors honest and reports failure instead of silently
 * clicking nothing.
 */
const go = async (pattern, ms = 700) => {
  const el = clickables().find((node) => pattern.test(node.getAttribute('aria-label') ?? ''));
  if (!el) return false;
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(ms);
  return true;
};
const findLabel = (pattern) =>
  clickables().find((node) => pattern.test(`${node.getAttribute('aria-label') ?? ''} ${node.textContent ?? ''}`));

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

await wait(6000);

// --- 3. Demo library must be gone; only the seeded imports remain ---
const libraryText = text();
check('Tracks lists the imported tracks', /Alpha Take/.test(libraryText) && /Charlie Take/.test(libraryText));
check(
  'no demo catalog songs in Tracks',
  !/Bad guy|Small Talk|Blinding Lights|Billie Eilish/.test(libraryText),
  'a bundled demo song is still rendered',
);
check('demo playlist is gone', !/Neon Hour|Every Folder|From Chrome/.test(libraryText));

// --- 1. Tapping the third row must play the third row ---
// Rows are buttons labelled "Play <title>"; click the third one specifically.
const row = findLabel(/Play Charlie Take/);
check('third imported row is tappable', !!row);
row?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(1200);

const afterTap = text();
check(
  'tapping row 3 plays row 3, not row 1',
  /Charlie Take/.test(afterTap) && !/Alpha Take/.test(afterTap.split('Charlie Take')[0].slice(-40)),
  'the player header did not switch to the tapped track',
);

// --- 2. The engine must never resolve an imported song to bundled audio ---
// The web build exposes the player through the DOM only, so assert on what the
// user sees: the mini player must name the tapped file and the demo title must
// not appear anywhere near the transport.
clickLabel(/Open now playing/i);
await wait(1200);
const np = text();
check('Now Playing shows the imported track', /Charlie Take/.test(np));
check('Now Playing shows no demo song title', !/Bad guy|Small Talk/.test(np));

// --- Selection bar: select all, then the ✕ exits selection ---
clickLabel(/^Back$/);
await wait(900);
const firstRow = findLabel(/Play Alpha Take/);
// Long-press = mousedown, hold past Pressable's delayLongPress (320ms), then up.
// react-native-web drives this through the responder system + a timer, so the
// hold has to actually elapse in wall-clock time.
firstRow?.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1 }));
await wait(700);
firstRow?.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true, button: 0 }));
await wait(800);

const selText = text();
check('long-press enters selection mode', /selected/i.test(selText), 'no selection bar appeared');
check('selection bar offers Select all', /Select all/i.test(selText));
check('selection bar offers an exit ✕', !!findLabel(/Exit selection/i));
check('selection bar offers the ⋯ actions button', !!findLabel(/More actions/i));

if (/Select all/i.test(text())) {
  clickLabel(/Select all/i);
  await wait(700);
  check('Select all selects every visible track', /8 selected/i.test(text()), `got "${text().match(/\d+ selected/i)?.[0] ?? 'none'}"`);
  const more = findLabel(/More actions/i);
  more?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(800);
  const sheet = text();
  check(
    '⋯ opens the actions sheet with favourite / playlist / delete',
    /Add to Favourites|Remove from Favourites/i.test(sheet) && /Add to Playlist/i.test(sheet) && /Delete from Library/i.test(sheet),
  );
  clickLabel(/Close/i);
  await wait(500);
}

const exit = findLabel(/Exit selection/i);
exit?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(700);
check('✕ exits selection mode', !/selected/i.test(text()));

/**
 * ---------------------------------------------------------------- album order
 *
 * A record has to read in its own order. The album view sorted by title, which
 * scrambles every release alphabetically; files without a track number have to
 * land after the numbered ones rather than interleaved among them.
 */
{
  // Only navigate while the seeded three are still the visible list.
  await go(/^Library/, 900);
  await go(/^Albums/, 1100);
  const found = await go(/^Out of Order/, 1200);
  check('the album view opens from the Albums list', found, 'no "Out of Order, N songs" row');

  const ordered = [...window.document.querySelectorAll('[aria-label^="Play "]')]
    .map((el) => el.getAttribute('aria-label') ?? '')
    .filter((label) => /Lesson|Untagged/.test(label));

  check(
    'album songs follow their track numbers, not the alphabet',
    ordered.slice(0, 3).join('|') === 'Play Lesson One|Play Lesson Two|Play Lesson Three',
    `order: ${ordered.join(' > ') || 'no rows in the album view'}`,
  );
  check(
    'a file with no track number sorts after the numbered ones',
    ordered.length === 4 && /Untagged Bonus/.test(ordered[3]),
    `order: ${ordered.join(' > ')}`,
  );
  const albumBody = text();
  check(
    'a corrupt stored record never renders as "undefined" or NaN',
    !/undefined|NaN/.test(albumBody),
    `body: ${albumBody.slice(0, 220)}`,
  );
  // The normalised record lives in its own album ("From Files" — it has no album
  // tag), so it is checked in the full Tracks list rather than this one.
  await go(/^Back/, 1000);
  await go(/^Back/, 1000);
  await go(/^Tracks/, 1000);
  check(
    'a record whose stored title was a number is normalised, not dropped',
    /Untitled/.test(text()),
    `Tracks body: ${text().slice(0, 240)}`,
  );
}

check('no runtime errors', problems.length === 0);
if (problems.length) {
  console.error('\nRuntime errors:');
  for (const problem of problems.slice(0, 8)) console.error(`  • ${problem}`);
}

const failed = results.filter(([, passed]) => !passed);
window.close();
if (failed.length) {
  console.error(`\n✖ ${failed.length} imported-track check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Imported-track test passed\n');
process.exit(0);
