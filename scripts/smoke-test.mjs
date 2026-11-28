/**
 * Boot smoke test.
 *
 * Loads the production web bundle inside jsdom and asserts that the real app
 * tree mounts. This is the closest thing to running the app that works in CI
 * without a browser or a Mac: it executes React, the providers, React
 * Navigation and all mount effects, so crashes like
 *   - "A navigator can only contain 'Screen', 'Group' or 'React.Fragment'"
 *   - "Couldn't find a navigation object. Is your component inside NavigationContainer?"
 * fail loudly instead of shipping.
 *
 *   npm run build:web && npm run smoke
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const bundleDir = join(DIST, '_expo', 'static', 'js', 'web');
let bundleFile = '';
try {
  bundleFile = readdirSync(bundleDir).find((f) => f.endsWith('.js')) ?? '';
} catch {
  fail('No web build found. Run `npm run build:web` first.');
}
if (!bundleFile) fail('No web bundle found. Run `npm run build:web` first.');

const problems = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  const text = String(error?.message ?? error);
  if (/Not implemented: HTMLMediaElement|Not implemented: HTMLCanvasElement|Could not parse CSS/.test(text)) return;
  problems.push(text);
});
virtualConsole.on('error', (...args) => problems.push(args.map(String).join(' ')));

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole,
});
const { window } = dom;

// --- Environment gaps that jsdom does not implement -------------------------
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
// expo-font waits for vendored fonts via the CSS Font Loading API; jsdom has no
// font engine, so report everything as loaded.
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

window.eval(readFileSync(join(bundleDir, bundleFile), 'utf8'));

await new Promise((resolve) => setTimeout(resolve, 6000));

const text = (window.document.body.textContent ?? '').replace(/\s+/g, ' ').trim();

const checks = [
  ['app tree mounted', text.length > 50],
  ['shell rendered (splash or tabs)', /Anomono|Tracks|Online Music/i.test(text)],
  ['library screen has content', /Bad guy|Play All|All tracks/i.test(text)],
  ['no literal unicode escapes in UI text', !/u00b7|u2026|\\u00b7/.test(text)],
  ['no skeleton/debug placeholder left', !/PENDING TEST|TODO/i.test(text)],
];

let ok = true;
for (const [label, passed] of checks) {
  console.log(`${passed ? '✔' : '✖'} ${label}`);
  if (!passed) ok = false;
}

if (problems.length) {
  console.error('\nRuntime errors captured:');
  for (const problem of problems.slice(0, 10)) console.error(`  • ${problem.slice(0, 500)}`);
  ok = false;
}

if (!ok) fail('Smoke test failed');
console.log('\n✔ Smoke test passed — the bundle boots cleanly.\n');
window.close();
process.exit(0);
