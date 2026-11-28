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

interface Ctx {
  theme: Theme;
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  ready: boolean;
}

const ThemeContext = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [themeId, setThemeIdState] = useState<ThemeId>('light');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!live) return;
        if (raw && (raw === 'auto' || raw in THEMES)) setThemeIdState(raw as ThemeId);
      })
      .catch(() => {})
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const setThemeId = (id: ThemeId) => {
    setThemeIdState(id);
    AsyncStorage.setItem(KEY, id).catch(() => {});
  };

  const theme = useMemo(() => {
    if (themeId === 'auto') return system === 'dark' ? THEMES.dark : THEMES.light;
    return THEMES[themeId] ?? THEMES.light;
  }, [themeId, system]);

  const value = useMemo(() => ({ theme, themeId, setThemeId, ready }), [theme, themeId, ready]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme outside provider');
  return ctx;
}
