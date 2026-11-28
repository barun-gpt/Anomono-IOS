import AsyncStorage from '@react-native-async-storage/async-storage';
import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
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
import { BUILT_IN, FOLDERS, LOCAL_SONGS, ONLINE_SONGS, getSong } from './catalog';
import { presetById } from './eq';
import { setHapticsEnabled, success } from './haptics';
import { cancelDownload, downloadSong, removeLocalFile } from './downloads';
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
  playInBackground: true,
  autoNextPlaylist: true,
  crossfade: false,
  sort: 'added',
  haptics: true,
};

export interface ImportedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
  bytes: number;
  at: number;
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

function sanitizeImported(value: unknown): ImportedTrack[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (t): t is ImportedTrack =>
      !!t &&
      typeof t === 'object' &&
      typeof (t as ImportedTrack).id === 'string' &&
      typeof (t as ImportedTrack).uri === 'string',
  );
}

interface Persist {
  favourites: string[];
  downloads: string[];
  downloadMeta: DownloadEntry[];
  imported: ImportedTrack[];
  userPlaylists: Playlist[];
  syncedIds: string[];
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
    year: new Date(t.at).getFullYear(),
    origin: 'local',
    folder: 'imported',
    fileUri: t.uri,
  };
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
  syncing: boolean;
  scanLabel: string;
  folderScan: Record<string, FolderScan>;
  lastScan: number | null;
  playCounts: Record<string, number>;
  recents: string[];
  progress: number;
  duration: number;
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
  cycleRepeat: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleFavourite: (id: string) => void;
  isFav: (id: string) => boolean;
  setVolume: (v: number) => void;
  setRate: (r: number) => void;
  setScreenOff: (v: boolean) => void;
  setOutput: (id: OutputId) => void;
  setEq: (preset: string, gains: number[]) => void;
  download: (song: Song) => void;
  removeDownload: (id: string) => void;
  createPlaylist: (name: string, songIds: string[]) => string;
  addToPlaylist: (playlistId: string, songId: string) => void;
  removeFromPlaylist: (playlistId: string, songId: string) => void;
  deletePlaylist: (id: string) => void;
  toggleSavedPlaylist: (id: string) => void;
  startSync: (mode?: 'full' | 'refresh') => Promise<void>;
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
  const [syncedIds, setSyncedIds] = useState<string[]>([]);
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
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  const queueRef = useRef<Song[]>([]);
  const indexRef = useRef(0);
  const playingRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const screenOffRef = useRef(false);
  const settingsRef = useRef(settings);
  const sourceRef = useRef<QueueSource | null>(null);
  const positionRef = useRef(0);
  const seekingRef = useRef(false);
  const listeners = useRef(new Set<(n: number) => void>());
  const orderRef = useRef<Song[] | null>(null);
  const favRef = useRef<string[]>([]);
  const recentsRef = useRef<string[]>([]);
  const countsRef = useRef<Record<string, number>>({});
  const downloadsRef = useRef<string[]>([]);
  const downloadMetaRef = useRef<Record<string, DownloadEntry>>({});
  const importedRef = useRef<ImportedTrack[]>([]);
  const syncedRef = useRef<string[]>([]);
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
  const engineRef = useRef<AudioEngine | null>(null);

  const playlists = useMemo(() => [...BUILT_IN, ...userPlaylists], [userPlaylists]);
  const importedSongs = useMemo<Song[]>(() => importedTracks.map(importedToSong), [importedTracks]);
  const library = useMemo(
    () => [...LOCAL_SONGS.filter((s) => syncedIds.includes(s.id)), ...importedSongs],
    [importedSongs, syncedIds],
  );
  const allSongs = useMemo(() => [...library, ...ONLINE_SONGS], [library]);

  playlistsRef.current = playlists;
  settingsRef.current = settings;
  favRef.current = favourites;
  recentsRef.current = recents;
  countsRef.current = playCounts;
  downloadsRef.current = downloads;
  downloadMetaRef.current = downloadMeta;
  importedRef.current = importedTracks;
  syncedRef.current = syncedIds;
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

  /** Resolve a song to something the audio engine can play (a file uri or loop index). */
  const sourceForSong = useCallback((song?: Song | null) => {
    if (!song) return null;
    const local = downloadMetaRef.current[song.id];
    if (local?.status === 'downloaded' && local.uri) return local.uri;
    if (song.fileUri) return song.fileUri;
    return String(loopIndexFor(song));
  }, []);

  const resolveFromRefs = useCallback(
    (p: Playlist): Song[] => {
      const synced = new Set(syncedRef.current);
      if (p.kind === 'smart') {
        if (p.id === 'smart-fav') return favRef.current.map(getSong).filter(isSong);
        if (p.id === 'smart-recent') return recentsRef.current.map(getSong).filter(isSong);
        if (p.id === 'smart-played') {
          return Object.entries(countsRef.current)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => getSong(id))
            .filter(isSong);
        }
        if (p.id === 'smart-downloads') return downloadsRef.current.map(getSong).filter(isSong);
        return [];
      }
      return p.songIds
        .map((id) => {
          const imported = importedRef.current.find((t) => t.id === id);
          return imported ? importedToSong(imported) : getSong(id);
        })
        .filter((s): s is Song => !!s && (s.origin === 'online' || !!s.fileUri || synced.has(s.id)));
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
      setPlayerSource(0);
      notify();
      if (autoplay) {
        remember(songs[i].id);
        mark(`${verb ?? 'Now playing'} ${songs[i].title}`);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flash, mark, notify, remember, sourceForSong],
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
      notify();
      remember(q[i].id);
      mark(`${verb} ${q[i].title}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mark, notify, remember, sourceForSong],
  );

  const stopAtEnd = useCallback(() => {
    playingRef.current = false;
    setIsPlaying(false);
    const song = queueRef.current[indexRef.current];
    positionRef.current = song?.duration ?? 0;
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
        setDuration(dur);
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
          engineRef.current?.play();
          mark('Resumed from lock screen');
        } else {
          engineRef.current?.pause();
          mark('Paused from lock screen');
        }
      },
    });
    engineRef.current = engine;
    return engine;
  }, [mark, notify]);

  const setPlayerSource = useCallback(
    (i: number, autoplay = playingRef.current) => {
      const song = queueRef.current[i];
      const src = sourceForSong(song);
      if (!src) return;
      const engine = ensureEngine();
      engine.setVolume(volumeRef.current);
      engine.setRate(rateRef.current);
      engine.load(src, autoplay, song?.duration ?? 0);
    },
    [ensureEngine, sourceForSong],
  );

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
      allowsRecording: false,
    }).catch(() => {});
    return () => {
      shutDown.current = true;
      engineRef.current?.release();
      engineRef.current = null;
      void setIsAudioActiveAsync(false).catch(() => {});
    };
  }, []);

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
      syncedIds: syncedRef.current,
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
          setSyncedIds(strArray(data.syncedIds));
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
          const pool = [...LOCAL_SONGS, ...ONLINE_SONGS, ...imported.map(importedToSong)];
          // Imported tracks are not in the static catalog, so resolving only
          // against LOCAL_SONGS/ONLINE_SONGS silently dropped them from the
          // restored queue (and the queue could end up empty).
          const resolved = (strArray(data.queueIds) ?? [])
            .map((id) => pool.find((s) => s.id === id))
            .filter(isSong);
          if (resolved.length) {
            const i = Math.min(Math.max(0, data.index ?? 0), resolved.length - 1);
            queueRef.current = resolved;
            indexRef.current = i;
            positionRef.current = 0; // never restore a stale position; start clean
            playingRef.current = false;
            sourceRef.current = data.source ?? null;
            setQueue(resolved);
            setIndex(i);
            setSource(data.source ?? null);
            setIsPlaying(false);
          }
          if (Array.isArray(data.syncedIds)) {
            const scan: Record<string, FolderScan> = {};
            for (const folder of FOLDERS) {
              const found = LOCAL_SONGS.filter((s) => s.folder === folder.id && data.syncedIds?.includes(s.id)).length;
              if (found) scan[folder.id] = { status: 'done', found };
            }
            setFolderScan(scan);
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

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(t);
  }, [notice]);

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
    return () => clearInterval(id);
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
    syncedIds,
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

  const startSync = useCallback(
    async (mode: 'full' | 'refresh' = 'full') => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      const foundBefore = syncedRef.current.length;
      const synced = new Set(syncedRef.current);
      let added = 0;
      for (const folder of FOLDERS) {
        setScanLabel(folder.name);
        setFolderScan((prev) => ({
          ...prev,
          [folder.id]: { status: 'scanning', found: prev[folder.id]?.found ?? 0 },
        }));
        // Small deliberate beat so the folder-by-folder progress reads clearly;
        // the "library" here is the bundled demo catalog, not a device scan.
        await new Promise((r) => setTimeout(r, mode === 'full' ? 220 : 120));
        const adding = LOCAL_SONGS.filter((s) => {
          if (s.folder !== folder.id || synced.has(s.id)) return false;
          if (mode === 'full') return s.wave !== 2;
          return s.wave === 2;
        });
        adding.forEach((s) => synced.add(s.id));
        added += adding.length;
        const nextIds = [...synced];
        syncedRef.current = nextIds;
        setSyncedIds(nextIds);
        const found = LOCAL_SONGS.filter((s) => s.folder === folder.id && synced.has(s.id)).length;
        setFolderScan((prev) => ({ ...prev, [folder.id]: { status: 'done', found } }));
      }
      const stamp = Date.now();
      setLastScan(stamp);
      lastScanRef.current = stamp;
      setScanLabel('');
      setSyncing(false);
      syncingRef.current = false;
      if (added > 0) {
        flash(`Added ${added} demo song${added === 1 ? '' : 's'} to the library`);
        mark(`Synced ${added} songs across ${FOLDERS.length} folders`);
      } else if (foundBefore > 0) {
        flash('Demo library is up to date');
      }
      if (!queueRef.current.length) {
        const neon = playlistsRef.current.find((p) => p.id === 'neon-hour');
        if (neon) {
          const songs = resolveFromRefs(neon);
          if (songs.length) loadQueue(songs, { id: neon.id, name: neon.name, kind: neon.kind }, false, 0);
        }
      }
    },
    [flash, loadQueue, mark, resolveFromRefs],
  );

  useEffect(() => {
    if (!hydrated) return;
    // Never re-scan a library that survived a relaunch: reading the refs here (after
    // the hydration state has been applied) avoids a duplicate scan on every boot.
    if (settingsRef.current.autoSync && syncedRef.current.length === 0 && importedRef.current.length === 0) {
      void startSync('full');
    }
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
      engine.play();
      const song = queueRef.current[indexRef.current];
      if (song && positionRef.current < 0.4) remember(song.id);
      syncNowPlaying();
      mark(`Playing ${song?.title ?? ''}`);
    } else {
      engine.pause();
      mark('Paused');
    }
  }, [ensureEngine, flash, mark, remember, syncNowPlaying]);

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
      const dur = queueRef.current[indexRef.current]?.duration ?? 0;
      const target = Math.min(dur, Math.max(0, sec));
      positionRef.current = target;
      setProgress(target);
      engineRef.current?.seekTo(target);
      notify();
    },
    [notify],
  );

  const skipBy = useCallback(
    (sec: number) => {
      positionRef.current = Math.min(
        queueRef.current[indexRef.current]?.duration ?? 0,
        Math.max(0, positionRef.current + sec),
      );
      engineRef.current?.skipBy(sec);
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

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    applyRepeat(order[(order.indexOf(repeatRef.current) + 1) % order.length]);
  }, [applyRepeat]);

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
      if (importedRef.current.some((t) => t.uri === track.uri)) {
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
    positionRef.current = Math.max(0, q[last].duration - 4);
    playingRef.current = true;
    setIsPlaying(true);
    setPlayerSource(last, true);
    engineRef.current?.seekTo(positionRef.current);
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
        if (playlist.id === 'smart-fav') return favourites.map(getSong).filter(isSong);
        if (playlist.id === 'smart-recent') return recents.map(getSong).filter(isSong);
        if (playlist.id === 'smart-played') {
          return Object.entries(playCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([id]) => getSong(id))
            .filter(isSong);
        }
        if (playlist.id === 'smart-downloads') return downloads.map(getSong).filter(isSong);
        return [];
      }
      const synced = new Set(syncedIds);
      return playlist.songIds
        .map((id) => {
          const imported = importedTracks.find((t) => t.id === id);
          if (imported) {
            return {
              id: imported.id,
              title: imported.title,
              artist: imported.artist,
              album: imported.album,
              albumId: 'imported',
              duration: imported.duration,
              artwork: '',
              fallback: '#14121c',
              genre: 'Local Files',
              year: new Date(imported.at).getFullYear(),
              origin: 'local' as const,
              folder: 'imported',
              fileUri: imported.uri,
            } as Song;
          }
          return getSong(id);
        })
        .filter((s): s is Song => !!s && (s.origin === 'online' || !!s.fileUri || synced.has(s.id)));
    },
    [downloads, favourites, importedTracks, playCounts, recents, syncedIds],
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
    syncing,
    scanLabel,
    folderScan,
    lastScan,
    playCounts,
    recents,
    progress,
    duration,
    audioError,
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
    cycleRepeat,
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

