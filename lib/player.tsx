import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BUILT_IN, FOLDERS, LOCAL_SONGS, ONLINE_SONGS, getSong } from './catalog';
import { presetById } from './eq';
import type {
  Activity,
  FolderScan,
  OutputId,
  Playlist,
  QueueSource,
  RepeatMode,
  Settings,
  SleepMode,
  Song,
} from './types';

const KEY = 'arco.player.v1';

const defaultSettings: Settings = {
  autoSync: true,
  playInBackground: true,
  autoNextPlaylist: true,
  crossfade: false,
  sort: 'added',
};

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

interface Persist {
  favourites: string[];
  downloads: string[];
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
  eqPreset: string;
  eqGains: number[];
  output: OutputId;
  savedPlaylists: string[];
  lastScan: number | null;
}

interface PlayerApi {
  hydrated: boolean;
  library: Song[];
  online: Song[];
  playlists: Playlist[];
  favourites: string[];
  downloads: string[];
  inProgress: Record<string, number>;
  savedPlaylists: string[];
  settings: Settings;
  queue: Song[];
  index: number;
  current: Song | null;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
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
  flash: (msg: string) => void;
  updateSettings: (p: Partial<Settings>) => void;
  playSong: (song: Song, context?: Song[], source?: QueueSource) => void;
  playAll: (songs: Song[], source: QueueSource, shuf?: boolean) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seekTo: (sec: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleFavourite: (id: string) => void;
  isFav: (id: string) => boolean;
  setVolume: (v: number) => void;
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
  subscribe: (fn: (pos: number) => void) => () => void;
  getPosition: () => number;
  clearHandoff: () => void;
}

const Ctx = createContext<PlayerApi | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [downloads, setDownloads] = useState<string[]>([]);
  const [inProgress, setInProgress] = useState<Record<string, number>>({});
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [syncedIds, setSyncedIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [recents, setRecents] = useState<string[]>([]);
  const [queue, setQueue] = useState<Song[]>([]);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(0.85);
  const [screenOff, setScreenOffState] = useState(false);
  const [output, setOutputState] = useState<OutputId>('iphone');
  const [eqPreset, setEqPreset] = useState('flat');
  const [eqGains, setEqGains] = useState<number[]>(presetById('flat').gains);
  const [source, setSource] = useState<QueueSource | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [sleep, setSleepState] = useState<SleepMode>(null);
  const [handoff, setHandoff] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [scanLabel, setScanLabel] = useState('');
  const [folderScan, setFolderScan] = useState<Record<string, FolderScan>>({});
  const [lastScan, setLastScan] = useState<number | null>(null);
  const [savedPlaylists, setSavedPlaylists] = useState<string[]>([]);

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
  const syncedRef = useRef<string[]>([]);
  const playlistsRef = useRef<Playlist[]>(BUILT_IN);
  const sleepRef = useRef<SleepMode>(null);
  const inProgressRef = useRef<Record<string, number>>({});
  const hydratedRef = useRef(false);
  const syncingRef = useRef(false);
  const userRef = useRef<Playlist[]>([]);
  const savedRef = useRef<string[]>([]);
  const volumeRef = useRef(0.85);
  const eqPresetRef = useRef('flat');
  const eqGainsRef = useRef<number[]>(presetById('flat').gains);
  const outputRef = useRef<OutputId>('iphone');
  const shuffleRef = useRef(false);
  const lastScanRef = useRef<number | null>(null);
  const folderScanRef = useRef<Record<string, FolderScan>>({});

  const playlists = useMemo(() => [...BUILT_IN, ...userPlaylists], [userPlaylists]);

  playlistsRef.current = playlists;
  settingsRef.current = settings;
  favRef.current = favourites;
  recentsRef.current = recents;
  countsRef.current = playCounts;
  downloadsRef.current = downloads;
  syncedRef.current = syncedIds;
  userRef.current = userPlaylists;
  savedRef.current = savedPlaylists;
  volumeRef.current = volume;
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

  const notify = useCallback((force = false) => {
    const p = positionRef.current;
    listeners.current.forEach((fn) => fn(p));
    if (force) listeners.current.forEach((fn) => fn(p));
  }, []);

  const flash = useCallback((msg: string) => setNotice(msg), []);

  const mark = useCallback((message: string) => {
    const off = screenOffRef.current;
    const text = off && !message.toLowerCase().includes('screen off') ? `${message} \u00b7 screen off` : message;
    setActivity((prev) => [{ id: `${Date.now()}-${prev.length}`, at: Date.now(), message: text }, ...prev].slice(0, 20));
  }, []);

  const remember = useCallback((id: string) => {
    setRecents((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 24));
    setPlayCounts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }, []);

  const resolveFromRefs = useCallback((p: Playlist): Song[] => {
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
      .map(getSong)
      .filter((s): s is Song => !!s && (s.origin === 'online' || synced.has(s.id)));
  }, []);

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
      notify(true);
      if (autoplay) {
        remember(songs[i].id);
        mark(`${verb ?? 'Now playing'} ${songs[i].title}`);
      }
    },
    [flash, mark, notify, remember],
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
      notify(true);
      remember(q[i].id);
      mark(`${verb} ${q[i].title}`);
    },
    [mark, notify, remember],
  );

  const stopAtEnd = useCallback(() => {
    playingRef.current = false;
    setIsPlaying(false);
    const song = queueRef.current[indexRef.current];
    positionRef.current = song?.duration ?? 0;
    notify(true);
    mark('Playback reached the end');
  }, [mark, notify]);

  const finishQueue = useCallback(
    (reason: 'natural' | 'skip') => {
      const sleepNow = sleepRef.current;
      if (sleepNow?.kind === 'playlist') {
        playingRef.current = false;
        setIsPlaying(false);
        setSleepState(null);
        sleepRef.current = null;
        mark('Sleep timer \u00b7 end of playlist');
        flash('Sleep timer ended playback');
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
          const msg = `Playlist ended \u00b7 switched to ${pack.source.name}`;
          mark(msg);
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
    [computeNext, flash, goIndex, loadQueue, mark, stopAtEnd],
  );

  const onTrackFinished = useCallback(() => {
    const sleepNow = sleepRef.current;
    if (sleepNow?.kind === 'track') {
      playingRef.current = false;
      setIsPlaying(false);
      setSleepState(null);
      sleepRef.current = null;
      positionRef.current = 0;
      notify(true);
      mark('Sleep timer \u00b7 end of track');
      flash('Sleep timer ended playback');
      return;
    }
    if (repeatRef.current === 'one') {
      positionRef.current = 0;
      notify(true);
      const title = queueRef.current[indexRef.current]?.title ?? 'track';
      mark(`Repeated ${title}`);
      return;
    }
    if (indexRef.current < queueRef.current.length - 1) {
      goIndex(indexRef.current + 1, 'Advanced to');
      return;
    }
    finishQueue('natural');
  }, [finishQueue, flash, goIndex, mark, notify]);

  const persist = useCallback(async () => {
    if (!hydratedRef.current) return;
    const data: Persist = {
      favourites: favRef.current,
      downloads: downloadsRef.current,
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
      eqPreset: eqPresetRef.current,
      eqGains: eqGainsRef.current,
      output: outputRef.current,
      savedPlaylists: savedRef.current,
      lastScan: lastScanRef.current,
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
        const raw = await AsyncStorage.getItem(KEY);
        if (!live) return;
        if (raw) {
          const data = JSON.parse(raw) as Partial<Persist>;
          if (data.favourites) setFavourites(data.favourites);
          if (data.downloads) setDownloads(data.downloads);
          if (data.userPlaylists) setUserPlaylists(data.userPlaylists);
          if (data.syncedIds) setSyncedIds(data.syncedIds);
          if (data.settings) setSettings({ ...defaultSettings, ...data.settings });
          if (data.playCounts) setPlayCounts(data.playCounts);
          if (data.recents) setRecents(data.recents);
          if (data.savedPlaylists) setSavedPlaylists(data.savedPlaylists);
          if (data.volume != null) setVolumeState(data.volume);
          if (data.eqPreset) setEqPreset(data.eqPreset);
          if (data.eqGains) setEqGains(data.eqGains);
          if (data.output) setOutputState(data.output);
          if (data.repeat) setRepeat(data.repeat);
          if (data.shuffle) setShuffle(data.shuffle);
          if (data.lastScan) setLastScan(data.lastScan);
          const restored = (data.queueIds ?? []).map(getSong).filter(isSong);
          if (restored.length) {
            const i = Math.min(data.index ?? 0, restored.length - 1);
            queueRef.current = restored;
            indexRef.current = i;
            positionRef.current = data.position ?? 0;
            playingRef.current = false;
            sourceRef.current = data.source ?? null;
            setQueue(restored);
            setIndex(i);
            setSource(data.source ?? null);
            setIsPlaying(false);
          }
          if (data.syncedIds) {
            const scan: Record<string, FolderScan> = {};
            for (const id of new Set(LOCAL_SONGS.filter((s) => data.syncedIds?.includes(s.id)).map((s) => s.folder))) {
              if (!id) continue;
              scan[id] = {
                status: 'done',
                found: LOCAL_SONGS.filter((s) => s.folder === id && data.syncedIds?.includes(s.id)).length,
              };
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

  useEffect(() => {
    let last = Date.now();
    let saveTick = 0;
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      saveTick += dt;

      const sleepNow = sleepRef.current;
      if (sleepNow?.kind === 'minutes' && now >= sleepNow.until) {
        sleepRef.current = null;
        setSleepState(null);
        playingRef.current = false;
        setIsPlaying(false);
        mark('Sleep timer ended playback');
        flash('Sleep timer ended playback');
      }

      const prog = { ...inProgressRef.current };
      const ids = Object.keys(prog);
      if (ids.length) {
        const finished: string[] = [];
        for (const sid of ids) {
          prog[sid] = Math.min(1, prog[sid] + dt * 0.42);
          if (prog[sid] >= 1) {
            finished.push(sid);
            delete prog[sid];
          }
        }
        inProgressRef.current = prog;
        setInProgress({ ...prog });
        if (finished.length) {
          setDownloads((prev) => [...new Set([...prev, ...finished])]);
          const title = getSong(finished[0])?.title ?? 'Song';
          flash(`Downloaded ${title}`);
          mark(`Downloaded ${title}`);
        }
      }

      if (playingRef.current && queueRef.current[indexRef.current] && !seekingRef.current) {
        const dur = queueRef.current[indexRef.current].duration;
        positionRef.current += dt;
        if (positionRef.current >= dur - 0.02) {
          positionRef.current = 0;
          onTrackFinished();
        } else {
          notify();
        }
      }

      if (saveTick > 5) {
        saveTick = 0;
        void persist();
      }
    }, 100);
    return () => clearInterval(id);
  }, [flash, mark, notify, onTrackFinished, persist]);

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
    eqPreset,
    eqGains,
    output,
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
        await new Promise((r) => setTimeout(r, mode === 'full' ? 280 : 160));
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
        flash(`Synced ${added} song${added === 1 ? '' : 's'} from Chrome, Music, and every folder`);
        mark(`Synced ${added} songs across ${FOLDERS.length} folders`);
      } else if (foundBefore > 0) {
        flash('Library is up to date \u00b7 Chrome, Music, Files, and more');
      }
      if (queueRef.current.length === 0) {
        const neon = playlistsRef.current.find((p) => p.id === 'neon-hour');
        if (neon) {
          const songs = resolveFromRefs(neon);
          if (songs.length) {
            loadQueue(songs, { id: neon.id, name: neon.name, kind: neon.kind }, false, 0);
          }
        }
      }
    },
    [flash, loadQueue, mark, resolveFromRefs],
  );

  useEffect(() => {
    if (!hydrated) return;
    if (settingsRef.current.autoSync && syncedRef.current.length === 0) {
      void startSync('full');
    }
  }, [hydrated, startSync]);

  const library = useMemo(() => LOCAL_SONGS.filter((s) => syncedIds.includes(s.id)), [syncedIds]);

  const current = queue[index] ?? null;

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
    playingRef.current = !playingRef.current;
    setIsPlaying(playingRef.current);
    if (playingRef.current) {
      const song = queueRef.current[indexRef.current];
      if (song && positionRef.current < 0.4) remember(song.id);
      mark(playingRef.current ? `Playing ${song?.title ?? ''}` : 'Paused');
    } else {
      mark('Paused');
    }
  }, [flash, mark, remember]);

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
      notify(true);
      return;
    }
    if (indexRef.current > 0) goIndex(indexRef.current - 1, 'Back to');
    else {
      positionRef.current = 0;
      notify(true);
    }
  }, [goIndex, notify]);

  const seekTo = useCallback(
    (sec: number) => {
      const dur = queueRef.current[indexRef.current]?.duration ?? 0;
      positionRef.current = Math.min(dur, Math.max(0, sec));
      notify(true);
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
      setQueue(nextQ);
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

  const applyRepeat = useCallback((mode: RepeatMode) => {
    setRepeat(mode);
    flash(mode === 'off' ? 'Repeat off' : mode === 'one' ? 'Repeat 1 song' : 'Repeat whole playlist');
  }, [flash]);

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    applyRepeat(order[(order.indexOf(repeatRef.current) + 1) % order.length]);
  }, [applyRepeat]);

  const setRepeatMode = useCallback((mode: RepeatMode) => {
    applyRepeat(repeatRef.current === mode ? 'off' : mode);
  }, [applyRepeat]);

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

  const setScreenOff = useCallback(
    (v: boolean) => {
      screenOffRef.current = v;
      setScreenOffState(v);
      if (v && !settingsRef.current.playInBackground) {
        playingRef.current = false;
        setIsPlaying(false);
        mark('Display asleep \u00b7 playback paused');
        flash('Background playback is off');
        return;
      }
      mark(v ? 'Display asleep \u00b7 songs keep advancing' : 'Display awake');
    },
    [flash, mark],
  );

  const setOutput = useCallback(
    (id: OutputId) => {
      setOutputState(id);
      const name = id === 'iphone' ? 'iPhone' : id === 'airpods' ? 'AirPods Pro' : id === 'homepod' ? 'HomePod' : id === 'carplay' ? 'CarPlay' : 'Bluetooth Speaker';
      flash(`Playing on ${name}`);
    },
    [flash],
  );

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
      if (song.origin === 'local') {
        setDownloads((prev) => [...new Set([...prev, song.id])]);
        flash(`${song.title} is on this iPhone`);
        return;
      }
      setInProgress((prev) => ({ ...prev, [song.id]: 0.05 }));
      flash(`Downloading ${song.title}`);
    },
    [flash],
  );

  const removeDownload = useCallback((id: string) => {
    setDownloads((prev) => prev.filter((x) => x !== id));
    flash('Removed download');
  }, [flash]);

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
      setUserPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, songIds: [...p.songIds, songId] } : p)));
      flash(`Added to ${pl.name}`);
    },
    [flash],
  );

  const removeFromPlaylist = useCallback((playlistId: string, songId: string) => {
    setUserPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, songIds: p.songIds.filter((id) => id !== songId) } : p)));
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
        flash('Sleep timer off');
        return;
      }
      if (mode === 'track' || mode === 'playlist') {
        const nextMode: SleepMode = { kind: mode };
        sleepRef.current = nextMode;
        setSleepState(nextMode);
        flash(mode === 'track' ? 'Stops at end of track' : 'Stops at end of playlist');
        return;
      }
      const minutes = Number(mode);
      const nextMode: SleepMode = { kind: 'minutes', minutes, until: Date.now() + minutes * 60000 };
      sleepRef.current = nextMode;
      setSleepState(nextMode);
      flash(`Sleep timer ${minutes} min`);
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
    notify(true);
    mark('Previewing playlist handoff');
    flash('Handoff in a few seconds');
  }, [flash, mark, notify]);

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
      setQueue(q);
      flash('Playing next');
    },
    [flash, loadQueue],
  );

  const enqueue = useCallback(
    (song: Song) => {
      const q = [...queueRef.current, song];
      queueRef.current = q;
      setQueue(q);
      if (!sourceRef.current) setSource({ id: 'queue', name: 'Queue', kind: 'tracks' });
      flash('Added to queue');
    },
    [flash],
  );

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
      return playlist.songIds.map(getSong).filter((s): s is Song => !!s && (s.origin === 'online' || synced.has(s.id)));
    },
    [downloads, favourites, playCounts, recents, syncedIds],
  );

  const value: PlayerApi = {
    hydrated,
    library,
    online: ONLINE_SONGS,
    playlists,
    favourites,
    downloads,
    inProgress,
    savedPlaylists,
    settings,
    queue,
    index,
    current,
    isPlaying,
    shuffle,
    repeat,
    volume,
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
    flash,
    updateSettings,
    playSong,
    playAll,
    toggle,
    next,
    prev,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    setRepeatMode,
    toggleFavourite,
    isFav,
    setVolume,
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
    subscribe,
    getPosition,
    clearHandoff: () => setHandoff(null),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePlayer outside provider');
  return ctx;
}

export function usePlaybackPosition() {
  const { subscribe, getPosition, current } = usePlayer();
  const [pos, setPos] = useState(getPosition);
  useEffect(() => {
    setPos(getPosition());
    return subscribe(setPos);
  }, [current?.id, getPosition, subscribe]);
  return pos;
}
