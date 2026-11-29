import AsyncStorage from '@react-native-async-storage/async-storage';
import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import { Directory, File } from 'expo-file-system';
import { AppState } from 'react-native';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AudioEngine, type EngineSnapshot } from './audioEngine';
import { loopIndexFor } from './audio';
import { BUILT_IN, ONLINE_SONGS, getSong } from './catalog';
import { presetById } from './eq';
import { clampSeek } from './seek';
import { createDurationResolver } from './durations';
import { createAudioSession } from './audioSession';
import { setHapticsEnabled, success } from './haptics';
import { cancelDownload, downloadSong, removeLocalFile } from './downloads';
import { persistScannedFile, scanDirectory } from './deviceScan';
import { resolveIdentity } from './metadata';
import type {
  Activity,
  DownloadEntry,
  FolderScan,
  OutputId,
  Playlist,
  QueueSource,
  RepeatMode,
  Settings,
  SleepMode,
  Song,
} from './types';

const KEY = 'arco.player.v2';

export const defaultSettings: Settings = {
  autoSync: true,
  keepAccess: true,
  playInBackground: true,
  autoNextPlaylist: true,
  crossfade: false,
  sort: 'added',
  sort2: 'recent',
  haptics: true,
};

/** A directory the user granted access to through the iOS folder picker. */
export interface DeviceFolder {
  id: string;
  name: string;
  uri: string;
}

export interface ImportedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
  bytes: number;
  at: number;
  /**
   * Identity of the underlying file, used to keep re-scans idempotent. The
   * sandbox uri changes on every scan (each scan copies into a fresh file), so
   * de-duplication must key on the original path + size, not the local uri.
   */
  fingerprint?: string;
  /**
   * The name the file had in the user's folder, before it was copied into the
   * sandbox under a generated `scan-<hash>` name. Kept so the UI can show a real
   * filename for tracks whose embedded tags are missing.
   */
  originalName?: string;
  /** Release year from the file's tags, when it had them. */
  year?: number;
  /** Track number within its album, from tags. */
  track?: number;
}

function shuffleArr<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isSong(s: Song | undefined): s is Song {
  return !!s;
}

const strArray = (value: unknown, fallback: string[] = []): string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string') ? (value as string[]) : fallback;

function sanitizePlaylists(value: unknown): Playlist[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is Playlist => {
    if (!p || typeof p !== 'object') return false;
    const candidate = p as Partial<Playlist>;
    if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') return false;
    if (!Array.isArray(candidate.songIds)) return false;
    return candidate.kind === 'user';
  });
}

/**
 * Rebuild each stored import field by field.
 *
 * The persisted blob is the one thing on disk this app does not control: it can
 * be truncated by a mid-write kill, hand-edited, or written by an older build
 * with a different shape. Passing those objects straight into state is how a row
 * ends up rendering `undefined` as its title, or a number field arriving as a
 * string and breaking duration maths. Every field is normalised here instead, and
 * anything without an id and a uri is dropped outright.
 */
function sanitizeImported(value: unknown): ImportedTrack[] {
  if (!Array.isArray(value)) return [];
  const out: ImportedTrack[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Partial<ImportedTrack> & Record<string, unknown>;
    if (typeof t.id !== 'string' || typeof t.uri !== 'string') continue;
    const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    out.push({
      id: t.id,
      uri: t.uri,
      title: str(t.title).trim() || 'Untitled',
      artist: str(t.artist).trim() || 'Unknown Artist',
      album: str(t.album).trim() || 'Unknown Album',
      duration: Math.max(0, num(t.duration, 0)),
      bytes: Math.max(0, num(t.bytes, 0)),
      at: num(t.at, Date.now()),
      fingerprint: typeof t.fingerprint === 'string' ? t.fingerprint : undefined,
      originalName: typeof t.originalName === 'string' ? t.originalName : undefined,
      year: typeof t.year === 'number' && t.year > 0 ? t.year : undefined,
      track: typeof t.track === 'number' && t.track > 0 ? t.track : undefined,
    });
  }
  return out;
}

interface Persist {
  favourites: string[];
  downloads: string[];
  downloadMeta: DownloadEntry[];
  imported: ImportedTrack[];
  userPlaylists: Playlist[];
  folders: DeviceFolder[];
  folderScan: Record<string, FolderScan>;
  settings: Settings;
  playCounts: Record<string, number>;
  recents: string[];
  queueIds: string[];
  index: number;
  position: number;
  source: QueueSource | null;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  rate: number;
  eqPreset: string;
  eqGains: number[];
  output: OutputId;
  sleepUntil: number | null;
  savedPlaylists: string[];
  lastScan: number | null;
  queueMode: 'queue' | 'shuffle' | 'repeat';
}

/**
 * Imported tracks live as a small record; the player only speaks `Song`. This
 * conversion used to be copy-pasted in four places, which is how the restored
 * queue ended up unable to find imported songs.
 */
function importedToSong(t: ImportedTrack): Song {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    albumId: 'imported',
    duration: t.duration,
    artwork: '',
    fallback: '#14121c',
    genre: 'Local Files',
    /**
     * The song's year, not the import's.
     *
     * This used to be `new Date(t.at).getFullYear()` — the year the file was
     * imported — so every track claimed to be from the current year, and the
     * album/collection screens sorted and labelled by that fiction.
     */
    year: t.year ?? 0,
    track: t.track,
    origin: 'local',
    folder: 'imported',
    fileUri: t.uri,
  };
}

/**
 * Resolve an id to a Song across both the online catalog and imported tracks.
 * `getSong` only knows the static catalog, which is why favourited/recent/
 * downloaded *imported* songs used to vanish from the smart playlists — the
 * id resolved to undefined and was filtered out.
 */
function resolveAnyId(id: string, imported: ImportedTrack[]): Song | undefined {
  const track = imported.find((t) => t.id === id);
  return track ? importedToSong(track) : undefined;
}

export interface PlayerApi {
  hydrated: boolean;
  library: Song[];
  online: Song[];
  imported: Song[];
  allSongs: Song[];
  playlists: Playlist[];
  favourites: string[];
  downloads: string[];
  downloadMeta: Record<string, DownloadEntry>;
  inProgress: Record<string, number>;
  importedCount: number;
  savedPlaylists: string[];
  settings: Settings;
  queue: Song[];
  index: number;
  current: Song | null;
  isPlaying: boolean;
  isBuffering: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  rate: number;
  screenOff: boolean;
  output: OutputId;
  eqPreset: string;
  eqGains: number[];
  source: QueueSource | null;
  activity: Activity[];
  sleep: SleepMode;
  handoff: string | null;
  notice: string | null;
  /** Clear the in-app toast. Used by the swipe-up dismissal. */
  dismissNotice: () => void;
  /** Pause/resume the toast's auto-hide while it is being touched. */
  holdNotice: (held: boolean) => void;
  syncing: boolean;
  scanLabel: string;
  folderScan: Record<string, FolderScan>;
  lastScan: number | null;
  playCounts: Record<string, number>;
  recents: string[];
  progress: number;
  duration: number;
  /** Length to display for a song; 0 only while it is still being measured. */
  durationFor: (song: Song) => number;
  audioError: string | null;
  flash: (msg: string) => void;
  updateSettings: (p: Partial<Settings>) => void;
  playSong: (song: Song, context?: Song[], source?: QueueSource) => void;
  playAll: (songs: Song[], source: QueueSource, shuf?: boolean) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seekTo: (sec: number) => void;
  skipBy: (sec: number) => void;
  toggleShuffle: () => void;
  /** Cycles shuffle → repeat-one → repeat-all → off. */
  cyclePlayMode: () => void;

  setRepeatMode: (mode: RepeatMode) => void;
  toggleFavourite: (id: string) => void;
  isFav: (id: string) => boolean;
  setVolume: (v: number) => void;
  setRate: (r: number) => void;
  setScreenOff: (v: boolean) => void;
  setOutput: (id: OutputId) => void;
  /** Nuke and rebuild the audio session; the escape hatch for stuck silence. */
  restartAudio: () => Promise<void>;
  /** Clear the surfaced audio error. */
  dismissAudioError: () => void;
  setEq: (preset: string, gains: number[]) => void;
  download: (song: Song) => void;
  removeDownload: (id: string) => void;
  createPlaylist: (name: string, songIds: string[]) => string;
  addToPlaylist: (playlistId: string, songId: string) => void;
  removeFromPlaylist: (playlistId: string, songId: string) => void;
  deletePlaylist: (id: string) => void;
  toggleSavedPlaylist: (id: string) => void;
  startSync: (mode?: 'full' | 'refresh') => Promise<void>;
  /** Directories the user granted access to, remembered across launches. */
  folders: DeviceFolder[];
  /** Ask iOS for a folder to scan. Returns the grant, or null if cancelled. */
  addFolder: () => Promise<DeviceFolder | null>;
  /** Pick a folder and scan it immediately. */
  addFolderAndScan: () => Promise<void>;
  removeFolder: (id: string) => void;
  /** Bulk actions used by the selection bar. */
  addManyToPlaylist: (playlistId: string, ids: string[]) => void;
  favouriteMany: (ids: string[], on: boolean) => void;
  deleteSongs: (ids: string[]) => void;
  setSleep: (mode: '15' | '30' | '45' | '60' | 'track' | 'playlist' | null) => void;
  previewHandoff: () => void;
  peekNext: () => { songs: Song[]; source: QueueSource } | null;
  resolve: (playlist: Playlist) => Song[];
  setSeeking: (v: boolean) => void;
  playNext: (song: Song) => void;
  enqueue: (song: Song) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  subscribe: (fn: (pos: number) => void) => () => void;
  getPosition: () => number;
  clearHandoff: () => void;
  addImported: (track: Omit<ImportedTrack, 'id' | 'at'> & { id?: string }) => Song | null;
  removeImported: (id: string) => void;
  playPause: () => void;
}

const Ctx = createContext<PlayerApi | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [downloads, setDownloads] = useState<string[]>([]);
  const [downloadMeta, setDownloadMeta] = useState<Record<string, DownloadEntry>>({});
  const [inProgress, setInProgress] = useState<Record<string, number>>({});
  const [importedTracks, setImportedTracks] = useState<ImportedTrack[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [folders, setFolders] = useState<DeviceFolder[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [recents, setRecents] = useState<string[]>([]);
  const [queue, setQueue] = useState<Song[]>([]);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(0.85);
  const [rate, setRateState] = useState(1);
  const [screenOff, setScreenOffState] = useState(false);
  const [output, setOutputState] = useState<OutputId>('iphone');
  const [eqPreset, setEqPreset] = useState('flat');
  const [eqGains, setEqGains] = useState<number[]>(presetById('flat').gains);
  const [source, setSource] = useState<QueueSource | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [sleep, setSleepState] = useState<SleepMode>(null);
  /**
   * Wall-clock deadline for a minutes-based sleep timer. Kept separately from
   * the session-only `sleep` state so a relaunch can restore the remaining time
   * instead of silently forgetting (or instantly firing) the timer.
   */
  const [sleepUntil, setSleepUntil] = useState<number | null>(null);
  const sleepUntilRef = useRef<number | null>(null);
  sleepUntilRef.current = sleepUntil;
  const [handoff, setHandoff] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [scanLabel, setScanLabel] = useState('');
  const [folderScan, setFolderScan] = useState<Record<string, FolderScan>>({});
  const [lastScan, setLastScan] = useState<number | null>(null);
  const [savedPlaylists, setSavedPlaylists] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [duration, setDurationState] = useState(0);
  const setDuration = useCallback((d: number) => {
    durationRef.current = d;
    setDurationState(d);
  }, []);
  const [audioError, setAudioError] = useState<string | null>(null);

  const queueRef = useRef<Song[]>([]);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const screenOffRef = useRef(false);
  const settingsRef = useRef(settings);
  const sourceRef = useRef<QueueSource | null>(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const seekingRef = useRef(false);
  const listeners = useRef(new Set<(n: number) => void>());
  const orderRef = useRef<Song[] | null>(null);
  const favRef = useRef<string[]>([]);
  const recentsRef = useRef<string[]>([]);
  const countsRef = useRef<Record<string, number>>({});
  const downloadsRef = useRef<string[]>([]);
  const downloadMetaRef = useRef<Record<string, DownloadEntry>>({});
  const importedRef = useRef<ImportedTrack[]>([]);
  const foldersRef = useRef<DeviceFolder[]>([]);
  const playlistsRef = useRef<Playlist[]>(BUILT_IN);
  const sleepRef = useRef<SleepMode>(null);
  const inProgressRef = useRef<Record<string, number>>({});
  const hydratedRef = useRef(false);
  const syncingRef = useRef(false);
  const userRef = useRef<Playlist[]>([]);
  const savedRef = useRef<string[]>([]);
  const volumeRef = useRef(0.85);
  const rateRef = useRef(1);
  const eqPresetRef = useRef('flat');
  const eqGainsRef = useRef<number[]>(presetById('flat').gains);
  const outputRef = useRef<OutputId>('iphone');
  const shuffleRef = useRef(false);
  const lastScanRef = useRef<number | null>(null);
  const folderScanRef = useRef<Record<string, FolderScan>>({});
  const shutDown = useRef(false);
  /**
   * A position to seek to as soon as the restored track is loaded.
   *
   * Hydration happens before any audio source exists, so the seek cannot be
   * issued there — `expo-audio` drops a `seekTo` on an unloaded player. The
   * engine consumes this on its first successful load.
   */
  const restoreSecondsRef = useRef(0);
  /**
   * Audio-session lifecycle. Configured once, then activated before *every*
   * play — a session deactivated by the system, an interruption or a route
   * change otherwise leaves playback silently dead. See `lib/audioSession.ts`.
   */
  const sessionRef = useRef<ReturnType<typeof createAudioSession> | null>(null);
  const getSession = useCallback(() => {
    if (!sessionRef.current) {
      sessionRef.current = createAudioSession({
        applyMode: () =>
          setAudioModeAsync({
            playsInSilentMode: true,
            shouldPlayInBackground: true,
            interruptionMode: 'doNotMix',
            allowsRecording: false,
          }),
        activate: () => setIsAudioActiveAsync(true),
        deactivate: () => setIsAudioActiveAsync(false),
        onError: (stage, error) => {
          /**
           * Every failure is surfaced, not just the last one.
           *
           * A silent failure here is precisely the "no sound at all" report —
           * the user has no way to tell a broken session from a quiet track.
           * `recover:*` entries carry no error and are informational only.
           */
          if (!error) return;
          const message = error instanceof Error ? error.message : String(error);
          if (stage.startsWith('activate') || stage === 'applyMode') {
            setAudioError(`Audio session: ${message}`);
          }
        },
      });
    }
    return sessionRef.current;
  }, []);
  const engineRef = useRef<AudioEngine | null>(null);
  /** Flips true once the engine can measure files, so the duration effect re-runs. */
  const [engineReady, setEngineReady] = useState(false);
  /**
   * Measured track length, keyed by uri.
   *
   * Imported tracks arrive with `duration: 0` because a folder walk copies files
   * rather than decoding them, so every row read `0:00` until that song had been
   * played once and the native player reported its length. This resolves lengths
   * in the background and records them on the track so the UI — and the next
   * launch — show the real time.
   */
  const [knownDurations, setKnownDurations] = useState<Record<string, number>>({});
  const knownDurationsRef = useRef<Record<string, number>>({});

  const durationResolver = useMemo(
    () =>
      createDurationResolver({
        probe: (uri) => engineRef.current?.probeDuration(uri) ?? Promise.resolve(0),
        onResolved: (uri, seconds) => {
          // Persist on the track itself: `imported` is saved with the library, so
          // this survives a relaunch instead of being re-probed every time.
          let changed = false;
          importedRef.current = importedRef.current.map((t) => {
            if (t.uri !== uri || t.duration > 0) return t;
            changed = true;
            return { ...t, duration: seconds };
          });
          if (changed) setImportedTracks(importedRef.current);
          setKnownDurations((prev) => ({ ...prev, [uri]: seconds }));
        },
      }),
    [],
  );

  useEffect(() => {
    knownDurationsRef.current = knownDurations;
  }, [knownDurations]);

  /**
   * Give every imported track a real length.
   *
   * Runs on mount and whenever the library changes (new import, folder sync).
   * Only unknown files are probed, and the resolver de-duplicates concurrent
   * requests, so a screenful of rows costs one measurement per file.
   */
  useEffect(() => {
    for (const track of importedTracks) {
      if (track.duration > 0) durationResolver.seed(track.uri, track.duration);
    }
    // Nothing can be measured until the engine exists; `engineReady` re-runs this
    // effect at that point (and unresolved files are retried, not cached as 0).
    if (!engineReady) return;
    for (const track of importedTracks) {
      if (track.duration > 0) continue;
      void durationResolver.resolve(track.uri);
    }
  }, [durationResolver, engineReady, importedTracks]);

  const playlists = useMemo(() => [...BUILT_IN, ...userPlaylists], [userPlaylists]);
  const importedSongs = useMemo<Song[]>(
    () =>
      importedTracks.map((track) => {
        // Prefer the measured length; `importedToSong` alone would fall back to
        // the stored 0 and the row would render 0:00.
        const measured = knownDurations[track.uri];
        return measured && measured > 0 ? importedToSong({ ...track, duration: measured }) : importedToSong(track);
      }),
    [importedTracks, knownDurations],
  );
  /**
   * The local library is *only* what the user actually has on the device.
   * It used to be the bundled demo catalog filtered by `syncedIds`, which is
   * why demo songs appeared in Tracks next to real imported files.
   */
  const library = useMemo(() => importedSongs, [importedSongs]);
  const allSongs = useMemo(() => library, [library]);

  playlistsRef.current = playlists;
  settingsRef.current = settings;
  favRef.current = favourites;
  recentsRef.current = recents;
  countsRef.current = playCounts;
  downloadsRef.current = downloads;
  downloadMetaRef.current = downloadMeta;
  importedRef.current = importedTracks;
  foldersRef.current = folders;
  userRef.current = userPlaylists;
  savedRef.current = savedPlaylists;
  volumeRef.current = volume;
  rateRef.current = rate;
  eqPresetRef.current = eqPreset;
  eqGainsRef.current = eqGains;
  outputRef.current = output;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  screenOffRef.current = screenOff;
  sleepRef.current = sleep;
  inProgressRef.current = inProgress;
  sourceRef.current = source;
  lastScanRef.current = lastScan;
  folderScanRef.current = folderScan;

  useEffect(() => {
    setHapticsEnabled(settings.haptics);
  }, [settings.haptics]);

  const notify = useCallback(() => {
    const p = positionRef.current;
    listeners.current.forEach((fn) => fn(p));
  }, []);

  const flash = useCallback((msg: string) => setNotice(msg), []);

  const mark = useCallback((message: string) => {
    const off = screenOffRef.current;
    const text = off && !message.toLowerCase().includes('screen off') ? `${message} · screen off` : message;
    setActivity((prev) => [{ id: `${Date.now()}-${prev.length}`, at: Date.now(), message: text }, ...prev].slice(0, 20));
  }, []);

  const remember = useCallback((id: string) => {
    setRecents((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 24));
    setPlayCounts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }, []);

  /**
   * Resolve a song to something the audio engine can play.
   *
   * Imported tracks resolve to their own file uri. They must never fall back to
   * a demo loop: that fallback is what made an imported song play bundled demo
   * audio under its own title.
   */
  const sourceForSong = useCallback((song?: Song | null) => {
    if (!song) return null;
    const local = downloadMetaRef.current[song.id];
    if (local?.status === 'downloaded' && local.uri) return local.uri;
    if (song.fileUri) return song.fileUri;
    if (song.id.startsWith('imp-')) return null;
    return `asset:${loopIndexFor(song)}`;
  }, []);

  /**
   * Length to render for a song. Rows call this instead of reading
   * `song.duration` so a not-yet-measured import shows a placeholder rather than
   * a confident, wrong `0:00`.
   */
  const durationFor = useCallback(
    (song: Song): number => (song.duration > 0 ? song.duration : knownDurationsRef.current[song.fileUri ?? ''] ?? 0),
    [],
  );

  const resolveFromRefs = useCallback(
    (p: Playlist): Song[] => {
      if (p.kind === 'smart') {
        if (p.id === 'smart-fav')
          return favRef.current.map((id) => resolveAnyId(id, importedRef.current)).filter(isSong);
        if (p.id === 'smart-recent')
          return recentsRef.current.map((id) => resolveAnyId(id, importedRef.current)).filter(isSong);
        if (p.id === 'smart-played') {
          return Object.entries(countsRef.current)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => resolveAnyId(id, importedRef.current))
            .filter(isSong);
        }
        return [];
      }
      return p.songIds
        .map((id) => {
          const imported = importedRef.current.find((t) => t.id === id);
          return imported ? importedToSong(imported) : getSong(id);
        })
        .filter((s): s is Song => !!s);
    },
    [],
  );

  const computeNext = useCallback(() => {
    const all = playlistsRef.current.filter((p) => p.kind !== 'smart');
    if (!all.length) return null;
    const cur = sourceRef.current?.id;
    const start = all.findIndex((p) => p.id === cur);
    for (let step = 1; step <= all.length; step++) {
      const p = all[(Math.max(0, start) + step) % all.length];
      if (p.id === cur) continue;
      const songs = resolveFromRefs(p);
      if (songs.length) return { songs, source: { id: p.id, name: p.name, kind: p.kind } as QueueSource };
    }
    return null;
  }, [resolveFromRefs]);

  const loadQueue = useCallback(
    (songs: Song[], src: QueueSource, autoplay: boolean, startIndex = 0, verb?: string) => {
      if (!songs.length) {
        flash('Nothing to play');
        return;
      }
      const i = Math.min(Math.max(0, startIndex), songs.length - 1);
      queueRef.current = songs;
      indexRef.current = i;
      positionRef.current = 0;
      playingRef.current = autoplay;
      sourceRef.current = src;
      orderRef.current = null;
      setQueue(songs);
      setIndex(i);
      setIsPlaying(autoplay);
      setSource(src);
      setShuffle(false);
      // This used to be `setPlayerSource(0)`, so tapping any row of a list
      // loaded and played the *first* song of that list — the player header
      // showed the tapped song while a different track was audible.
      setPlayerSource(i);
      if (autoplay) {
        void getSession()
          .prepareForPlayback()
          .then((ok) => {
            if (!ok) setAudioError('Audio session: could not activate — check the ringer switch and try again');
          })
          .catch(() => undefined);
      }
      notify();
      if (autoplay) {
        remember(songs[i].id);
        mark(`${verb ?? 'Now playing'} ${songs[i].title}`);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flash, getSession, mark, notify, remember, sourceForSong],
  );

  const goIndex = useCallback(
    (i: number, verb: string) => {
      const q = queueRef.current;
      if (!q[i]) return;
      indexRef.current = i;
      positionRef.current = 0;
      playingRef.current = true;
      setIndex(i);
      setIsPlaying(true);
      setPlayerSource(i);
      void getSession()
        .prepareForPlayback()
        .then((ok) => {
          if (!ok) setAudioError('Audio session: could not activate — check the ringer switch and try again');
        })
        .catch(() => undefined);
      notify();
      remember(q[i].id);
      mark(`${verb} ${q[i].title}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getSession, mark, notify, remember, sourceForSong],
  );

  const stopAtEnd = useCallback(() => {
    playingRef.current = false;
    setIsPlaying(false);
    /**
     * Park the playhead at the *real* end.
     *
     * `song.duration` is the stored/catalog length, and for an imported file it
     * is a placeholder that only becomes accurate once the engine has measured
     * the file. Using it here pinned the readout at whatever the guess was (1 s
     * for a fresh import), so a finished track showed a bar near the start. The
     * engine's measured length is the authority; the stored value is only a
     * fallback for when nothing is loaded.
     */
    const engine = engineRef.current;
    const measured = engine?.duration ?? 0;
    const stored = queueRef.current[indexRef.current]?.duration ?? 0;
    positionRef.current = measured > 0 ? measured : stored;
    setProgress(positionRef.current);
    notify();
    mark('Playback reached the end');
  }, [mark, notify]);

  const stopForSleep = useCallback(
    (label: string) => {
      playingRef.current = false;
      setIsPlaying(false);
      engineRef.current?.pause();
      setSleepState(null);
      sleepRef.current = null;
      mark(label);
      flash('Sleep timer ended playback');
    },
    [flash, mark],
  );

  const finishQueue = useCallback(
    (reason: 'natural' | 'skip') => {
      const sleepNow = sleepRef.current;
      if (sleepNow?.kind === 'playlist') {
        stopForSleep('Sleep timer · end of playlist');
        return;
      }
      if (repeatRef.current === 'all' && reason === 'natural') {
        goIndex(0, 'Repeated');
        return;
      }
      if (settingsRef.current.autoNextPlaylist) {
        const pack = computeNext();
        if (pack) {
          loadQueue(pack.songs, pack.source, true, 0, 'Switched to');
          mark(`Playlist ended · switched to ${pack.source.name}`);
          setHandoff(pack.source.name);
          flash(`Now playing ${pack.source.name}`);
          return;
        }
      }
      if (repeatRef.current === 'all') {
        goIndex(0, 'Repeated');
        return;
      }
      stopAtEnd();
    },
    [computeNext, flash, goIndex, loadQueue, mark, stopAtEnd, stopForSleep],
  );

  const onTrackFinished = useCallback(() => {
    const sleepNow = sleepRef.current;
    if (sleepNow?.kind === 'track') {
      stopForSleep('Sleep timer · end of track');
      positionRef.current = 0;
      notify();
      return;
    }
    if (repeatRef.current === 'one') {
      positionRef.current = 0;
      setPlayerSource(indexRef.current, true);
      notify();
      const title = queueRef.current[indexRef.current]?.title ?? 'track';
      mark(`Repeated ${title}`);
      return;
    }
    if (indexRef.current < queueRef.current.length - 1) {
      goIndex(indexRef.current + 1, 'Advanced to');
      return;
    }
    finishQueue('natural');
  }, [finishQueue, goIndex, mark, notify, stopForSleep]);

  /**
   * Engine hook-up. `AudioEngine` owns the real `expo-audio` player; it is kept
   * outside React state so 100 ms status ticks never re-render every screen.
   */
  const engineCallbacks = useRef({ onTrackFinished, sourceForSong });

  const ensureEngine = useCallback(() => {
    if (engineRef.current) return engineRef.current;
    const engine = new AudioEngine({
      onProgress: (pos, dur) => {
        positionRef.current = pos;
        setProgress(pos);
        // Prefer the file's real length. Imported tracks are added with a
        // placeholder `duration: 1` until AVFoundation reports the true one, and
        // the seek bar divided by that 1 — so every drag mapped to ~0s and the
        // song appeared to restart instead of scrubbing.
        setDuration(dur > 0 ? dur : 0);
      },
      onEnded: () => {
        const cb = engineCallbacks.current;
        playingRef.current = false;
        setTimeout(() => {
          if (!shutDown.current) cb.onTrackFinished();
        }, 120);
      },
      onStatus: (s: EngineSnapshot) => {
        if (!shutDown.current) {
          setIsBuffering(s.buffering);
          if (s.error) setAudioError(s.error);
        }
      },
      onExternalPlayState: (playing) => {
        if (shutDown.current) return;
        // The user pressed play/pause on the lock screen, Control Center, or
        // their headphones (or a call interrupted us). Without this the UI kept
        // claiming "playing" while the native player was already stopped, and
        // the wall-clock position drifted from the audio.
        playingRef.current = playing;
        setIsPlaying(playing);
        if (playing) {
          void getSession().prepareForPlayback().catch(() => undefined);
          engineRef.current?.play();
          mark('Resumed from lock screen');
        } else {
          engineRef.current?.pause();
          mark('Paused from lock screen');
        }
      },
      /**
       * The player is refusing to advance: re-activate the session.
       *
       * Re-issuing `play()` cannot recover a session that another player
       * deactivated — the command is accepted and silently produces no audio.
       * A forced recovery re-applies the mode and re-activates, which is the
       * only thing that brings sound back without a relaunch.
       */
      onNeedsActivation: (reason) => {
        if (shutDown.current) return;
        const session = getSession();
        session.markInterrupted();
        void session.recover(reason).then((ok) => {
          if (!ok) setAudioError('Audio session: playback stalled and could not be recovered');
          else if (playingRef.current) engineRef.current?.play();
        }).catch(() => undefined);
      },
    });
    engineRef.current = engine;
    return engine;
  }, [getSession, mark, notify]);

  const setPlayerSource = useCallback(
    (i: number, autoplay = playingRef.current) => {
      const song = queueRef.current[i];
      const src = sourceForSong(song);
      if (!src) {
        if (song) {
          flash(`Cannot play ${song.title} — the file is missing`);
          playingRef.current = false;
          setIsPlaying(false);
        }
        return;
      }
      const engine = ensureEngine();
      engine.setVolume(volumeRef.current);
      engine.setRate(rateRef.current);
      /**
       * Forget the previous track's length before loading the next one.
       *
       * `duration` is only ever set from the engine, and the engine reports the
       * new file's length a tick or two after load. In between, the seek bar kept
       * dividing by the *previous* track's length — so skipping from a 4-minute
       * song to a 30-second one showed the second one as almost four minutes long,
       * and the progress bar crawled. Zero means "not known yet", which the
       * player screen already falls back from.
       */
      setDuration(0);
      engine.load(src, autoplay, song?.duration ?? 0);
      /**
       * Re-apply a restored position.
       *
       * `load()` resets the native player to 0, so a restored position has to be
       * seeked *after* the source is attached. The native player reports its
       * duration a moment later, so the seek is retried briefly rather than
       * assumed to have worked on the first attempt.
       */
      const pending = restoreSecondsRef.current;
      if (pending > 0.5) {
        restoreSecondsRef.current = 0;
        const applyAt = (attempt: number) => {
          const loaded = engine.duration;
          if (loaded <= 0 && attempt < 12) {
            setTimeout(() => applyAt(attempt + 1), 120);
            return;
          }
          const target = loaded > 0 ? Math.min(pending, Math.max(0, loaded - 1)) : pending;
          engine.seekTo(target);
          positionRef.current = target;
          setProgress(target);
          notify();
          mark(`Resumed ${song?.title ?? 'track'}`);
        };
        setTimeout(() => applyAt(0), 60);
      }
    },
    [ensureEngine, setDuration, sourceForSong],
  );

  /**
   * The duration resolver needs the engine, but the engine is created lazily on
   * first playback (it is a native object, and building one at import time slowed
   * startup). Creating it here instead means lengths are measured as soon as the
   * library loads rather than only after the first song is played.
   */
  useEffect(() => {
    try {
      ensureEngine();
    } catch {
      // No audio subsystem available (web without user gesture): rows keep the
      // "--:--" placeholder rather than a wrong 0:00.
    }
    setEngineReady(!!engineRef.current);
  }, [ensureEngine]);

  useEffect(() => {
    const session = getSession();
    // Configure the session at launch so the very first tap is not racing an
    // unapplied mode. Failure here is fine: every play re-attempts it.
    void session.prepareForPlayback().catch(() => undefined);

    /**
     * Notice interruptions.
     *
     * When the system takes the audio route (call, Siri, another app, a Bluetooth
     * change) the session goes inactive and the system *resumes* the player
     * without re-activating it — the classic "it says it is playing but there is
     * no sound". The engine already detects an external pause; recovering here
     * re-applies the mode and re-activates so the next play has a live session.
     */
    const recover = (reason: string) => {
      if (shutDown.current) return;
      session.markInterrupted();
      void session.recover(reason).catch(() => undefined);
    };

    /**
     * expo-audio surfaces interruptions through the player's status listener,
     * which the engine owns; AppState covers the app being backgrounded and
     * returning, which is when a dead session is most visible.
     */
    const subscriptions: { remove?: () => void }[] = [];
    subscriptions.push(
      AppState.addEventListener('change', (next) => {
        if (next === 'active') recover('foreground');
      }),
    );

    return () => {
      shutDown.current = true;
      for (const sub of subscriptions) sub.remove?.();
      engineRef.current?.release();
      engineRef.current = null;
      setEngineReady(false);
      void session.shutdown();
    };
  }, [getSession]);

  /** Keep engine volume / rate / fade in sync with state. */
  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);
  useEffect(() => {
    engineRef.current?.setFadeSeconds(settings.crossfade ? 2 : 0);
  }, [settings.crossfade]);
  useEffect(() => {
    engineRef.current?.setRate(rate);
  }, [rate]);

  /** Lock screen / Control Center / headphone buttons. */
  const syncNowPlaying = useCallback(() => {
    const song = queueRef.current[indexRef.current];
    engineRef.current?.setNowPlaying({
      title: song?.title ?? 'Anomono',
      artist: song?.artist ?? 'Anomono',
      albumTitle: song?.album,
      artworkUrl: song?.artwork || undefined,
    });
  }, []);

  const persist = useCallback(async () => {
    if (!hydratedRef.current) return;
    const data: Persist = {
      favourites: favRef.current,
      downloads: downloadsRef.current,
      downloadMeta: Object.values(downloadMetaRef.current).filter((d) => d.status === 'downloaded'),
      imported: importedRef.current,
      userPlaylists: userRef.current,
      folders: foldersRef.current,
      folderScan: folderScanRef.current,
      settings: settingsRef.current,
      playCounts: countsRef.current,
      recents: recentsRef.current,
      queueIds: queueRef.current.map((s) => s.id),
      index: indexRef.current,
      position: positionRef.current,
      source: sourceRef.current,
      shuffle: shuffleRef.current,
      repeat: repeatRef.current,
      volume: volumeRef.current,
      rate: rateRef.current,
      eqPreset: eqPresetRef.current,
      eqGains: eqGainsRef.current,
      output: outputRef.current,
      sleepUntil: sleepUntilRef.current,
      savedPlaylists: savedRef.current,
      lastScan: lastScanRef.current,
      queueMode: shuffleRef.current ? 'shuffle' : repeatRef.current === 'all' ? 'repeat' : 'queue',
    };
    try {
      await AsyncStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* ignore quota */
    }
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const raw = (await AsyncStorage.getItem(KEY)) ?? (await AsyncStorage.getItem('arco.player.v1'));
        if (!live) return;
        if (raw) {
          const data = JSON.parse(raw) as Partial<Persist>;
          const imported = sanitizeImported(data.imported);
          setFavourites(strArray(data.favourites));
          setDownloads(strArray(data.downloads));
          setUserPlaylists(sanitizePlaylists(data.userPlaylists));
          if (data.settings && typeof data.settings === 'object') {
            setSettings({ ...defaultSettings, ...data.settings });
          }
          if (data.playCounts && typeof data.playCounts === 'object') setPlayCounts(data.playCounts);
          setRecents(strArray(data.recents));
          setSavedPlaylists(strArray(data.savedPlaylists));
          if (Array.isArray(data.downloadMeta)) {
            const meta: Record<string, DownloadEntry> = {};
            for (const entry of data.downloadMeta) {
              if (entry && typeof entry.id === 'string' && entry.status === 'downloaded') meta[entry.id] = entry;
            }
            setDownloadMeta(meta);
          }
          setImportedTracks(imported);
          if (typeof data.volume === 'number' && data.volume >= 0 && data.volume <= 1) setVolumeState(data.volume);
          if (typeof data.rate === 'number' && data.rate >= 0.5 && data.rate <= 2) setRateState(data.rate);
          if (typeof data.eqPreset === 'string') setEqPreset(data.eqPreset);
          if (Array.isArray(data.eqGains) && data.eqGains.length === 8) setEqGains(data.eqGains);
          if (data.output) setOutputState(data.output);
          if (typeof data.sleepUntil === 'number' && data.sleepUntil > Date.now()) {
            const left = Math.max(1, Math.round((data.sleepUntil - Date.now()) / 60000));
            const restored: SleepMode = { kind: 'minutes', minutes: left, until: data.sleepUntil };
            sleepRef.current = restored;
            setSleepState(restored);
            setSleepUntil(data.sleepUntil);
          }
          if (data.repeat === 'off' || data.repeat === 'all' || data.repeat === 'one') setRepeat(data.repeat);
          setShuffle(!!data.shuffle);
          if (typeof data.lastScan === 'number') setLastScan(data.lastScan);
          const pool = imported.map(importedToSong);
          // Only imported tracks can be restored: the demo catalog is gone, so
          // any other id is stale state from an older build and must be dropped.
          const resolved = (strArray(data.queueIds) ?? [])
            .map((id) => pool.find((s) => s.id === id))
            .filter(isSong);
          if (resolved.length) {
            const i = Math.min(Math.max(0, data.index ?? 0), resolved.length - 1);
            queueRef.current = resolved;
            indexRef.current = i;
            /**
             * Restore where the user left off.
             *
             * The position was already being persisted every few seconds, but this
             * line used to hard-reset it to 0 "to avoid restoring a stale
             * position" — so relaunching after a pause always started the song
             * again from the top, which is the reported bug.
             *
             * The value is clamped against the track's known length: the saved
             * position can exceed it if the file changed, and a position at or
             * past the end would make the track look finished on load. The
             * pending value is held in `restoreSecondsRef` and applied by the
             * engine once the source is actually loaded (a seek before load is
             * silently dropped by the native player).
             */
            const savedPos = typeof data.position === 'number' && Number.isFinite(data.position) ? Math.max(0, data.position) : 0;
            const trackLength = resolved[i].duration || 0;
            const restore = trackLength > 0 ? Math.min(savedPos, Math.max(0, trackLength - 1)) : savedPos;
            positionRef.current = restore;
            restoreSecondsRef.current = restore > 0.5 ? restore : 0;
            setProgress(restore);
            playingRef.current = false;
            sourceRef.current = data.source ?? null;
            setQueue(resolved);
            setIndex(i);
            setSource(data.source ?? null);
            setIsPlaying(false);
          }
          if (Array.isArray(data.folders)) {
            const cleaned = data.folders.filter(
              (f): f is DeviceFolder => !!f && typeof f.uri === 'string' && typeof f.name === 'string',
            );
            foldersRef.current = cleaned;
            setFolders(cleaned);
          }
          if (data.folderScan && typeof data.folderScan === 'object') {
            setFolderScan(data.folderScan as Record<string, FolderScan>);
          }
        }
      } catch {
        /* fresh start */
      } finally {
        if (live) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  /**
   * Auto-hide the toast, unless a finger is on it.
   *
   * The banner is swipeable, and a fixed timer meant a slow reach for it lost the
   * message mid-gesture. `noticeHeld` is set by the toast while a touch is down.
   */
  const [noticeHeld, setNoticeHeld] = useState(false);
  useEffect(() => {
    if (!notice || noticeHeld) return;
    const t = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(t);
  }, [notice, noticeHeld]);

  useEffect(() => {
    if (!handoff) return;
    const t = setTimeout(() => setHandoff(null), 4200);
    return () => clearTimeout(t);
  }, [handoff]);

  /**
   * Sleep-timer clock + periodic resume-position save.
   *
   * This runs while the app is open, so it deliberately stays cheap: 500 ms is
   * plenty for a minutes-long timer, and AsyncStorage is only touched when the
   * playback position actually moved (or audio is playing). The old 100 ms loop
   * wrote to storage every 5 s even while paused with nothing on screen.
   */
  useEffect(() => {
    let lastSave = positionRef.current;
    let saveTick = 0;
    /**
     * Remember where the user was the moment the app leaves the foreground.
     *
     * The 5-second tick below is enough while the app stays open, but iOS can
     * suspend (or the user can close) the app in between ticks. Without this the
     * saved position could lag by up to 5 s — and if the user paused and closed
     * straight away, the position they stopped at was never written at all,
     * which is exactly what "it does not resume where I left off" looks like.
     */
    let lastState = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const leaving = lastState === 'active' && next !== 'active';
      lastState = next;
      if (leaving) void persist();
    });
    const id = setInterval(() => {
      const now = Date.now();
      saveTick += 0.5;

      const sleepNow = sleepRef.current;
      if (sleepNow?.kind === 'minutes' && now >= sleepNow.until) {
        engineRef.current?.pause();
        stopForSleep('Sleep timer ended playback');
      }

      if (saveTick >= 5) {
        saveTick = 0;
        const pos = positionRef.current;
        if (playingRef.current || Math.abs(pos - lastSave) > 0.5) {
          lastSave = pos;
          void persist();
        }
      }
    }, 500);
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [persist, stopForSleep]);

  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      void persist();
    }, 400);
    return () => clearTimeout(t);
  }, [
    hydrated,
    favourites,
    downloads,
    downloadMeta,
    importedTracks,
    userPlaylists,
    folders,
    settings,
    playCounts,
    recents,
    queue,
    index,
    shuffle,
    repeat,
    volume,
    rate,
    eqPreset,
    eqGains,
    output,
    sleepUntil,
    savedPlaylists,
    source,
    lastScan,
    persist,
  ]);

  /**
   * Scan every granted folder, recursively, and import any audio that is not
   * already in the library. This replaced a fake scan that walked a hardcoded
   * "Music / Chrome / WhatsApp" list and added *demo* catalog songs to the
   * library, which is how demo audio ended up next to real files.
   */
  const startSync = useCallback(
    async (mode: 'full' | 'refresh' = 'full') => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      const targets = foldersRef.current;
      if (!targets.length) {
        setSyncing(false);
        syncingRef.current = false;
        flash('Add a folder first — tap Add folder');
        return;
      }
      let added = 0;
      let scanned = 0;
      for (const folder of targets) {
        setScanLabel(folder.name);
        setFolderScan((prev) => ({ ...prev, [folder.id]: { status: 'scanning', found: 0 } }));
        try {
          const deviceDir = new Directory(folder.uri);
          // collect = false on "refresh": same full walk, but existing
          // fingerprints are skipped before copying, which is what makes a
          // manual re-sync cheap.
          const found = scanDirectory(deviceDir);
          const known = new Set(
            importedRef.current.map((t) => t.fingerprint).filter((f): f is string => !!f),
          );
          let folderCount = 0;
          for (const file of found) {
            if (known.has(file.fingerprint)) continue;
            known.add(file.fingerprint);
            try {
              const saved = await persistScannedFile(new File(file.uri), file.fingerprint);
              /**
               * The file's own tags win over its name.
               *
               * A filename is a guess — `Title - Artist` and `Artist - Title` are
               * both common, and videos add noise like "(Official Video)". The
               * tags the user's file actually carries are authoritative, and they
               * are also the only thing that still works after the import copies
               * the file under a generated `scan-<hash>.mp3` name.
               */
              /**
               * Only the header is read (`slice` → Blob), not the whole file: a
               * 40 MB track would otherwise be loaded into memory just to look at
               * the first few kilobytes of it.
               */
              const meta = await resolveIdentity({
                fileName: file.name,
                folderName: folder.name,
                read: async (offset, length) => {
                  const blob = new File(saved.uri).slice(offset, offset + length);
                  return new Uint8Array(await blob.arrayBuffer());
                },
              });
              const entry: ImportedTrack = {
                id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                title: meta.title,
                artist: meta.artist,
                album: meta.album,
                duration: 0,
                uri: saved.uri,
                bytes: saved.bytes,
                at: Date.now(),
                fingerprint: file.fingerprint,
                originalName: file.name,
                year: meta.year,
                track: meta.track,
              };
              importedRef.current = [entry, ...importedRef.current];
              added += 1;
              folderCount += 1;
            } catch {
              // Unreadable file (iCloud not downloaded, revoked access) — skip
              // it rather than aborting the scan of the remaining files.
            }
          }
          scanned += found.length;
          setImportedTracks(importedRef.current);
          setFolderScan((prev) => ({ ...prev, [folder.id]: { status: 'done', found: folderCount } }));
        } catch {
          setFolderScan((prev) => ({ ...prev, [folder.id]: { status: 'done', found: 0 } }));
          flash(`Could not read ${folder.name}`);
        }
      }
      const stamp = Date.now();
      setLastScan(stamp);
      lastScanRef.current = stamp;
      setScanLabel('');
      setSyncing(false);
      syncingRef.current = false;
      if (added > 0) {
        success();
        flash(`Added ${added} song${added === 1 ? '' : 's'} from your folders`);
        mark(`Synced ${added} songs · ${scanned} files scanned`);
      } else if (scanned > 0) {
        flash(`Up to date — ${scanned} files, nothing new`);
        mark(`Library already up to date (${scanned} files scanned)`);
      } else {
        flash('No audio files found in that folder');
      }
      if (!queueRef.current.length && importedRef.current.length) {
        const entries = [...importedRef.current].sort((a, b) => b.at - a.at);
        const songs = entries.map(importedToSong);
        loadQueue(songs, { id: 'tracks', name: 'Tracks', kind: 'tracks' }, false, 0);
      }
    },
    [flash, loadQueue, mark],
  );

  /** Ask iOS for a folder and remember the grant. */
  const addFolder = useCallback(async () => {
    try {
      const picked = await Directory.pickDirectoryAsync();
      if (!picked) return null;
      const uri = picked.uri;
      if (foldersRef.current.some((f) => f.uri === uri)) {
        flash('Folder already added');
        return null;
      }
      const folder: DeviceFolder = {
        id: `f-${Date.now().toString(36)}`,
        name: picked.name || 'Folder',
        uri,
      };
      foldersRef.current = [...foldersRef.current, folder];
      setFolders(foldersRef.current);
      return folder;
    } catch (error) {
      // Cancelling the picker rejects on some iOS versions.
      const message = error instanceof Error ? error.message : '';
      if (!/cancel/i.test(message)) flash('Could not add that folder');
      return null;
    }
  }, [flash]);

  /** Add a folder then immediately scan just it. */
  const addFolderAndScan = useCallback(async () => {
    const folder = await addFolder();
    if (folder) await startSync('refresh');
  }, [addFolder, startSync]);

  const removeFolder = useCallback(
    (id: string) => {
      foldersRef.current = foldersRef.current.filter((f) => f.id !== id);
      setFolders(foldersRef.current);
      setFolderScan((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      void persist();
    }, 400);
    return () => clearTimeout(t);
  }, [
    hydrated,
    favourites,
    downloads,
    downloadMeta,
    importedTracks,
    userPlaylists,
    folders,
    settings,
    playCounts,
    recents,
    queue,
    index,
    shuffle,
    repeat,
    volume,
    rate,
    eqPreset,
    eqGains,
    output,
    sleepUntil,
    savedPlaylists,
    source,
    lastScan,
    persist,
  ]);

  /**
   * Auto-sync on launch. This reads the refs *after* hydration so it runs once
   * with the restored folder grants. Previously it only fired when the library
   * was empty — i.e. never for existing users — and it "scanned" the demo
   * catalog. It now re-walks every granted folder so newly added files appear.
   */
  useEffect(() => {
    if (!hydrated) return;
    if (!settingsRef.current.autoSync) return;
    if (!foldersRef.current.length) return;
    void startSync('refresh');
  }, [hydrated, startSync]);

  const current = queue[index] ?? null;

  useEffect(() => {
    if (!current) return;
    syncNowPlaying();
  }, [current, syncNowPlaying]);

  const playSong = useCallback(
    (song: Song, context?: Song[], src?: QueueSource) => {
      const q = context && context.length ? context : [song];
      const i = Math.max(0, q.findIndex((s) => s.id === song.id));
      loadQueue(q, src ?? { id: 'tracks', name: 'Tracks', kind: 'tracks' }, true, i);
    },
    [loadQueue],
  );

  const playAll = useCallback(
    (songs: Song[], src: QueueSource, shuf = false) => {
      const list = shuf ? shuffleArr(songs) : [...songs];
      loadQueue(list, src, true, 0);
      if (shuf) {
        orderRef.current = songs;
        setShuffle(true);
      }
    },
    [loadQueue],
  );

  const toggle = useCallback(() => {
    if (!queueRef.current.length) {
      flash('Pick a song to play');
      return;
    }
    const engine = ensureEngine();
    const nextPlaying = !playingRef.current;
    playingRef.current = nextPlaying;
    setIsPlaying(nextPlaying);
    if (nextPlaying) {
      /**
       * Activate the session *before* asking for sound — and let it finish.
       *
       * Play is issued once activation settles, not before it starts. Firing
       * `play()` into a session that is still activating is the race that
       * produced a track labelled "playing" with no audible output: AVFoundation
       * accepts the command, then streams into a session the mute switch gates.
       * The wait is bounded inside the session (each attempt has a ceiling), so
       * this cannot hang; on failure the play still goes ahead — a stale session
       * often works — and the error is shown rather than swallowed.
       */
      void getSession()
        .prepareForPlayback()
        .then((ok) => {
          if (!ok) setAudioError('Audio session: could not activate — check the ringer switch and try again');
        })
        .catch(() => undefined)
        .finally(() => {
          // The user may have paused again while we were waiting.
          if (playingRef.current) engine.play();
        });
      const song = queueRef.current[indexRef.current];
      if (song && positionRef.current < 0.4) remember(song.id);
      syncNowPlaying();
      mark(`Playing ${song?.title ?? ''}`);
    } else {
      engine.pause();
      mark('Paused');
    }
  }, [ensureEngine, flash, getSession, mark, remember, syncNowPlaying]);

  const next = useCallback(() => {
    if (!queueRef.current.length) return;
    if (indexRef.current < queueRef.current.length - 1) {
      goIndex(indexRef.current + 1, 'Now playing');
      return;
    }
    finishQueue('skip');
  }, [finishQueue, goIndex]);

  const prev = useCallback(() => {
    if (!queueRef.current.length) return;
    if (positionRef.current > 3) {
      positionRef.current = 0;
      engineRef.current?.seekTo(0);
      notify();
      return;
    }
    if (indexRef.current > 0) goIndex(indexRef.current - 1, 'Back to');
    else {
      positionRef.current = 0;
      engineRef.current?.seekTo(0);
      notify();
    }
  }, [goIndex, notify]);

  const seekTo = useCallback(
    (sec: number) => {
      // The engine's loaded length wins over the queue entry: an imported track
      // carries a placeholder duration until the native player reports the real
      // one, and clamping to that placeholder collapsed every seek to ~0s.
      const engine = engineRef.current;
      const { target } = clampSeek(sec, {
        // The engine is the only component that knows whether what is loaded is a
        // real file, and how long it actually is.
        realFile: engine?.isRealFile ?? false,
        nativeDuration: engine?.nativeDuration ?? 0,
        trackDuration: engine?.duration || durationRef.current || queueRef.current[indexRef.current]?.duration || 0,
      });
      positionRef.current = target;
      setProgress(target);
      engineRef.current?.seekTo(target);
      notify();
    },
    [notify],
  );

  const skipBy = useCallback(
    (sec: number) => {
      const engine = engineRef.current;
      /**
       * Let the engine place the playhead, then mirror what it actually did.
       *
       * This used to advance the stored position by `sec` unconditionally and
       * tell the engine separately. Two things were wrong with that:
       *
       *   • At the end of a track the engine clamps the seek, but the ref still
       *     moved — so "+15" on the last seconds showed a time past the end, and
       *     the next seek started from a position the audio was never at.
       *   • The ref and the engine each added `sec` to their own idea of the
       *     position; once they drifted, every skip compounded the error.
       *
       * The engine owns the playhead, so it goes first and the ref follows.
       */
      if (engine) {
        engine.skipBy(sec);
        positionRef.current = engine.position;
      } else {
        positionRef.current = Math.min(
          queueRef.current[indexRef.current]?.duration ?? 0,
          Math.max(0, positionRef.current + sec),
        );
      }
      setProgress(positionRef.current);
      notify();
    },
    [notify],
  );

  const toggleShuffle = useCallback(() => {
    const q = queueRef.current;
    const i = indexRef.current;
    if (!q.length) return;
    if (!shuffleRef.current) {
      const cur = q[i];
      const before = q.slice(0, i);
      const after = shuffleArr(q.slice(i + 1));
      const nextQ = [...before, cur, ...after];
      orderRef.current = q;
      queueRef.current = nextQ;
      indexRef.current = i;
      setQueue(nextQ);
      setIndex(i);
      setShuffle(true);
      flash('Shuffle on');
    } else {
      const cur = q[i];
      const orig = orderRef.current ?? q;
      const ni = Math.max(0, orig.findIndex((s) => s.id === cur?.id));
      queueRef.current = orig;
      indexRef.current = ni;
      setQueue(orig);
      setIndex(ni);
      setShuffle(false);
      orderRef.current = null;
      flash('Shuffle off');
    }
  }, [flash]);

  const applyRepeat = useCallback(
    (mode: RepeatMode) => {
      setRepeat(mode);
      repeatRef.current = mode;
      flash(mode === 'off' ? 'Repeat off' : mode === 'one' ? 'Repeat 1 song' : 'Repeat whole playlist');
    },
    [flash],
  );

  /**
   * Shuffle → repeat-one → repeat-all → off, in one control.
   *
   * The player had a separate Shuffle toggle plus two "repeat" buttons ("1 song"
   * and "All") crowded above the seek bar. Four mutually-exclusive playback modes
   * should be one cycling button, which is also how a single 44pt target stays
   * comfortably tappable.
   */
  const cyclePlayMode = useCallback(() => {
    const mode = repeatRef.current;
    if (shuffleRef.current) {
      // Shuffle is a *queue order*, not a flag, so leaving it has to restore the
      // original order — `toggleShuffle` already owns that and the repeat path.
      toggleShuffle();
      applyRepeat('one');
    } else if (mode === 'one') {
      applyRepeat('all');
    } else if (mode === 'all') {
      applyRepeat('off');
    } else {
      toggleShuffle();
    }
  }, [applyRepeat, toggleShuffle]);

  const setRepeatMode = useCallback(
    (mode: RepeatMode) => {
      applyRepeat(repeatRef.current === mode ? 'off' : mode);
    },
    [applyRepeat],
  );

  const toggleFavourite = useCallback(
    (id: string) => {
      setFavourites((prev) => {
        const has = prev.includes(id);
        flash(has ? 'Removed from Favourites' : 'Added to Favourites');
        return has ? prev.filter((x) => x !== id) : [id, ...prev];
      });
    },
    [flash],
  );

  const isFav = useCallback((id: string) => favourites.includes(id), [favourites]);

  const setVolume = useCallback((v: number) => setVolumeState(Math.min(1, Math.max(0, v))), []);
  const setRate = useCallback((r: number) => setRateState(Math.min(2, Math.max(0.5, r))), []);

  const setScreenOff = useCallback(
    (v: boolean) => {
      screenOffRef.current = v;
      setScreenOffState(v);
      if (v && !settingsRef.current.playInBackground) {
        playingRef.current = false;
        setIsPlaying(false);
        engineRef.current?.pause();
        mark('Display asleep · playback paused');
        flash('Background playback is off');
        return;
      }
      mark(v ? 'Display asleep · songs keep advancing' : 'Display awake');
    },
    [flash, mark],
  );

  /**
   * iOS owns audio routing — an app cannot select AirPods over a speaker. This
   * only records what the user reports using, so the mini player can label it;
   * it is deliberately *not* a claim that playback was re-routed.
   */
  const setOutput = useCallback((id: OutputId) => {
    setOutputState(id);
  }, []);

  /**
   * Rebuild the audio session from scratch.
   *
   * Every automatic recovery path lives inside a process that may itself be in
   * a bad state — a session deactivated by another player, a route stuck on an
   * earpiece, an interruption the system never closed. This is the manual
   * override: deactivate, throw the native players away, rebuild them, apply the
   * mode and re-activate. It is what a kill-and-relaunch does, without the
   * relaunch.
   */
  const restartAudio = useCallback(async () => {
    const wasPlaying = playingRef.current;
    try {
      setAudioError(null);
      const session = getSession();
      await session.shutdown();
      engineRef.current?.release();
      engineRef.current = null;
      setEngineReady(false);
      const engine = ensureEngine();
      /**
       * Every exit says something.
       *
       * The first version returned silently when the queue was empty or a file
       * was missing, so a user tapping "Restart audio" on an idle app got no
       * confirmation at all and could only assume it had failed. The session is
       * rebuilt in those cases too — it is the *session* being fixed, not the
       * current track — so the message states exactly that.
       */
      const song = queueRef.current[indexRef.current];
      const src = sourceForSong(song);
      if (src) {
        engine.setVolume(volumeRef.current);
        engine.setRate(rateRef.current);
        engine.load(src, false, song?.duration ?? 0);
      }
      const ok = await session.prepareForPlayback();
      if (!ok) {
        setAudioError('Audio session: still unavailable — try restarting the app');
        return;
      }
      if (src && wasPlaying) {
        playingRef.current = true;
        setIsPlaying(true);
        engine.play();
      }
      flash(src ? 'Audio restarted' : 'Audio session restarted');
    } catch (error) {
      setAudioError(`Audio session: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [ensureEngine, flash, getSession, sourceForSong]);

  const dismissAudioError = useCallback(() => setAudioError(null), []);

  const setEq = useCallback((preset: string, gains: number[]) => {
    setEqPreset(preset);
    setEqGains(gains);
  }, []);

  const download = useCallback(
    (song: Song) => {
      if (downloadsRef.current.includes(song.id)) {
        flash('Already on this iPhone');
        return;
      }
      if (inProgressRef.current[song.id] != null) return;
      if (song.origin === 'local' || song.fileUri) {
        setDownloads((prev) => [...new Set([...prev, song.id])]);
        flash(`${song.title} is on this iPhone`);
        return;
      }
      setInProgress((prev) => ({ ...prev, [song.id]: 0.02 }));
      flash(`Downloading ${song.title}`);
      void downloadSong(song, {
        onProgress: (ratio) => {
          // Real byte progress from the file copy — keep it below 1.0 until the
          // entry is committed to the store so the row cannot look finished early.
          const shown = Math.min(0.98, Math.max(0.02, ratio));
          inProgressRef.current = { ...inProgressRef.current, [song.id]: shown };
          setInProgress((prev) => (prev[song.id] == null ? prev : { ...prev, [song.id]: shown }));
        },
        onDone: (entry) => {
          setInProgress((prev) => {
            const next = { ...prev };
            delete next[song.id];
            return next;
          });
          inProgressRef.current = { ...inProgressRef.current };
          delete inProgressRef.current[song.id];
          setDownloads((prev) => [...new Set([...prev, song.id])]);
          setDownloadMeta((prev) => ({ ...prev, [song.id]: entry }));
          success();
          flash(`Downloaded ${song.title}`);
          mark(`Downloaded ${song.title}`);
        },
        onError: (message) => {
          setInProgress((prev) => {
            const next = { ...prev };
            delete next[song.id];
            return next;
          });
          setDownloadMeta((prev) => ({
            ...prev,
            [song.id]: { id: song.id, status: 'failed', error: message, at: Date.now() },
          }));
          flash(`Could not download ${song.title}`);
        },
      });
    },
    [flash, mark],
  );

  const removeDownload = useCallback(
    (id: string) => {
      const meta = downloadMetaRef.current[id];
      if (meta?.uri) void removeLocalFile(meta.uri);
      setDownloads((prev) => prev.filter((x) => x !== id));
      setDownloadMeta((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      cancelDownload(id);
      flash('Removed download');
    },
    [flash],
  );

  const addImported = useCallback(
    (track: Omit<ImportedTrack, 'id' | 'at'> & { id?: string }) => {
      const id = track.id ?? `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      // De-duplicate on the source fingerprint when we have one: the sandbox uri
      // is regenerated per import, so comparing uris let the same file in twice.
      const dup = importedRef.current.some((t) =>
        track.fingerprint ? t.fingerprint === track.fingerprint : t.uri === track.uri,
      );
      if (dup) {
        flash('Already in your library');
        return null;
      }
      const entry: ImportedTrack = {
        id,
        title: track.title.trim() || 'Untitled',
        artist: track.artist.trim() || 'Unknown Artist',
        album: track.album.trim() || 'Imported',
        duration: Math.max(1, Math.round(track.duration || 0)),
        uri: track.uri,
        bytes: track.bytes,
        at: Date.now(),
        fingerprint: track.fingerprint,
      };
      importedRef.current = [entry, ...importedRef.current];
      setImportedTracks(importedRef.current);
      flash(`Added ${entry.title}`);
      mark(`Imported ${entry.title}`);
      return {
        id,
        title: entry.title,
        artist: entry.artist,
        album: entry.album,
        albumId: 'imported',
        duration: entry.duration,
        artwork: '',
        fallback: '#14121c',
        genre: 'Local Files',
        year: new Date(entry.at).getFullYear(),
        origin: 'local' as const,
        folder: 'imported',
        fileUri: entry.uri,
      };
    },
    [flash, mark],
  );

  const removeImported = useCallback(
    (id: string) => {
      if (queueRef.current.some((s) => s.id === id)) {
        flash('Cannot remove a song that is playing');
        return;
      }
      const track = importedRef.current.find((t) => t.id === id);
      importedRef.current = importedRef.current.filter((t) => t.id !== id);
      setImportedTracks(importedRef.current);
      setUserPlaylists((prev) => prev.map((p) => ({ ...p, songIds: p.songIds.filter((x) => x !== id) })));
      setFavourites((prev) => prev.filter((x) => x !== id));
      // Removing an import must also reclaim its bytes: the copied file was
      // previously orphaned in Documents/imports for the life of the install.
      if (track?.uri) void removeLocalFile(track.uri);
      flash('Removed from library');
    },
    [flash],
  );

  /** Bulk: add many songs to a playlist in one state update. */
  const addManyToPlaylist = useCallback(
    (playlistId: string, ids: string[]) => {
      const pl = userRef.current.find((p) => p.id === playlistId);
      if (!pl) {
        flash('Create a playlist first');
        return;
      }
      const fresh = ids.filter((id) => !pl.songIds.includes(id));
      if (!fresh.length) {
        flash('Already in that playlist');
        return;
      }
      setUserPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, songIds: [...p.songIds, ...fresh] } : p)),
      );
      flash(`Added ${fresh.length} song${fresh.length === 1 ? '' : 's'} to ${pl.name}`);
    },
    [flash],
  );

  /** Bulk favourite/unfavourite. */
  const favouriteMany = useCallback(
    (ids: string[], on: boolean) => {
      if (!ids.length) return;
      setFavourites((prev) => {
        if (on) {
          const next = [...prev];
          for (const id of ids) if (!next.includes(id)) next.unshift(id);
          return next;
        }
        return prev.filter((x) => !ids.includes(x));
      });
      flash(on ? `Added ${ids.length} to Favourites` : `Removed ${ids.length} from Favourites`);
    },
    [flash],
  );

  /**
   * Bulk delete. Removes library entries, playlist membership and favourites,
   * and only then reclaims the copied bytes — the old single-song path refused
   * to delete whatever was currently playing, so a bulk delete has to stop
   * playback first if the queue contains one of the targets.
   */
  const deleteSongs = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      const tracks = importedRef.current.filter((t) => set.has(t.id));
      if (!tracks.length) {
        flash('Those songs are not in your library');
        return;
      }
      // Drop the queue entries rather than blocking the delete.
      if (queueRef.current.some((s) => set.has(s.id))) {
        const remaining = queueRef.current.filter((s) => !set.has(s.id));
        queueRef.current = remaining;
        setQueue(remaining);
        const nextIndex = Math.min(indexRef.current, Math.max(0, remaining.length - 1));
        indexRef.current = nextIndex;
        setIndex(nextIndex);
        if (!remaining.length) {
          playingRef.current = false;
          setIsPlaying(false);
          engineRef.current?.pause();
        }
      }
      importedRef.current = importedRef.current.filter((t) => !set.has(t.id));
      setImportedTracks(importedRef.current);
      setUserPlaylists((prev) => prev.map((p) => ({ ...p, songIds: p.songIds.filter((x) => !set.has(x)) })));
      setFavourites((prev) => prev.filter((x) => !set.has(x)));
      for (const t of tracks) void removeLocalFile(t.uri);
      flash(`Deleted ${tracks.length} song${tracks.length === 1 ? '' : 's'}`);
      mark(`Deleted ${tracks.length} song${tracks.length === 1 ? '' : 's'}`);
    },
    [flash, mark],
  );

  const createPlaylist = useCallback(
    (name: string, songIds: string[]) => {
      const id = `pl-${Date.now()}`;
      const pl: Playlist = {
        id,
        name: name.trim() || 'New Playlist',
        description: 'Made by you',
        songIds: [...new Set(songIds)],
        kind: 'user',
      };
      setUserPlaylists((prev) => [pl, ...prev]);
      flash(`Created ${pl.name}`);
      return id;
    },
    [flash],
  );

  const addToPlaylist = useCallback(
    (playlistId: string, songId: string) => {
      const pl = userRef.current.find((p) => p.id === playlistId);
      if (!pl) {
        flash('Create a playlist first');
        return;
      }
      if (pl.songIds.includes(songId)) {
        flash('Already in that playlist');
        return;
      }
      setUserPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, songIds: [...p.songIds, songId] } : p)),
      );
      flash(`Added to ${pl.name}`);
    },
    [flash],
  );

  const removeFromPlaylist = useCallback((playlistId: string, songId: string) => {
    setUserPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, songIds: p.songIds.filter((id) => id !== songId) } : p)),
    );
  }, []);

  const deletePlaylist = useCallback(
    (id: string) => {
      setUserPlaylists((prev) => prev.filter((p) => p.id !== id));
      setSavedPlaylists((prev) => prev.filter((x) => x !== id));
      flash('Playlist deleted');
    },
    [flash],
  );

  const toggleSavedPlaylist = useCallback(
    (id: string) => {
      setSavedPlaylists((prev) => {
        const has = prev.includes(id);
        flash(has ? 'Removed from saved' : 'Saved playlist');
        return has ? prev.filter((x) => x !== id) : [id, ...prev];
      });
    },
    [flash],
  );

  const setSleep = useCallback(
    (mode: '15' | '30' | '45' | '60' | 'track' | 'playlist' | null) => {
      if (!mode) {
        sleepRef.current = null;
        setSleepState(null);
        setSleepUntil(null);
        flash('Sleep timer off');
        return;
      }
      if (mode === 'track' || mode === 'playlist') {
        const nextMode: SleepMode = { kind: mode };
        sleepRef.current = nextMode;
        setSleepState(nextMode);
        setSleepUntil(null);
        flash(mode === 'track' ? 'Stops at end of track' : 'Stops at end of playlist');
        return;
      }
      const minutes = Number(mode);
      const nextMode: SleepMode = { kind: 'minutes', minutes, until: Date.now() + minutes * 60000 };
      sleepRef.current = nextMode;
      setSleepState(nextMode);
      flash(`Sleep timer ${minutes} min`);
      // A timer that outlives the session should still stop what is playing
      // later, so record the deadline alongside the other persisted state.
      setSleepUntil(nextMode.until);
    },
    [flash],
  );

  const previewHandoff = useCallback(() => {
    const q = queueRef.current;
    if (!q.length) {
      flash('Play a playlist first');
      return;
    }
    const last = q.length - 1;
    indexRef.current = last;
    setIndex(last);
    /**
     * Land four seconds before the end so the handoff is audible.
     *
     * `duration` on an imported track starts at 1 s before the engine measures
     * the file, and `1 - 4` clamped to 0 would "preview" the opening seconds
     * instead of the ending. The engine only seeks usefully once it knows a
     * length, so this defers to it and does nothing when there is nothing to
     * measure yet.
     */
    const measured = engineRef.current?.duration ?? 0;
    const length = measured > 0 ? measured : q[last].duration;
    positionRef.current = length > 8 ? length - 4 : 0;
    playingRef.current = true;
    setIsPlaying(true);
    setPlayerSource(last, true);
    if (positionRef.current > 0) engineRef.current?.seekTo(positionRef.current);
    notify();
    mark('Previewing playlist handoff');
    flash('Handoff in a few seconds');
  }, [flash, mark, notify, setPlayerSource]);

  const playNext = useCallback(
    (song: Song) => {
      const q = [...queueRef.current];
      if (!q.length) {
        loadQueue([song], { id: 'queue', name: 'Queue', kind: 'tracks' }, true, 0);
        return;
      }
      const i = indexRef.current;
      q.splice(i + 1, 0, song);
      queueRef.current = q;
      // While shuffled, the restore order is the pre-shuffle queue; append so
      // switching shuffle off keeps the track instead of dropping it.
      if (orderRef.current) orderRef.current = [...orderRef.current, song];
      setQueue(q);
      flash('Playing next');
    },
    [flash, loadQueue],
  );

  const enqueue = useCallback(
    (song: Song) => {
      const q = [...queueRef.current, song];
      queueRef.current = q;
      if (orderRef.current) orderRef.current = [...orderRef.current, song];
      setQueue(q);
      if (!sourceRef.current) setSource({ id: 'queue', name: 'Queue', kind: 'tracks' });
      flash('Added to queue');
    },
    [flash],
  );

  const removeFromQueue = useCallback(
    (at: number) => {
      const q = queueRef.current;
      if (at < 0 || at >= q.length || q.length <= 1) return;
      const removingCurrent = at === indexRef.current;
      const nextQ = q.filter((_, i) => i !== at);
      const ni = removingCurrent
        ? Math.min(indexRef.current, nextQ.length - 1)
        : at < indexRef.current
          ? indexRef.current - 1
          : indexRef.current;
      queueRef.current = nextQ;
      indexRef.current = ni;
      setQueue(nextQ);
      setIndex(ni);
      // `indexRef` now points at the new current row; the old code compared
      // against the *updated* ref, so removing the current track never reloaded.
      if (removingCurrent) setPlayerSource(ni, playingRef.current);
      // Keep the un-shuffle restore order in step so "Shuffle off" does not
      // resurrect the removed track.
      const removed = q[at];
      if (orderRef.current && removed) {
        const kept = orderRef.current.filter((s) => s.id !== removed.id);
        orderRef.current = kept.length ? kept : null;
      }
      flash('Removed from queue');
    },
    [flash, setPlayerSource],
  );

  const clearQueue = useCallback(() => {
    if (!queueRef.current.length) return;
    const wasPlaying = playingRef.current;
    queueRef.current = [];
    indexRef.current = 0;
    playingRef.current = false;
    positionRef.current = 0;
    orderRef.current = null;
    setQueue([]);
    setIndex(0);
    setIsPlaying(false);
    setProgress(0);
    // Stop the native player too, otherwise the loop keeps sounding after the
    // queue view is empty and the mini player has disappeared.
    engineRef.current?.pause();
    engineRef.current?.clearLockScreen();
    flash(wasPlaying ? 'Queue cleared · playback stopped' : 'Queue cleared');
  }, [flash]);

  const subscribe = useCallback((fn: (pos: number) => void) => {
    listeners.current.add(fn);
    fn(positionRef.current);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const getPosition = useCallback(() => positionRef.current, []);

  const updateSettings = useCallback((p: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...p }));
  }, []);

  const setSeeking = useCallback((v: boolean) => {
    seekingRef.current = v;
  }, []);

  const resolve = useCallback(
    (playlist: Playlist) => {
      if (playlist.kind === 'smart') {
        if (playlist.id === 'smart-fav')
          return favourites.map((id) => resolveAnyId(id, importedTracks)).filter(isSong);
        if (playlist.id === 'smart-recent')
          return recents.map((id) => resolveAnyId(id, importedTracks)).filter(isSong);
        if (playlist.id === 'smart-played') {
          return Object.entries(playCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => resolveAnyId(id, importedTracks))
            .filter(isSong);
        }
        return [];
      }
      return playlist.songIds
        .map((id) => resolveAnyId(id, importedTracks))
        .filter((s): s is Song => !!s);
    },
    [downloads, favourites, importedTracks, playCounts, recents],
  );

  const value: PlayerApi = {
    hydrated,
    library,
    online: ONLINE_SONGS,
    imported: importedSongs,
    allSongs,
    playlists,
    favourites,
    downloads,
    downloadMeta,
    inProgress,
    importedCount: importedTracks.length,
    savedPlaylists,
    settings,
    queue,
    index,
    current,
    isPlaying,
    isBuffering,
    shuffle,
    repeat,
    volume,
    rate,
    screenOff,
    output,
    eqPreset,
    eqGains,
    source,
    activity,
    sleep,
    handoff,
    notice,
    dismissNotice: () => setNotice(null),
    holdNotice: setNoticeHeld,
    syncing,
    scanLabel,
    folderScan,
    lastScan,
    playCounts,
    recents,
    progress,
    duration,
    durationFor,
    audioError,
    restartAudio,
    dismissAudioError,
    flash,
    updateSettings,
    playSong,
    playAll,
    toggle,
    next,
    prev,
    seekTo,
    skipBy,
    toggleShuffle,
    cyclePlayMode,
    setRepeatMode,
    toggleFavourite,
    isFav,
    setVolume,
    setRate,
    setScreenOff,
    setOutput,
    setEq,
    download,
    removeDownload,
    createPlaylist,
    addToPlaylist,
    removeFromPlaylist,
    deletePlaylist,
    toggleSavedPlaylist,
    startSync,
    folders,
    addFolder,
    addFolderAndScan,
    removeFolder,
    addManyToPlaylist,
    favouriteMany,
    deleteSongs,
    setSleep,
    previewHandoff,
    peekNext: computeNext,
    resolve,
    setSeeking,
    playNext,
    enqueue,
    removeFromQueue,
    clearQueue,
    subscribe,
    getPosition,
    clearHandoff: () => setHandoff(null),
    addImported,
    removeImported,
    playPause: toggle,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePlayer outside provider');
  return ctx;
}

/** Subscribe to the 100ms position ticker without re-rendering the whole tree. */
export function usePlaybackPosition() {
  const { subscribe, getPosition, current } = usePlayer();
  const [pos, setPos] = useState(getPosition);
  useEffect(() => {
    setPos(getPosition());
    return subscribe(setPos);
  }, [current?.id, getPosition, subscribe]);
  return pos;
}

