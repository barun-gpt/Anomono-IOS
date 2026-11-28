import { createAudioPlayer, type AudioMetadata, type AudioPlayer } from 'expo-audio';
import { LOOPS } from './audio';

export type ResolvableSource = string;

export interface EngineSnapshot {
  buffering: boolean;
  error: string | null;
}

interface EngineOptions {
  /** Fired ~10x/s with the real track position (seconds) and track duration. */
  onProgress: (position: number, duration: number) => void;
  /** Fired when the track reaches its (catalog) duration. */
  onEnded: () => void;
  /** Fired when buffering/error state changes. */
  onStatus: (snapshot: EngineSnapshot) => void;
  /**
   * Fired when the *system* starts or stops playback behind our back — the
   * lock screen, Control Center, AirPods or a phone call. expo-audio exposes no
   * remote-command callback, so this is the only way to notice.
   */
  onExternalPlayState?: (playing: boolean) => void;
}

/** Fallback length used before the native player has reported its duration. */
const ASSUMED_LOOP_SECONDS = 15;

/**
 * React-free wrapper around `expo-audio`'s imperative `createAudioPlayer`.
 *
 * The demo catalog maps every song onto one of six short bundled loops
 * (`lib/audio.ts`). Those loops are shorter than the fictional song durations,
 * so the native player loops the loop while this engine keeps a wall-clock
 * position that drives the progress bar, seeking and auto-advance.
 */
export class AudioEngine {
  private player: AudioPlayer | null = null;
  private wanted = false;
  private volume = 0.85;
  private rate = 1;
  private trackDuration = 0;
  private pos = 0;
  private lastTick = Date.now();
  private lastReported = -1;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private muted = false;
  /** Seconds of fade-out at the end of a track (0 = off). */
  private fadeSeconds = 0;
  /** Seconds elapsed since the current source started, for the fade-in ramp. */
  private sinceLoad = 0;
  private lastLoadAt = 0;
  private readonly opts: EngineOptions;
  /** Timestamp of the last programmatic play/pause, to ignore echo-back status. */
  private lastCommandAt = 0;

  private readonly onNativeStatus = (status: {
    didJustFinish?: boolean;
    isBuffering?: boolean;
    playing?: boolean;
    error?: string | null;
  }) => {
    this.opts.onStatus({ buffering: !!status.isBuffering, error: status.error ?? null });
    if (typeof status.playing !== 'boolean' || !this.player) return;
    // Ignore status that merely echoes the command we just issued; also ignore
    // the brief not-yet-playing window right after loading a new source.
    const settled = Date.now() - Math.max(this.lastCommandAt, this.lastLoadAt) > 900;
    if (!settled) return;
    if (status.playing !== this.wanted) {
      this.wanted = status.playing;
      this.lastTick = Date.now();
      this.opts.onExternalPlayState?.(status.playing);
    }
  };

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.ticker = setInterval(() => this.tick(), 100);
  }

  private ensurePlayer(): AudioPlayer {
    if (!this.player) {
      this.player = createAudioPlayer(null, { updateInterval: 400, keepAudioSessionActive: true });
      this.player.addListener('playbackStatusUpdate', this.onNativeStatus);
    }
    return this.player;
  }

  private toNativeSource(source: ResolvableSource) {
    if (source.startsWith('file://') || source.startsWith('http') || source.startsWith('content://')) {
      return source;
    }
    const idx = Number(source);
    return Number.isInteger(idx) && LOOPS[idx] ? LOOPS[idx] : LOOPS[0];
  }

  /**
   * Point the player at a new source.
   * @param source   loop index (`"2"`) or a `file://` / `https://` uri
   * @param autoplay start immediately
   * @param duration catalog length of the track (seconds)
   */
  load(source: ResolvableSource, autoplay: boolean, duration: number) {
    this.trackDuration = Math.max(0, duration);
    this.pos = 0;
    this.sinceLoad = 0;
    this.lastReported = -1;
    this.wanted = autoplay;
    const player = this.ensurePlayer();
    try {
      player.replace(this.toNativeSource(source));
      player.loop = true;
      player.volume = this.volume;
      player.muted = this.muted;
      player.setPlaybackRate(this.rate, 'medium');
    } catch {
      /* the native side is gone; the next load will recreate it */
    }
    this.lastTick = Date.now();
    this.lastLoadAt = Date.now();
    this.lastCommandAt = Date.now();
    if (autoplay) {
      try {
        player.play();
      } catch {}
    } else {
      try {
        player.pause();
      } catch {}
    }
    this.opts.onProgress(0, this.trackDuration);
  }

  play() {
    if (!this.player) return;
    this.wanted = true;
    this.lastCommandAt = Date.now();
    this.lastTick = Date.now();
    try {
      this.player.play();
    } catch {}
  }

  pause() {
    this.wanted = false;
    this.lastCommandAt = Date.now();
    try {
      this.player?.pause();
    } catch {}
  }

  seekTo(seconds: number) {
    const max = this.trackDuration > 0 ? this.trackDuration : Math.max(0, seconds);
    this.pos = Math.min(Math.max(0, seconds), max);
    const loopLength = this.loopLength();
    try {
      void this.player?.seekTo(loopLength > 0 ? this.pos % loopLength : 0).catch(() => {});
    } catch {}
    this.lastTick = Date.now();
    this.lastReported = this.pos;
    this.opts.onProgress(this.pos, this.trackDuration);
  }

  skipBy(delta: number) {
    this.seekTo(this.pos + delta);
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    if (!this.player) return;
    try {
      this.player.volume = this.volume;
    } catch {}
    this.applyGain();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.player) {
      try {
        this.player.muted = muted;
      } catch {}
    }
  }

  /**
   * Fade the tail of every track into the next one. `expo-audio` exposes a single
   * player, so this is a real fade-out/to-zero followed by a fade-in on the next
   * source rather than a true overlapping mix — which is what you hear on a
   * phone speaker anyway.
   */
  setFadeSeconds(seconds: number) {
    this.fadeSeconds = Math.max(0, Math.min(10, seconds));
    this.applyGain();
  }

  private applyGain() {
    if (!this.player) return;
    let gain = this.volume;
    if (this.fadeSeconds > 0 && this.trackDuration > 0) {
      const remaining = this.trackDuration - this.pos;
      if (remaining <= this.fadeSeconds) {
        gain = this.volume * Math.max(0, remaining / this.fadeSeconds);
      } else if (this.sinceLoad < 0.4) {
        gain = this.volume * (this.sinceLoad / 0.4);
      }
    }
    const next = Math.min(1, Math.max(0, gain));
    // Avoid spamming the native bridge with identical values on every tick.
    if (Math.abs(next - (this.player.volume ?? 0)) > 0.01) {
      try {
        this.player.volume = next;
      } catch {}
    }
  }

  setRate(r: number) {
    this.rate = Math.min(2, Math.max(0.5, r));
    try {
      this.player?.setPlaybackRate(this.rate, 'medium');
    } catch {}
  }

  /** Lock screen / Control Center / headphone remote metadata. */
  setNowPlaying(meta: AudioMetadata) {
    try {
      this.player?.setActiveForLockScreen(true, meta);
    } catch {}
  }

  clearLockScreen() {
    try {
      this.player?.clearLockScreenControls();
    } catch {}
  }

  private loopLength() {
    const d = this.player?.duration;
    return d && Number.isFinite(d) && d > 0.5 ? d : ASSUMED_LOOP_SECONDS;
  }

  private tick() {
    if (!this.wanted) {
      this.lastTick = Date.now();
      return;
    }
    const now = Date.now();
    const dt = Math.min(0.6, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;
    this.pos += dt * this.rate;
    this.sinceLoad += dt;
    if (this.fadeSeconds > 0) this.applyGain();
    const dur = this.trackDuration;
    if (dur > 0 && this.pos >= dur - 0.02) {
      this.pos = dur;
      this.wanted = false;
      this.opts.onProgress(this.pos, dur);
      this.opts.onEnded();
      return;
    }
    // Keep the native loop roughly aligned after a big seek.
    const loopLength = this.loopLength();
    if (this.player && loopLength > 1) {
      const loopPos = this.pos % loopLength;
      const native = this.player.currentTime ?? 0;
      if (Math.abs(native - loopPos) > 1.5) {
        try {
          void this.player.seekTo(loopPos).catch(() => {});
        } catch {}
      }
    }
    if (Math.abs(this.pos - this.lastReported) >= 0.1) {
      this.lastReported = this.pos;
      this.opts.onProgress(this.pos, dur);
    }
  }

  get position() {
    return this.pos;
  }

  get isPlaying() {
    return this.wanted;
  }

  release() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.clearLockScreen();
    try {
      this.player?.remove();
    } catch {}
    this.player = null;
  }
}
