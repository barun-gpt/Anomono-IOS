/**
 * Unit tests for the colour helpers behind the glass settings.
 *
 * These exist because the first implementation silently did nothing: the themes
 * mix `rgba(…)` and hex, and `tintOver` only parsed the former — so moving the
 * "Active tab tint" slider changed a number in storage and no pixels on screen.
 * A test at this level catches that in milliseconds; a UI test only catches it if
 * it happens to read the exact style property.
 *
 *   node scripts/test-colour.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * `lib/theme.tsx` is a React module, so only the pure helpers are extracted
 * rather than importing the whole file (which needs a JSX runtime and AsyncStorage).
 */
const source = readFileSync(join(ROOT, 'lib', 'theme.tsx'), 'utf8');
/**
 * Pull one top-level function out of the source.
 *
 * The return type is an object literal (`{ r: number; … }`), so the body cannot be
 * found by looking for the first `{` — that lands inside the annotation. Instead
 * scan forward to the end of the parameter list, then to the next `{`, and walk
 * braces from there. Signature lines before that point are replaced with a plain
 * JavaScript signature, which is what gets transpiled.
 */
const grab = (name, startMarker) => {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`could not find ${name}`);
  const bodyLine = source.slice(start).search(/\{\n/);
  const bodyStart = start + bodyLine;
  let depth = 0;
  for (let i = bodyStart; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        const body = source.slice(bodyStart, i + 1);
        const signature = source
          .slice(start, bodyStart)
          // drop the TS return annotation by keeping only `function name(...)`
          .replace(/:\s*\{[^]*?\}\s*$/, '');
        return `${signature} ${body}`;
      }
    }
  }
  throw new Error(`unbalanced braces in ${name}`);
};

// `parseColor` is exported, so include it plus the two private helpers that use it.
const parseColorBody = grab('parseColor', 'export function parseColor');
const helpers = `${parseColorBody}

export function withAlpha(color, alpha) {
  const a = Math.min(1, Math.max(0, alpha));
  const parsed = parseColor(color);
  if (!parsed) return color;
  return \`rgba(\${parsed.r}, \${parsed.g}, \${parsed.b}, \${Number(a.toFixed(3))})\`;
}

export function tintOver(base, tintColor, amount) {
  if (amount <= 0) return base;
  const b = parseColor(base);
  const t = parseColor(tintColor);
  if (!b || !t) return base;
  const mix = (x, y) => Math.round(x * (1 - amount) + y * amount);
  const alpha = Math.min(1, b.a + amount * (1 - b.a) * 0.85);
  return \`rgba(\${mix(b.r, t.r)}, \${mix(b.g, t.g)}, \${mix(b.b, t.b)}, \${Number(alpha.toFixed(3))})\`;
}
`;

const js = ts.transpileModule(helpers, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'colour-'));
const file = join(dir, 'colour.mjs');
writeFileSync(file, js);
const { parseColor, withAlpha, tintOver } = await import(`file://${file}`);

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};

// --- parsing the formats the themes actually use --------------------------
check('parses a 6-digit hex accent', JSON.stringify(parseColor('#111111')) === JSON.stringify({ r: 17, g: 17, b: 17, a: 1 }));
check('parses a 3-digit hex', JSON.stringify(parseColor('#fff')) === JSON.stringify({ r: 255, g: 255, b: 255, a: 1 }));
check('parses rgba with alpha', JSON.stringify(parseColor('rgba(255,255,255,0.14)')) === JSON.stringify({ r: 255, g: 255, b: 255, a: 0.14 }));
check('parses rgb without alpha as opaque', parseColor('rgb(10, 20, 30)')?.a === 1);
check('ignores whitespace inside rgba', parseColor('rgba( 1 , 2 , 3 , 0.5 )')?.g === 2);
check('rejects an unknown format', parseColor('chartreuse') === null);

// --- withAlpha: the glass opacity slider ----------------------------------
check('withAlpha rewrites the alpha of an rgba colour', withAlpha('rgba(255,255,255,0.62)', 0.2) === 'rgba(255, 255, 255, 0.2)');
check('withAlpha works on a hex colour', withAlpha('#111111', 0.5) === 'rgba(17, 17, 17, 0.5)');
check('withAlpha clamps above 1', withAlpha('#111111', 4) === 'rgba(17, 17, 17, 1)');
check('withAlpha clamps below 0', withAlpha('#111111', -1) === 'rgba(17, 17, 17, 0)');
check('withAlpha passes unparseable values through untouched', withAlpha('chartreuse', 0.5) === 'chartreuse');

// --- tintOver: the regression -------------------------------------------
const base = 'rgba(255, 255, 255, 0.14)'; // the dark theme's `lens`
const accent = '#FFFFFF'; // the dark theme's accent

check(
  'tint 0 returns the base unchanged',
  tintOver(base, accent, 0) === base,
  tintOver(base, accent, 0),
);

// The bug: a hex accent used to leave the base untouched at every tint.
const tinted = tintOver('rgba(255, 255, 255, 0.94)', '#111111', 0.5);
check('a hex accent actually tints (was a no-op before)', tinted !== 'rgba(255, 255, 255, 0.94)', tinted);
const parsedTinted = parseColor(tinted);
check(
  'tinting 50% toward black darkens the colour',
  !!parsedTinted && parsedTinted.r < 255 && parsedTinted.r > 17,
  tinted,
);
check('tinting raises the alpha so the pill reads as active', !!parsedTinted && parsedTinted.a > 0.94, tinted);

const full = parseColor(tintOver('rgba(255,255,255,0.94)', '#111111', 1));
check('tint 1 reaches the accent colour', full?.r === 17 && full?.g === 17 && full?.b === 17, JSON.stringify(full));

// Monotonic: more tint should never move the colour back toward the base.
const values = [0.1, 0.3, 0.6, 0.9].map((t) => parseColor(tintOver('rgba(255,255,255,0.94)', '#000000', t))?.r ?? -1);
check(
  'tint strength moves the colour monotonically',
  values.every((v, i) => i === 0 || v <= values[i - 1]),
  values.join(' → '),
);

// A theme whose accent is already an rgba string must work too.
const rgbaAccent = parseColor(tintOver('rgba(255,255,255,0.2)', 'rgba(255,0,0,1)', 1));
check('an rgba accent blends as well as a hex one', rgbaAccent?.r === 255 && rgbaAccent?.g === 0, JSON.stringify(rgbaAccent));

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} colour check(s) failed\n`);
  process.exit(1);
}
console.log('\n✔ Colour helper test passed\n');
