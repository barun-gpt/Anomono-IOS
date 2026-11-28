import type { Song } from './types';

/**
 * Anomono ships six royalty-free, procedurally generated 15 second loops
 * (see `scripts/generate-audio.mjs`). Every demo song in the catalog is mapped
 * to one of them so that play / pause / seek / volume / lock-screen controls
 * operate on real audio instead of a simulated timer.
 */
export const LOOPS = [
  require('../assets/audio/loop-1.wav'),
  require('../assets/audio/loop-2.wav'),
  require('../assets/audio/loop-3.wav'),
  require('../assets/audio/loop-4.wav'),
  require('../assets/audio/loop-5.wav'),
  require('../assets/audio/loop-6.wav'),
] as const;

const BY_ALBUM: Record<string, number> = {
  'neon-hour': 0,
  'after-hours': 1,
  'future': 2,
  'sza': 3,
  dreamland: 4,
  stay: 2,
  harry: 2,
  browser: 5,
  para: 5,
  rush: 5,
  endless: 2,
  midnights: 1,
  guts: 5,
  m83: 4,
  mgmt: 5,
  icloud: 4,
  hozier: 3,
  chats: 3,
  memos: 3,
  ram: 4,
  received: 5,
  lorde: 1,
  presence: 4,
  recorder: 3,
  short: 2,
  fire: 2,
  unearth: 3,
  think: 1,
  jvke: 2,
  hot: 5,
  'night-service': 0,
  clear: 0,
  'high-summer': 2,
  'winter-room': 3,
  october: 3,
  radar: 0,
  low: 1,
  focus: 3,
};

function hash(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** Index into `LOOPS` for a song (stable across launches). */
export function loopIndexFor(song: Song): number {
  const byAlbum = BY_ALBUM[song.albumId];
  if (byAlbum != null) return byAlbum;
  if (song.mood === 'neon') return 0;
  return hash(song.id) % LOOPS.length;
}

export function loopSourceFor(song: Song) {
  return LOOPS[loopIndexFor(song)];
}
