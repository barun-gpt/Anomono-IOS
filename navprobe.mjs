// Probe: does the overflow menu's navigation bridge get a navigator?
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
const dist = 'dist';
const jsDir = path.join(dist, '_expo/static/js/web');
const bundle = fs.readdirSync(jsDir).find((f) => f.endsWith('.js'));
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;
global.window = window; global.document = window.document;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
window.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.FontFace = window.FontFace ?? class { constructor(f){this.family=f;this.status='loaded';} load(){return Promise.resolve(this);} };
window.CSSFontFaceRule = window.CSSFontFaceRule ?? class {};
Object.defineProperty(window.document, 'fonts', { value: { load: () => Promise.resolve([{}]), addEventListener(){}, removeEventListener(){}, check: () => true, ready: Promise.resolve() }, configurable: true });
const origError = window.console.error;
window.console.error = (...a) => { const s = a.map(String).join(' '); if (/Not implemented/.test(s)) return; origError(...a); };
process.on('unhandledRejection', (e) => { console.log('UNHANDLED', e && e.message); });
window.eval(fs.readFileSync(path.join(jsDir, bundle), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(3500);
const text = () => window.document.body.textContent || '';

// open the overflow menu
const btns = [...window.document.querySelectorAll('[role="button"],[aria-label]')];
const menuBtn = btns.find((b) => (b.getAttribute('aria-label') || '').toLowerCase() === 'menu');
console.log('menu button found:', !!menuBtn);
menuBtn?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await sleep(600);
const after = text();
console.log('menu shows Equalizer:', after.includes('Equalizer'));

// now click a nav item and see whether the screen changes
const rowByText = (label) => [...window.document.querySelectorAll('[role="button"]')].find((b) => (b.textContent || '').includes(label));
const eq = rowByText('Equalizer');
console.log('equalizer row found:', !!eq);
eq?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await sleep(900);
const t2 = text();
console.log('navigated to Equalizer after menu click:', t2.includes('Responding to playback') || t2.includes('Reset curve') || /Equalizer/.test(t2.split('Tracks')[0] || ''));
console.log('sample:', t2.slice(0, 200).replace(/\s+/g, ' '));
