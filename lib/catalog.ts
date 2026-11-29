import type { Playlist, Song } from './types';

const img = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=960&q=70`;

const ART = {
  neon: img('photo-1531746020798-e6953c6e8e04'),
  red: img('photo-1493225457124-a3eb161ffa5f'),
  dj: img('photo-1571330735066-03aaa9429d89'),
  crowd: img('photo-1429962714451-bb934ecdc4ec'),
  fest: img('photo-1459749411177-04de5d5f4a0e'),
  singer: img('photo-1501612780327-45045538702b'),
  stage: img('photo-1470225620780-dba8ba36b745'),
  lights: img('photo-1514525253161-7a46d19cd819'),
  drums: img('photo-1514320291840-2e0a9bf2a9ae'),
  vinyl: img('photo-1487180144351-b8472da7d491'),
  guitar: img('photo-1510915361894-db8b60106cb1'),
  jazz: img('photo-1415201364774-f6f0bb35f28f'),
  live: img('photo-1470229722913-7c0e2dbbafd3'),
  sun: img('photo-1506157786151-b8491531f063'),
  hands: img('photo-1501386761578-eac5c94b800a'),
  abstract: img('photo-1550684848-fac1c5b4e853'),
  gradient: img('photo-1579546929518-9e396f3cc809'),
  fluid: img('photo-1557672172-298e090bd0f1'),
  mesh: img('photo-1618005182384-a83a8bd57fbe'),
  mic: img('photo-1511379938547-c1f69419868d'),
  studio: img('photo-1598488035139-bdbb2231ce04'),
  portrait: img('photo-1529626455594-4ff0802cfb7e'),
  club: img('photo-1516450360452-9312f5e86fc7'),
  night: img('photo-1464375117522-1311d6a5b81f'),
  decks: img('photo-1508700115892-45ecd05ae2ad'),
  voice: img('photo-1496293455970-f8581aae0e3b'),
  dark: img('photo-1483412033650-1015ddeb83d1'),
  blue: img('photo-1468164016595-6108e4c60c8b'),
  warm: img('photo-1498038432885-c6f3f1b912ee'),
} as const;

type ArtKey = keyof typeof ART;

function song(
  id: string,
  title: string,
  artist: string,
  album: string,
  albumId: string,
  duration: number,
  art: ArtKey,
  fallback: string,
  genre: string,
  year: number,
  origin: 'local' | 'online',
  folder?: string,
  wave?: 1 | 2,
  mood?: 'neon',
  explicit?: boolean,
): Song {
  return {
    id,
    title,
    artist,
    album,
    albumId,
    duration,
    artwork: ART[art],
    fallback,
    genre,
    year,
    origin,
    folder,
    wave,
    mood,
    explicit,
  };
}

/**
 * The online/demo catalogue is gone: Anomono is a local-music player, so a tab
 * of streamable demo content was removed along with the "Online Music" tab.
 * Kept as an empty export only because `PlayerApi.online` is part of the public
 * shape screens may read.
 */
export const ONLINE_SONGS: Song[] = [];

export function getSong(_id: string): Song | undefined {
  return undefined;
}

export function folderLabel(id?: string) {
  if (!id || id === 'imported') return 'On this iPhone';
  return id;
}

export const OUTPUTS: { id: 'iphone' | 'airpods' | 'homepod' | 'carplay' | 'bluetooth'; name: string; icon: string }[] = [
  { id: 'iphone', name: 'iPhone', icon: 'phone-portrait-outline' },
  { id: 'airpods', name: 'AirPods Pro', icon: 'headset-outline' },
  { id: 'homepod', name: 'HomePod', icon: 'home-outline' },
  { id: 'carplay', name: 'CarPlay', icon: 'car-sport-outline' },
  { id: 'bluetooth', name: 'Bluetooth Speaker', icon: 'bluetooth' },
];

export const BUILT_IN: Playlist[] = [
  { id: 'smart-fav', name: 'Favourites', description: "Songs you've loved", songIds: [], kind: 'smart', artwork: ART.portrait },
  { id: 'smart-recent', name: 'Recently Played', description: 'Picked up where you left off', songIds: [], kind: 'smart', artwork: ART.red },
  { id: 'smart-played', name: 'Most Played', description: 'On repeat', songIds: [], kind: 'smart', artwork: ART.stage },
];

export function lyricsFor(song: Song) {
  const name = song.artist.split(',')[0];
  const lines = [
    `Lights down low on ${song.title}`,
    `${name} waiting in the corner of the room`,
    'Hold the note until the city answers',
    'We don\'t skip the quiet part',
    'Every window keeps a little of this',
    'Stay for the last bar, then the dark',
    `${song.album} fading, but the feeling stays`,
    'And the song keeps walking home',
  ];
  const step = song.duration / lines.length;
  return lines.map((line, i) => ({ t: i * step, line }));
}

export function playlistArt(p: Playlist) {
  if (p.artwork) return p.artwork;
  const first = p.songIds.map(getSong).find(Boolean);
  return first?.artwork ?? ART.abstract;
}

export const GENRES = ['All', 'Pop', 'Alt', 'Electronic', 'R&B', 'Indie', 'Rock', 'Ambient', 'Folk'];
