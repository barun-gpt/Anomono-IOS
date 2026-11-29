import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import type { ThemeId } from './types';

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  bg: string;
  bgElevated: string;
  text: string;
  textDim: string;
  textMute: string;
  accent: string;
  accentText: string;
  accent2: string;
  glass: string;
  glassBorder: string;
  /** Backdrop blur radius (px) for frosted surfaces; user-tunable in Settings. */
  glassBlur: number;
  sheen: string;
  lens: string;
  divider: string;
  playerButton: string;
  playerIcon: string;
  track: string;
  fill: string;
  card: string;
  glow: boolean;
  danger: string;
  ok: string;
}

/** Authoring default; `ThemeProvider` replaces it with the user's preference. */
const GLASS_BLUR = 22;

const light: Theme = {
  id: 'light',
  name: 'Light',
  dark: false,
  bg: '#F5F5F7',
  bgElevated: '#FFFFFF',
  text: '#1A1A1A',
  textDim: '#3A3A3C',
  textMute: '#8E8E93',
  accent: '#111111',
  accentText: '#FFFFFF',
  accent2: '#C7C7CC',
  glass: 'rgba(255,255,255,0.62)',
  glassBorder: 'rgba(255,255,255,0.85)',
  glassBlur: GLASS_BLUR,
  sheen: 'rgba(255,255,255,0.75)',
  lens: 'rgba(255,255,255,0.94)',
  divider: 'rgba(0,0,0,0.06)',
  playerButton: '#111111',
  playerIcon: '#FFFFFF',
  track: 'rgba(0,0,0,0.14)',
  fill: '#111111',
  card: '#FFFFFF',
  glow: false,
  danger: '#E5484D',
  ok: '#1F8A4C',
};

const dark: Theme = {
  id: 'dark',
  name: 'Dark',
  dark: true,
  bg: '#0C0C0E',
  bgElevated: '#1C1C1E',
  text: '#F5F5F7',
  textDim: '#E5E5EA',
  textMute: '#8E8E93',
  accent: '#FFFFFF',
  accentText: '#111111',
  accent2: '#636366',
  glass: 'rgba(28,28,30,0.55)',
  glassBorder: 'rgba(255,255,255,0.14)',
  glassBlur: GLASS_BLUR,
  sheen: 'rgba(255,255,255,0.18)',
  lens: 'rgba(255,255,255,0.14)',
  divider: 'rgba(255,255,255,0.08)',
  playerButton: '#FFFFFF',
  playerIcon: '#111111',
  track: 'rgba(255,255,255,0.18)',
  fill: '#FFFFFF',
  card: '#161618',
  glow: false,
  danger: '#FF6B6B',
  ok: '#3DDC97',
};

export const THEMES: Record<Exclude<ThemeId, 'auto'>, Theme> = {
  light,
  dark,
  neon: {
    id: 'neon',
    name: 'Neon',
    dark: true,
    bg: '#07060F',
    bgElevated: '#141226',
    text: '#F6F3FF',
    textDim: '#DDD6FF',
    textMute: '#8E86AE',
    accent: '#D6FF3C',
    accentText: '#141608',
    accent2: '#FF3D8A',
    glass: 'rgba(18,14,36,0.55)',
    glassBorder: 'rgba(214,255,60,0.38)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(214,255,60,0.2)',
    lens: 'rgba(214,255,60,0.16)',
    divider: 'rgba(214,255,60,0.12)',
    playerButton: '#D6FF3C',
    playerIcon: '#141608',
    track: 'rgba(214,255,60,0.22)',
    fill: '#D6FF3C',
    card: '#12101E',
    glow: true,
    danger: '#FF4D8D',
    ok: '#D6FF3C',
  },
  summer: {
    id: 'summer',
    name: 'Summer',
    dark: false,
    bg: '#FFF6EE',
    bgElevated: '#FFFFFF',
    text: '#2B1810',
    textDim: '#5C3B2E',
    textMute: '#B08A78',
    accent: '#FF5A36',
    accentText: '#FFFFFF',
    accent2: '#FFC14D',
    glass: 'rgba(255,255,255,0.62)',
    glassBorder: 'rgba(255,90,54,0.2)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(255,255,255,0.8)',
    lens: '#FFFFFF',
    divider: 'rgba(255,90,54,0.1)',
    playerButton: '#FF5A36',
    playerIcon: '#FFFFFF',
    track: 'rgba(255,90,54,0.18)',
    fill: '#FF5A36',
    card: '#FFFFFF',
    glow: false,
    danger: '#E5484D',
    ok: '#E07A1A',
  },
  autumn: {
    id: 'autumn',
    name: 'Autumn',
    dark: false,
    bg: '#F6EDE3',
    bgElevated: '#FFF9F3',
    text: '#3A2416',
    textDim: '#6A4632',
    textMute: '#A88870',
    accent: '#C4501A',
    accentText: '#FFF8F3',
    accent2: '#E0A15A',
    glass: 'rgba(255,248,240,0.68)',
    glassBorder: 'rgba(196,80,26,0.18)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(255,255,255,0.7)',
    lens: '#FFF9F3',
    divider: 'rgba(196,80,26,0.1)',
    playerButton: '#C4501A',
    playerIcon: '#FFF8F3',
    track: 'rgba(196,80,26,0.18)',
    fill: '#C4501A',
    card: '#FFF9F3',
    glow: false,
    danger: '#C4501A',
    ok: '#7A8F3A',
  },
  winter: {
    id: 'winter',
    name: 'Winter',
    dark: false,
    bg: '#EEF3F7',
    bgElevated: '#FFFFFF',
    text: '#1B2833',
    textDim: '#3E5566',
    textMute: '#8AA0B2',
    accent: '#3E7EA6',
    accentText: '#FFFFFF',
    accent2: '#B9D4E6',
    glass: 'rgba(255,255,255,0.66)',
    glassBorder: 'rgba(62,126,166,0.2)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(255,255,255,0.85)',
    lens: '#FFFFFF',
    divider: 'rgba(62,126,166,0.1)',
    playerButton: '#1B2833',
    playerIcon: '#FFFFFF',
    track: 'rgba(62,126,166,0.2)',
    fill: '#3E7EA6',
    card: '#FFFFFF',
    glow: false,
    danger: '#C45050',
    ok: '#3E7EA6',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    dark: true,
    bg: '#070B16',
    bgElevated: '#12182A',
    text: '#E8EEFF',
    textDim: '#C5D0F5',
    textMute: '#7E8AAD',
    accent: '#8BA4FF',
    accentText: '#0B1020',
    accent2: '#C4B5FD',
    glass: 'rgba(14,20,40,0.6)',
    glassBorder: 'rgba(139,164,255,0.32)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(139,164,255,0.2)',
    lens: 'rgba(139,164,255,0.16)',
    divider: 'rgba(139,164,255,0.12)',
    playerButton: '#8BA4FF',
    playerIcon: '#0B1020',
    track: 'rgba(139,164,255,0.22)',
    fill: '#8BA4FF',
    card: '#101628',
    glow: true,
    danger: '#FF8B9A',
    ok: '#8BA4FF',
  },
  sakura: {
    id: 'sakura',
    name: 'Sakura',
    dark: false,
    bg: '#FFF5F7',
    bgElevated: '#FFFFFF',
    text: '#2C1520',
    textDim: '#6E3148',
    textMute: '#C48A9C',
    accent: '#E23E6B',
    accentText: '#FFFFFF',
    accent2: '#FFB3C7',
    glass: 'rgba(255,255,255,0.66)',
    glassBorder: 'rgba(226,62,107,0.18)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(255,255,255,0.8)',
    lens: '#FFFFFF',
    divider: 'rgba(226,62,107,0.1)',
    playerButton: '#E23E6B',
    playerIcon: '#FFFFFF',
    track: 'rgba(226,62,107,0.18)',
    fill: '#E23E6B',
    card: '#FFFFFF',
    glow: false,
    danger: '#E23E6B',
    ok: '#C45B7A',
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    dark: true,
    bg: '#0C1410',
    bgElevated: '#15201A',
    text: '#E7F6EC',
    textDim: '#C6E6D2',
    textMute: '#7E9E8C',
    accent: '#8EE7A8',
    accentText: '#0C1410',
    accent2: '#1F6B45',
    glass: 'rgba(16,28,22,0.6)',
    glassBorder: 'rgba(142,231,168,0.3)',
    glassBlur: GLASS_BLUR,
    sheen: 'rgba(142,231,168,0.16)',
    lens: 'rgba(142,231,168,0.14)',
    divider: 'rgba(142,231,168,0.12)',
    playerButton: '#8EE7A8',
    playerIcon: '#0C1410',
    track: 'rgba(142,231,168,0.22)',
    fill: '#8EE7A8',
    card: '#121C17',
    glow: true,
    danger: '#FF8A7A',
    ok: '#8EE7A8',
  },
};

export const THEME_META: { id: ThemeId; name: string; hint: string }[] = [
  { id: 'light', name: 'Light', hint: 'Gallery white' },
  { id: 'dark', name: 'Dark', hint: 'OLED black' },
  { id: 'auto', name: 'Auto', hint: 'Follows iPhone' },
  { id: 'neon', name: 'Neon', hint: 'Acid night' },
  { id: 'summer', name: 'Summer', hint: 'Coral and sun' },
  { id: 'autumn', name: 'Autumn', hint: 'Rust and parchment' },
  { id: 'winter', name: 'Winter', hint: 'Ice and silver' },
  { id: 'midnight', name: 'Midnight', hint: 'Indigo glow' },
  { id: 'sakura', name: 'Sakura', hint: 'Blush and rose' },
  { id: 'forest', name: 'Forest', hint: 'Deep green' },
];

/** Ordered theme ids for pickers (kept beside THEME_META so they cannot drift). */
export const THEMES_LIST: ThemeId[] = THEME_META.map((m) => m.id);

const KEY = 'arco.theme.v1';
const GLASS_KEY = 'arco.glass.v1';

/**
 * User-tunable glass.
 *
 * The frosted surfaces were a fixed `rgba(…, 0.55)` plus a hardcoded blur, which
 * looked flat on bright artwork and muddy on dark. These three values feed every
 * `Glass` surface *and* the tab bar's active pill, so the whole app can be tuned
 * from Settings instead of needing a new theme for each preference.
 */
export interface GlassSettings {
  /** Opacity of the frosted fill, 0.05 (nearly clear) – 0.95 (nearly solid). */
  opacity: number;
  /** Backdrop blur radius in px, 0 (off) – 40. */
  blur: number;
  /**
   * How strongly the accent tints the active tab pill, 0 – 1.
   * 0 leaves just the frosted lens; 1 paints it in the theme accent.
   */
  tint: number;
}

export const GLASS_DEFAULTS: GlassSettings = { opacity: 0.55, blur: 22, tint: 0.14 };

interface Ctx {
  theme: Theme;
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  glass: GlassSettings;
  setGlass: (patch: Partial<GlassSettings>) => void;
  resetGlass: () => void;
  ready: boolean;
}

/**
 * `rgba(…)` at an arbitrary alpha.
 *
 * Theme colours are authored as rgba strings so they compose over artwork, which
 * means the alpha has to be rewritten rather than multiplied — there is no colour
 * library here and pulling one in for six characters is not worth it.
 */
/**
 * Parse the colour formats the themes actually use.
 *
 * Themes mix `rgba(…)` (glass, dividers) with hex (accents, text) and the
 * occasional named value. Both supported forms have to be understood by every
 * function that blends them — an earlier version only parsed `rgba()`, so tinting
 * a hex accent silently did nothing at all.
 */
export function parseColor(color: string): { r: number; g: number; b: number; a: number } | null {
  const value = color.trim();
  const rgba = value.match(/^rgba?\(([^)]+)\)$/i);
  if (rgba) {
    const [r, g, b, a] = rgba[1].split(',').map((p) => Number(p.trim()));
    if ([r, g, b].some((n) => !Number.isFinite(n))) return null;
    return { r, g, b, a: Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1 };
  }
  const hex = value.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    const h = hex[1];
    const expand = (c: string) => parseInt(c.length === 1 ? c + c : c, 16);
    if (h.length === 3 || h.length === 4) {
      return { r: expand(h[0]), g: expand(h[1]), b: expand(h[2]), a: h.length === 4 ? expand(h[3]) / 255 : 1 };
    }
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  return null;
}

export function withAlpha(color: string, alpha: number) {
  const a = Math.min(1, Math.max(0, alpha));
  const parsed = parseColor(color);
  if (!parsed) return color;
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Number(a.toFixed(3))})`;
}

const ThemeContext = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [themeId, setThemeIdState] = useState<ThemeId>('light');
  const [glass, setGlassState] = useState<GlassSettings>(GLASS_DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(GLASS_KEY)])
      .then(([raw, rawGlass]) => {
        if (!live) return;
        if (raw && (raw === 'auto' || raw in THEMES)) setThemeIdState(raw as ThemeId);
        if (rawGlass) {
          try {
            const parsed = JSON.parse(rawGlass) as Partial<GlassSettings>;
            // Clamp on read: a corrupt or hand-edited value must not produce an
            // invisible bar or a blur that melts the GPU.
            setGlassState({
              opacity: clamp01(parsed.opacity ?? GLASS_DEFAULTS.opacity, 0.05, 0.95),
              blur: Math.min(40, Math.max(0, parsed.blur ?? GLASS_DEFAULTS.blur)),
              tint: clamp01(parsed.tint ?? GLASS_DEFAULTS.tint, 0, 1),
            });
          } catch {
            // Unreadable preference: keep the defaults rather than failing to boot.
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const setGlass = (patch: Partial<GlassSettings>) => {
    setGlassState((prev) => {
      const next: GlassSettings = {
        opacity: clamp01(patch.opacity ?? prev.opacity, 0.05, 0.95),
        blur: Math.min(40, Math.max(0, patch.blur ?? prev.blur)),
        tint: clamp01(patch.tint ?? prev.tint, 0, 1),
      };
      AsyncStorage.setItem(GLASS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const resetGlass = () => setGlass(GLASS_DEFAULTS);

  const setThemeId = (id: ThemeId) => {
    setThemeIdState(id);
    AsyncStorage.setItem(KEY, id).catch(() => {});
  };

  const theme = useMemo(() => {
    const base =
      themeId === 'auto' ? (system === 'dark' ? THEMES.dark : THEMES.light) : THEMES[themeId] ?? THEMES.light;
    /**
     * Apply the glass preferences by rewriting the theme's alpha colours rather
     * than patching every call site. Everything that renders a frosted surface
     * already reads `glass` / `glassBorder` / `lens`, so one derivation keeps the
     * tab bar, sheets, pills and icon buttons in step.
     */
    return {
      ...base,
      glass: withAlpha(base.glass, glass.opacity),
      // The active tab pill: transparent glass at tint 0, solid accent at 1.
      lens: tintOver(base.lens, base.accent, glass.tint),
      glassBorder: withAlpha(base.glassBorder, Math.min(1, glass.opacity + 0.25)),
      glassBlur: glass.blur,
    };
  }, [themeId, system, glass]);

  const value = useMemo(
    () => ({ theme, themeId, setThemeId, glass, setGlass, resetGlass, ready }),
    [theme, themeId, glass, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme outside provider');
  return ctx;
}

function clamp01(v: number, min: number, max: number) {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

/**
 * Blend `tintColor` over `base` by `amount`.
 *
 * Both inputs are rgba strings and the base carries its own alpha, so the result
 * has to combine the strengths, not just swap the colour: at tint 0.3 the pill
 * should still be frosted, merely tinted.
 */
function tintOver(base: string, tintColor: string, amount: number) {
  if (amount <= 0) return base;
  const b = parseColor(base);
  const t = parseColor(tintColor);
  if (!b || !t) return base;
  const mix = (x: number, y: number) => Math.round(x * (1 - amount) + y * amount);
  const alpha = Math.min(1, b.a + amount * (1 - b.a) * 0.85);
  return `rgba(${mix(b.r, t.r)}, ${mix(b.g, t.g)}, ${mix(b.b, t.b)}, ${Number(alpha.toFixed(3))})`;
}
