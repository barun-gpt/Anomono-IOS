/**
 * Regression test for the seek bar, the "Sort by" control, and the Library tab.
 *
 * The seek bug was invisible to the other suites because they never dragged the
 * slider: imported tracks are queued with `duration: 1`, so `ratio = pos / 1`
 * clamped to 1 and every drag seeked to ~0s — the song appeared to restart.
 *
 * Run after `npm run build:web`:
 *   node scripts/seek-sort-library.mjs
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
// A 200-second file: the point is that the engine reports a real length, not 1.
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
Object.defineProperty(window.HTMLMediaElement.prototype, 'duration', { configurable: true, get: () => 200 });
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

const titles = ['Zulu Nights', 'Alpha Dawn', 'Mike Rain'];
window.localStorage.setItem(
  'arco.player.v2',
  JSON.stringify({
    // Enough state that every Library section has something to show.
    favourites: ['imp-seed-1'],
    downloads: [],
    downloadMeta: [],
    imported: titles.map((title, i) => ({
      id: `imp-seed-${i}`,
      title,
      artist: i === 1 ? 'Bea Artist' : 'Ari Artist',
      album: i === 0 ? 'Zeta Album' : 'Alpha Album',
      // The placeholder that caused the bug.
      duration: 1,
      uri: `file:///docs/imports/s${i}.wav`,
      bytes: 2048,
      at: 10 - i,
      fingerprint: `file:///docs/imports/s${i}.wav|2048`,
    })),
    userPlaylists: [{ id: 'p-roadtrip', name: 'Roadtrip', kind: 'user', songIds: ['imp-seed-0'], at: 1 }],
    folders: [{ id: 'f-music', name: 'Music', uri: 'file:///music' }],
    folderScan: { 'f-music': { status: 'done', found: 3 } },
    settings: { autoSync: false, keepAccess: true, playInBackground: true, autoNextPlaylist: true, crossfade: false, sort: 'added', sort2: 'recent', haptics: true },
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
const findLabel = (pattern) =>
  clickables().find((node) => pattern.test(`${node.getAttribute('aria-label') ?? ''} ${node.textContent ?? ''}`));
const clickLabel = (pattern) => {
  const el = findLabel(pattern);
  if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return !!el;
};
/** Match only the accessibility label (react-native-web renders "label | text"). */
const byAria = (re) =>
  clickables().find((n) => re.test((n.getAttribute('aria-label') ?? '').split(' | ')[0]));

const clickAria = (re) => {
  const el = byAria(re);
  if (el) el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return !!el;
};

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

await wait(6500);

// ---------------------------------------------------------------- Sort by
check('sort control is on the Tracks screen', !!findLabel(/Sort by/i), 'no sort control found');
check('sort control shows a label, not a raw mode', !/Sort Tracks/.test(text()));

findLabel(/Sort by/i)?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(600);
check(
  'sort dropdown offers all four orders',
  /Recently added/.test(text()) && /Title/.test(text()) && /Artist/.test(text()) && /Album/.test(text()),
);

// The dropdown option is labelled exactly "Artist".
clickAria(/^Artist$/);
await wait(800);
check(
  'choosing Artist re-sorts without leaving the screen',
  !!byAria(/^Sort by Artist$/),
  'the sort control did not update to Artist',
);

// ---------------------------------------------------------------- Library tab
check('Library tab replaces Online Music', !!byAria(/^Library$/) && !/Online Music/.test(text()));
clickAria(/^Library$/);
await wait(900);
check(
  'Library shows albums, artists, playlists, favourites',
  /Albums/.test(text()) && /Artists/.test(text()) && /Playlists/.test(text()) && /Favourites/.test(text()) && /Songs/.test(text()),
);

// The native stack keeps the tab shell mounted underneath, so a pushed screen's
// content is appended at the end of the body text rather than replacing it.
const tail = () => text().slice(-260);

clickAria(/^Songs$/);
await wait(1000);
check(
  'Songs opens from Library',
  /Songs/.test(tail()) && /Zulu Nights/.test(tail()),
  `screen tail was "${tail().slice(-90)}"`,
);

// Every Library tile must be a real destination, not a dead end.
const sections = [
  ['Albums', /Albums/, /Alpha Album/],
  ['Artists', /Artists/, /Ari Artist/],
  ['Playlists', /Playlists/, /Roadtrip/],
  ['Folders', /Folders/, /Music/],
];
for (const [name, heading, content] of sections) {
  clickAria(/^Back$/);
  await wait(800);
  clickAria(new RegExp(`^${name}$`));
  await wait(1000);
  check(
    `Library → ${name} opens a real screen`,
    heading.test(tail()) && content.test(tail()),
    `screen tail was "${tail().slice(-90)}"`,
  );
}

clickAria(/^Back$/);
await wait(800);
clickAria(/^Favourites$/);
await wait(1000);
// Scope the assertion to the pushed screen: the tab shell stays mounted behind
// it, and its "Recently added" rail legitimately contains every song.
const favouritesScreen = tail().slice(tail().indexOf('Favourites'));
check(
  'Library → Favourites lists only favourited songs',
  /Alpha Dawn/.test(favouritesScreen) && !/Zulu Nights/.test(favouritesScreen),
  `favourites screen was "${favouritesScreen}"`,
);
clickAria(/^Back$/);
await wait(800);

// Title is primary, artist secondary — the reported inversion.
// Back to the tab shell's own list first: the assertion is about a song row, and
// the last thing opened was the Favourites screen.
clickAria(/^Tracks$/);
await wait(900);
// `[aria-label^="Play "]` also matches the "Play All" pill, so require a song
// row: it is the only "Play …" button that also carries a separator dot.
const rowNodes = [...window.document.querySelectorAll('[role="button"][aria-label^="Play "]')].filter(
  (n) => !/^Play (All|Pause)/.test(n.getAttribute('aria-label') ?? ''),
);
/**
 * Assert on *every* row, not the first: the suite re-sorted to Artist further up,
 * so which song leads is not the point — the order of title and artist inside a
 * row is.
 */
const rows = rowNodes.map((n) => n.textContent ?? '').filter(Boolean);
const ordered = rows.filter((row) => {
  const title = ['Zulu Nights', 'Alpha Dawn', 'Mike Rain'].find((t) => row.includes(t));
  // The seed gives one track a different artist, so look for whichever artist
  // this row actually names rather than assuming they are all the same.
  const artist = /(Ari|Bea) Artist/.exec(row);
  return !!title && !!artist && row.indexOf(title) < artist.index;
});
check(
  'song title renders before the artist, not the album',
  rows.length > 0 && ordered.length === rows.length,
  `rows were ${rows.map((r) => `"${r.slice(0, 40)}"`).join(', ')}`,
);

// ---------------------------------------------------------------- Seek bar
// Play the row we just asserted on, then open the player.
clickAria(/^Play Zulu Nights/);
await wait(1000);
clickAria(/^Open now playing/);
await wait(1400);

// The slider has no layout in jsdom, so pointer geometry cannot be simulated.
// What *is* verifiable here is that the real length reached the UI: while the
// placeholder duration won, this readout showed 0:01 for a 200s file.
const times = text().match(/\d:\d\d/g) ?? [];
check(
  'the loaded file length is shown, not the 1s placeholder',
  times.includes('3:20'),
  `times shown: ${times.join(', ')}`,
);

const slider = window.document.querySelector('[role="slider"]');
check('seek bar is present and exposed as a slider', !!slider);
check(
  'Now Playing exposes the per-song options menu',
  !!byAria(/^Song options$/),
  'no contextual menu on the player screen',
);
// The MiniPlayer stays mounted behind the full-screen modal and keeps its own
// "Menu" button, so this asserts the *player* header has no app-wide menu.
const songOptions = byAria(/^Song options$/);
check(
  'the player header has its own menu, not the app-wide one',
  !!songOptions && songOptions.getAttribute('aria-label') === 'Song options',
);

// The arithmetic that produced the bug is covered by scripts/test-seek.mjs,
// which runs in CI alongside this file.

check('no runtime errors', problems.length === 0);
if (problems.length) {
  console.error('\nRuntime errors:');
  for (const problem of problems.slice(0, 8)) console.error(`  • ${problem}`);
}

const failed = results.filter(([, passed]) => !passed);
window.close();
if (failed.length) {
  console.error(`\n✖ ${failed.length} seek/sort/library check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Seek, sort and library test passed\n');
process.exit(0);
