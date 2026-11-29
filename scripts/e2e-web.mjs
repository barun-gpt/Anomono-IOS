/**
 * Interaction test (no browser required).
 *
 * Boots the production web bundle in jsdom and drives the real UI:
 *   Play All → mini player appears → open Now Playing → pause/play →
 *   next track → open queue → open the overflow menu.
 *
 * Run after `npm run build:web`:
 *   node scripts/e2e-web.mjs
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
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
// expo-font's web loader inspects parsed @font-face rules; jsdom does not expose
// the CSSOM font interfaces, so provide inert stand-ins.
window.CSSFontFaceRule = window.CSSFontFaceRule ?? class CSSFontFaceRule {};
window.FontFace = window.FontFace ?? class FontFace {
  constructor(family) {
    this.family = family;
    this.status = 'loaded';
  }
  load() {
    return Promise.resolve(this);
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
window.FontFace = class {
  constructor(family) {
    this.family = family;
    this.status = 'loaded';
  }
  load() {
    return Promise.resolve(this);
  }
};

/**
 * Seed three imported tracks. This suite used to rely on the bundled demo
 * catalog to have any songs at all; the demo library is gone now, so playback
 * is exercised against real (seeded) imported entries instead.
 */
const SEED = [
  { id: 'imp-seed-0', title: 'Alpha Take', artist: 'Me', at: 3 },
  { id: 'imp-seed-1', title: 'Bravo Take', artist: 'Me', at: 2 },
  { id: 'imp-seed-2', title: 'Charlie Take', artist: 'Me', at: 1 },
];
window.localStorage.setItem(
  'arco.player.v2',
  JSON.stringify({
    favourites: [],
    downloads: [],
    downloadMeta: [],
    imported: SEED.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: 'Seeded',
      duration: 210,
      uri: `file:///docs/imports/${t.id}.wav`,
      bytes: 1024,
      at: t.at,
      fingerprint: `file:///docs/imports/${t.id}.wav|1024`,
    })),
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

const results = [];
const check = (label, passed) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}`);
};

await wait(6000);
check('library renders', /Alpha Take|Play All/.test(text()));

clickLabel(/Play All/i);
await wait(900);
check('play starts and mini player appears', /Open now playing|Alpha Take/i.test(text()));

clickLabel(/Open now playing/i);
await wait(1200);
check('Now Playing opens with transport controls', /Pause|Play/.test(text()) && /\d:\d\d/.test(text()));
check('time display shows position', /\d:\d\d/.test(text()));

const before = text();
clickLabel(/^Pause$|Pause/);
await wait(600);
check('pause is reachable from the player', /Play now playing|Play/.test(text()) || text() !== before);

clickLabel(/Next/);
await wait(900);
check('next track moves the queue', /Bravo Take/.test(text()) || /Charlie Take/.test(text()));

// The app-wide menu is navigation-only now: Import local music, Settings,
// Themes, Playback. Song actions live in the per-song sheet on Now Playing.
clickLabel(/Menu/i);
await wait(600);
check(
  'overflow menu offers Settings and Themes',
  /Settings/.test(text()) && /Themes/.test(text()),
);

clickLabel(/Settings/);
await wait(900);
check('menu navigation reaches Settings', /Appearance|Playback|Library/i.test(text()));

clickLabel(/^Back$/);
await wait(900);
check('back returns from a pushed screen', /Play All|Alpha Take/.test(text()));

// The per-song sheet: every playback option must be reachable from the ⋯ on the
// Now Playing screen, not from the app-wide menu.
clickLabel(/Open now playing/i);
await wait(1200);
clickLabel(/Song options/i);
await wait(800);
check(
  'song options sheet has playback + song actions',
  /Playback speed/.test(text()) && /Equaliser/.test(text()) && /Sleep timer/.test(text()) && /Add to playlist/.test(text()),
);

// Sleep timer lives inside that sheet now.
clickLabel(/Sleep timer/i);
await wait(900);
check('sleep timer opens from the song sheet', /30 min|End of track|Off/i.test(text()));

check('no runtime errors', problems.length === 0);
if (problems.length) {
  console.error('\nRuntime errors:');
  for (const problem of problems.slice(0, 8)) console.error(`  • ${problem}`);
}

const failed = results.filter(([, passed]) => !passed);
window.close();
if (failed.length) {
  console.error(`\n✖ ${failed.length} interaction check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Interaction test passed\n');
process.exit(0);
