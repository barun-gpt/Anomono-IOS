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

export const ONLINE_SONGS: Song[] = [
  song('o-espresso', 'Espresso', 'Sabrina Carpenter', 'Short n\' Sweet', 'short', 175, 'sun', '#1c1008', 'Pop', 2024, 'online'),
  song('o-beautiful', 'Beautiful Things', 'Benson Boone', 'Fireworks & Rollerblades', 'fire', 180, 'fest', '#1a100c', 'Pop', 2024, 'online'),
  song('o-toosweet', 'Too Sweet', 'Hozier', 'Unreal Unearth', 'unearth', 251, 'jazz', '#14140c', 'Indie', 2024, 'online'),
  song('o-greedy', 'greedy', 'Tate McRae', 'Think Later', 'think', 131, 'portrait', '#1a0c14', 'Pop', 2023, 'online', undefined, undefined, undefined, true),
  song('o-golden', 'Golden Hour', 'JVKE', 'Golden Hour', 'jvke', 209, 'blue', '#0c1420', 'Pop', 2022, 'online'),
  song('o-brightside', 'Mr. Brightside', 'The Killers', 'Hot Fuss', 'hot', 222, 'live', '#1a0c10', 'Rock', 2004, 'online'),
  song('o-neonrain', 'Neon Rain', 'Mira Vale', 'Night Service', 'night-service', 214, 'abstract', '#120818', 'Electronic', 2025, 'online', undefined, undefined, 'neon'),
  song('o-glass', 'Glass Hearts', 'Arlo James', 'Clear', 'clear', 198, 'mesh', '#10101c', 'Electronic', 2025, 'online', undefined, undefined, 'neon'),
  song('o-coral', 'Coral Line', 'June Park', 'High Summer', 'high-summer', 186, 'sun', '#1c140c', 'Pop', 2025, 'online'),
  song('o-frost', 'First Frost', 'Lena Voss', 'Winter Room', 'winter-room', 203, 'blue', '#0e1620', 'Indie', 2025, 'online'),
  song('o-amber', 'Amber Sky', 'The Lowlights', 'Late October', 'october', 221, 'warm', '#1a120c', 'Folk', 2024, 'online'),
  song('o-pulse', 'Pulse Room', 'DJ Kite', 'Radar', 'radar', 248, 'dj', '#100818', 'Electronic', 2025, 'online', undefined, undefined, 'neon'),
  song('o-slow', 'Slow Burn', 'Nova Hale', 'Low Light', 'low', 236, 'voice', '#140c10', 'R&B', 2024, 'online'),
  song('o-satellite', 'Satellite', 'Youth Choir', 'Focus Signal', 'focus', 264, 'gradient', '#10141c', 'Ambient', 2023, 'online'),
  song('o-quiet', 'Quiet Work', 'Nils Bergman', 'Focus Signal', 'focus', 312, 'fluid', '#101418', 'Ambient', 2022, 'online'),
  song('o-daylight', 'Daylight Drive', 'Summer Radio', 'High Summer', 'high-summer', 198, 'fest', '#1a140e', 'Pop', 2025, 'online'),
];

const byId = new Map<string, Song>(ONLINE_SONGS.map((s) => [s.id, s]));

export function getSong(id: string) {
  return byId.get(id);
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
  { id: 'smart-fav', name: 'Favourites', description: 'Songs you\'ve loved', songIds: [], kind: 'smart', artwork: ART.portrait },
  { id: 'smart-recent', name: 'Recently Played', description: 'Picked up where you left off', songIds: [], kind: 'smart', artwork: ART.red },
  { id: 'smart-played', name: 'Most Played', description: 'On repeat', songIds: [], kind: 'smart', artwork: ART.stage },
  { id: 'smart-downloads', name: 'Downloads', description: 'Saved on this iPhone', songIds: [], kind: 'smart', artwork: ART.vinyl },
  {
    id: 'global-chart',
    name: 'Global Chart',
    description: "What's moving online right now",
    songIds: ['o-espresso', 'o-beautiful', 'o-greedy', 'o-toosweet', 'o-golden', 'o-brightside'],
    kind: 'online',
    artwork: ART.sun,
  },
  {
    id: 'pl-winter-room',
    name: 'Winter Room',
    description: 'Quiet, cold, and close',
    songIds: ['o-frost', 'o-quiet', 'o-amber', 'o-slow', 'o-satellite'],
    kind: 'online',
    artwork: ART.blue,
  },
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
