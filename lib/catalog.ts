import type { Folder, Playlist, Song } from './types';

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

export const FOLDERS: Folder[] = [
  { id: 'music', name: 'Music', path: 'On My iPhone/Music', icon: 'musical-notes' },
  { id: 'chrome', name: 'Chrome', path: 'Chrome/Downloads', icon: 'logo-chrome' },
  { id: 'chrome-offline', name: 'Chrome Offline', path: 'Chrome/Offline pages', icon: 'logo-chrome' },
  { id: 'downloads', name: 'Downloads', path: 'On My iPhone/Downloads', icon: 'download-outline' },
  { id: 'files', name: 'Files', path: 'Files/iCloud Drive/Audio', icon: 'folder-outline' },
  { id: 'whatsapp', name: 'WhatsApp', path: 'WhatsApp/Media/WhatsApp Audio', icon: 'logo-whatsapp' },
  { id: 'memos', name: 'Voice Memos', path: 'Voice Memos', icon: 'mic-outline' },
  { id: 'bluetooth', name: 'Bluetooth', path: 'Bluetooth Received', icon: 'bluetooth' },
  { id: 'telegram', name: 'Telegram', path: 'Telegram/Audio', icon: 'paper-plane-outline' },
  { id: 'recorder', name: 'Recorder', path: 'Recorder', icon: 'radio-outline' },
];

export const LOCAL_SONGS: Song[] = [
  song('s-badguy', 'Bad guy', 'Billie Eilish, Justin Bieber', 'Neon Hour', 'neon-hour', 269, 'neon', '#140810', 'Alt', 2019, 'local', 'music', 1, 'neon', true),
  song('s-smalltalk', 'Small Talk', 'Kodaline', 'Neon Hour', 'neon-hour', 269, 'neon', '#140810', 'Alt', 2019, 'local', 'music', 1, 'neon'),
  song('s-boyfriend', 'Boyfriend', 'Justin Bieber', 'Neon Hour', 'neon-hour', 208, 'neon', '#140810', 'Pop', 2019, 'local', 'music', 1, 'neon'),
  song('s-omg', 'OMG', 'Usher', 'Neon Hour', 'neon-hour', 217, 'neon', '#140810', 'R&B', 2019, 'local', 'music', 1, 'neon'),
  song('s-letsus', 'Lets Us Love', 'Arlo James', 'Neon Hour', 'neon-hour', 182, 'neon', '#140810', 'Pop', 2019, 'local', 'music', 1, 'neon'),
  song('s-july', 'July', 'Noah Cyrus', 'Neon Hour', 'neon-hour', 222, 'neon', '#140810', 'Pop', 2019, 'local', 'music', 1, 'neon'),
  song('s-afterhours', 'After Hours', 'The Weeknd', 'After Hours', 'after-hours', 361, 'red', '#1a0a0c', 'R&B', 2020, 'local', 'music', 1),
  song('s-blinding', 'Blinding Lights', 'The Weeknd', 'After Hours', 'after-hours', 200, 'red', '#1a0a0c', 'Pop', 2020, 'local', 'music', 1),
  song('s-levitating', 'Levitating', 'Dua Lipa', 'Future Nostalgia', 'future', 203, 'stage', '#1a1030', 'Pop', 2020, 'local', 'music', 1),
  song('s-gooddays', 'Good Days', 'SZA', 'Good Days', 'sza', 279, 'lights', '#101820', 'R&B', 2020, 'local', 'music', 1),
  song('s-heatwaves', 'Heat Waves', 'Glass Animals', 'Dreamland', 'dreamland', 238, 'dj', '#12081c', 'Indie', 2020, 'local', 'chrome', 1),
  song('s-stay', 'Stay', 'The Kid LAROI, Justin Bieber', 'Stay', 'stay', 141, 'crowd', '#101018', 'Pop', 2021, 'local', 'chrome', 1),
  song('s-asitwas', 'As It Was', 'Harry Styles', 'Harry\'s House', 'harry', 167, 'singer', '#1a1210', 'Pop', 2022, 'local', 'chrome', 1),
  song('s-tab', 'Tab Audio', 'Chrome Session', 'Browser Finds', 'browser', 154, 'abstract', '#160818', 'Electronic', 2024, 'local', 'chrome', 2),
  song('s-yellow', 'Yellow', 'Coldplay', 'Parachutes', 'para', 269, 'sun', '#1a1408', 'Rock', 2000, 'local', 'chrome-offline', 1),
  song('s-clocks', 'Clocks', 'Coldplay', 'A Rush of Blood to the Head', 'rush', 307, 'live', '#10141c', 'Rock', 2002, 'local', 'chrome-offline', 2),
  song('s-flowers', 'Flowers', 'Miley Cyrus', 'Endless Summer Vacation', 'endless', 200, 'fest', '#1c100c', 'Pop', 2023, 'local', 'downloads', 1),
  song('s-antihero', 'Anti-Hero', 'Taylor Swift', 'Midnights', 'midnights', 201, 'portrait', '#1a1020', 'Pop', 2022, 'local', 'downloads', 1, undefined, true),
  song('s-vampire', 'vampires', 'Olivia Rodrigo', 'GUTS', 'guts', 219, 'voice', '#1a0c14', 'Pop', 2023, 'local', 'downloads', 2, undefined, true),
  song('s-midnightcity', 'Midnight City', 'M83', 'Hurry Up, We\'re Dreaming', 'm83', 244, 'club', '#0c1020', 'Electronic', 2011, 'local', 'files', 1),
  song('s-electric', 'Electric Feel', 'MGMT', 'Oracular Spectacular', 'mgmt', 229, 'vinyl', '#14100c', 'Indie', 2007, 'local', 'files', 1),
  song('s-nightdrive', 'Night Drive', 'Local Files', 'iCloud Audio', 'icloud', 201, 'night', '#101018', 'Electronic', 2024, 'local', 'files', 2),
  song('s-someonenew', 'Someone New', 'Hozier', 'Hozier', 'hozier', 224, 'jazz', '#14140c', 'Indie', 2014, 'local', 'whatsapp', 1),
  song('s-forwarded', 'Forwarded Voice', 'WhatsApp Audio', 'Chats', 'chats', 78, 'mic', '#141414', 'Voice', 2025, 'local', 'whatsapp', 2),
  song('s-hallway', 'Hallway Idea', 'Voice Memo', 'Voice Memos', 'memos', 47, 'studio', '#121212', 'Voice', 2026, 'local', 'memos', 1),
  song('s-chorus', 'Chorus Sketch', 'Voice Memo', 'Voice Memos', 'memos', 62, 'mic', '#121212', 'Voice', 2026, 'local', 'memos', 1),
  song('s-getlucky', 'Get Lucky', 'Daft Punk', 'Random Access Memories', 'ram', 369, 'decks', '#14100c', 'Electronic', 2013, 'local', 'bluetooth', 1),
  song('s-highway', 'Highway Tape', 'Bluetooth Drop', 'Received', 'received', 188, 'hands', '#101010', 'Rock', 2024, 'local', 'bluetooth', 2),
  song('s-ribs', 'Ribs', 'Lorde', 'Pure Heroine', 'lorde', 258, 'dark', '#0c0c12', 'Alt', 2013, 'local', 'telegram', 1),
  song('s-sunset', 'Sunset', 'Petit Biscuit', 'Presence', 'presence', 212, 'warm', '#1a120c', 'Electronic', 2017, 'local', 'telegram', 2),
  song('s-roomtone', 'Room Tone Loop', 'Recorder', 'Recorder', 'recorder', 94, 'studio', '#101010', 'Voice', 2026, 'local', 'recorder', 1),
  song('s-take2', 'Second Take', 'Recorder', 'Recorder', 'recorder', 81, 'guitar', '#14120e', 'Voice', 2026, 'local', 'recorder', 2),
];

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

const byId = new Map<string, Song>([...LOCAL_SONGS, ...ONLINE_SONGS].map((s) => [s.id, s]));

export function getSong(id: string) {
  return byId.get(id);
}

export function folderById(id?: string) {
  return FOLDERS.find((f) => f.id === id);
}

export function folderLabel(id?: string) {
  if (!id) return 'Online';
  return folderById(id)?.name ?? id;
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
    id: 'neon-hour',
    name: 'Neon Hour',
    description: 'Billie Eilish, Justin Bieber and the late set',
    songIds: ['s-badguy', 's-smalltalk', 's-boyfriend', 's-omg', 's-letsus', 's-july'],
    kind: 'album',
    artwork: ART.neon,
  },
  {
    id: 'every-folder',
    name: 'Every Folder',
    description: 'One song from Music, Chrome, Files, and the rest',
    songIds: ['s-badguy', 's-heatwaves', 's-yellow', 's-flowers', 's-midnightcity', 's-someonenew', 's-hallway', 's-getlucky', 's-ribs', 's-roomtone'],
    kind: 'album',
    artwork: ART.abstract,
  },
  {
    id: 'late-night',
    name: 'Late Night',
    description: 'After the city goes quiet',
    songIds: ['s-afterhours', 's-blinding', 's-midnightcity', 's-electric', 's-heatwaves', 'o-neonrain'],
    kind: 'album',
    artwork: ART.red,
  },
  {
    id: 'chrome-finds',
    name: 'From Chrome',
    description: 'Saved from Chrome downloads and offline pages',
    songIds: ['s-heatwaves', 's-stay', 's-asitwas', 's-yellow', 's-clocks', 's-tab'],
    kind: 'album',
    artwork: ART.dj,
  },
  {
    id: 'pop-radio',
    name: 'Pop Radio',
    description: 'Bright, loud, and familiar',
    songIds: ['s-levitating', 's-flowers', 's-stay', 's-asitwas', 's-gooddays', 'o-espresso'],
    kind: 'album',
    artwork: ART.fest,
  },
  {
    id: 'voice-sketches',
    name: 'Voice Sketches',
    description: 'Memos, recorder takes, and forwarded audio',
    songIds: ['s-hallway', 's-chorus', 's-roomtone', 's-take2', 's-forwarded'],
    kind: 'album',
    artwork: ART.studio,
  },
  {
    id: 'global-chart',
    name: 'Global Chart',
    description: 'What\'s moving online right now',
    songIds: ['o-espresso', 'o-beautiful', 'o-greedy', 'o-toosweet', 'o-golden', 'o-brightside'],
    kind: 'online',
    artwork: ART.sun,
  },
  {
    id: 'summer-drive',
    name: 'Summer Drive',
    description: 'Windows down, chorus up',
    songIds: ['o-coral', 'o-daylight', 's-levitating', 's-flowers', 'o-golden', 's-asitwas'],
    kind: 'online',
    artwork: ART.fest,
  },
  {
    id: 'neon-radar',
    name: 'Neon Radar',
    description: 'A live station that never really ends',
    songIds: ['o-neonrain', 'o-glass', 'o-pulse', 's-heatwaves', 's-blinding', 'o-espresso'],
    kind: 'radio',
    artwork: ART.abstract,
  },
  {
    id: 'focus-signal',
    name: 'Focus Signal',
    description: 'Low voices, long lines',
    songIds: ['o-quiet', 'o-satellite', 'o-slow', 's-midnightcity', 's-gooddays'],
    kind: 'radio',
    artwork: ART.fluid,
  },
  {
    id: 'winter-room',
    name: 'Winter Room',
    description: 'Cold air, warm chorus',
    songIds: ['o-frost', 'o-slow', 's-july', 's-gooddays', 'o-satellite', 'o-amber'],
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
