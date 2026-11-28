export type ThemeId =
  | 'light'
  | 'dark'
  | 'auto'
  | 'neon'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'midnight'
  | 'sakura'
  | 'forest';

export type PlaylistKind = 'album' | 'online' | 'radio' | 'user' | 'smart';

export type RepeatMode = 'off' | 'all' | 'one';

export type SortMode = 'added' | 'title' | 'artist' | 'duration';

export type OutputId = 'iphone' | 'airpods' | 'homepod' | 'carplay' | 'bluetooth';

export type DownloadStatus = 'downloading' | 'downloaded' | 'failed';

/**
 * The shell only needs to ask "scroll your list to the top" when the user taps
 * the tab they are already on. Screens publish that as a closure so the shell
 * never has to know each list's row type.
 */
export type ScrollToTopRef = React.MutableRefObject<(() => void) | null>;

export interface DownloadEntry {
  id: string;
  status: DownloadStatus;
  /** Local file uri once the download finished. */
  uri?: string;
  bytes?: number;
  error?: string;
  at: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: string;
  duration: number;
  artwork: string;
  fallback: string;
  genre: string;
  year: number;
  origin: 'local' | 'online';
  folder?: string;
  wave?: 1 | 2;
  mood?: 'neon';
  explicit?: boolean;
  /** Local file uri for songs the user imported from Files / iCloud / Chrome. */
  fileUri?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  songIds: string[];
  kind: PlaylistKind;
  artwork?: string;
}

export interface QueueSource {
  id: string;
  name: string;
  kind: PlaylistKind | 'tracks' | 'search' | 'downloads';
}

export interface Settings {
  /** Re-scan the folders you granted access to every time the app launches. */
  autoSync: boolean;
  /** Remember granted folders across launches (security-scoped bookmarks). */
  keepAccess: boolean;
  playInBackground: boolean;
  autoNextPlaylist: boolean;
  crossfade: boolean;
  sort: SortMode;
  /** Haptic feedback on taps and long presses. */
  haptics: boolean;
}

export interface Activity {
  id: string;
  at: number;
  message: string;
}

export interface Folder {
  id: string;
  name: string;
  path: string;
  icon: string;
  /** `device` folders are real directories the user grants access to; `app` folders are app-owned. */
  kind?: 'device' | 'app';
}

export interface FolderScan {
  status: 'idle' | 'scanning' | 'done';
  found: number;
}

export type SleepMode =
  | { kind: 'minutes'; until: number; minutes: number }
  | { kind: 'track' }
  | { kind: 'playlist' }
  | null;

export type RootStackParamList = {
  Main: undefined;
  NowPlaying: undefined;
  Playlist: { id: string };
  Downloads: undefined;
  Sync: undefined;
  Search: undefined;
  Equalizer: undefined;
};
