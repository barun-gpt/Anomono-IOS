import { createAudioPlayer, type AudioMetadata, type AudioPlayer, type AudioSource } from 'expo-audio';
import { LOOPS } from './audio';
import { clampSeek } from './seek';

/**
 * A source is either a real audio location (file://, http(s)://, content://,
 * assets-library://) or — only for the bundled demo catalog — an `asset:` uri.
 *
 * There used to be a fallback here that silently replaced *any* unrecognised
 * uri with demo loop 0. That is exactly why an imported song showed its own
 * name in the player while a demo loop played: the user's file uri was quietly
 * swapped for bundled audio. Unplayable sources must now fail loudly instead.
 */
export type ResolvableSource = string;

const PLAYABLE_PREFIXES = ['file://', 'http://', 'https://', 'content://', 'assets-library://', 'asset://', 'ph://', 'ipod-library://'];

export function isPlayableUri(source: string) {
  return PLAYABLE_PREFIXES.some((p) => source.startsWith(p));
}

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
   * Fired when the source cannot be played at all (missing file, unreadable
   * uri, native load failure). The caller surfaces this instead of silently
   * substituting other audio.
   */
  onSourceError?: (source: string, message: string) => void;
  /**
   * Fired when the *system* starts or stops playback behind our back — the
   * lock screen, Control Center, AirPods or a phone call. expo-audio exposes no
   * remote-command callback, so this is the only way to notice.
   */
  onExternalPlayState?: (playing: boolean) => void;
  /**
   * Fired when a wanted player refuses to advance, which usually means the audio
   * session was deactivated by something else. The owner re-activates it.
   */
  onNeedsActivation?: (reason: string) => void;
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
  /** True while the loaded source is a real audio file (not a bundled demo loop). */
  private realFile = false;
  /**
   * When the current play attempt began, and how many times we have re-asked.
   *
   * `play()` is fire-and-forget: if the native player refuses (session still
   * activating, a route change mid-call, an interruption that ended a few ms
   * later), the exception is swallowed and the app happily shows "playing" while
   * the file sits at 0s. That is the intermittent "no sound at all" symptom. The
   * ticker below notices that a wanted, playing player is not actually advancing
   * and re-issues the command a few times before giving up.
   */
  private playStartedAt = 0;
  private playRetries = 0;
  private lastSeenPos = 0;
  /** Last duration pushed to the UI, so a late-arriving native duration is sent once. */
  private lastReportedDur = -1;
  /** Scratch player used only to measure files that are not currently loaded. */
  private probePlayer: AudioPlayer | null = null;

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

  /**
   * Demo catalog entries are addressed as `asset:<n>`; everything else must be
   * a real, playable uri. Returns `null` when the source is unusable so `load`
   * can report it rather than substituting unrelated audio.
   */
  private toNativeSource(source: ResolvableSource): AudioSource | null {
    if (source.startsWith('asset:')) {
      const idx = Number(source.slice('asset:'.length));
      // `LOOPS` holds Metro asset ids; expo-audio wants an assetId object.
      return Number.isInteger(idx) && LOOPS[idx] != null ? { assetId: LOOPS[idx] } : null;
    }
    return isPlayableUri(source) ? source : null;
  }

  /**
   * Point the player at a new source.
   * @param source   `asset:<n>` for a bundled demo loop, or a real
   *                 `file://` / `https://` uri for the user's own audio
   * @param autoplay start immediately
   * @param duration catalog length of the track (seconds)
   */
  load(source: ResolvableSource, autoplay: boolean, duration: number) {
    this.trackDuration = Math.max(0, duration);
    this.pos = 0;
    this.sinceLoad = 0;
    this.lastReported = -1;
    this.lastReportedDur = -1;
    this.wanted = autoplay;
    const native = this.toNativeSource(source);
    if (!native) {
      this.wanted = false;
      this.opts.onSourceError?.(source, 'This file cannot be played');
      this.opts.onStatus({ buffering: false, error: 'This file cannot be played' });
      return;
    }
    this.realFile = !source.startsWith('asset:');
    const player = this.ensurePlayer();
    try {
      player.replace(native);
      // A real file plays once and reports its own end; only the short demo
      // loops need looping to cover the catalog's fictional durations.
      player.loop = !this.realFile;
      player.volume = this.volume;
      player.muted = this.muted;
      player.setPlaybackRate(this.rate, 'medium');
    } catch (error) {
      this.wanted = false;
      this.opts.onSourceError?.(source, error instanceof Error ? error.message : 'Load failed');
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

  /**
   * Read the length of a file without disturbing playback.
   *
   * Imported tracks are stored with `duration: 0` (a folder walk copies files,
   * it does not decode them), which left every row showing `0:00`. The main
   * player is busy with whatever is playing, so measuring a *different* file
   * needs its own instance — `replace()` on the live player would stop the music
   * to answer the question.
   */
  async probeDuration(source: ResolvableSource, timeoutMs = 5000): Promise<number> {
    const native = this.toNativeSource(source);
    if (!native) return 0;
    if (!this.probePlayer) {
      try {
        /**
         * `keepAudioSessionActive: true` is not a nicety here — it is the fix
         * for "music is playing but there is no sound".
         *
         * expo-audio's native `pause()` handler ends with:
         *
         *     player.ref.pause()
         *     if !player.keepAudioSessionActive { deactivateSession() }
         *
         * and `deactivateSession()` is *asynchronous*: it sleeps 100 ms, then
         * checks whether any player is playing and, if not, deactivates the
         * single shared `AVAudioSession`.
         *
         * The probe finishes with `pause()` (below) to release the file it
         * opened. Meanwhile the user taps play, and the real player is still in
         * its buffering window — `timeControlStatus` is `.waitingToPlay`, not
         * `.playing` — so the probe's delayed check sees "nothing is playing"
         * and tears the session down under a track that is already running.
         * The UI keeps ticking, the file keeps advancing, and nothing is
         * audible. Length measurement runs on every launch, so this could hit
         * any track, at any time.
         */
        this.probePlayer = createAudioPlayer(null, { updateInterval: 250, keepAudioSessionActive: true });
      } catch {
        return 0;
      }
    }
    const probe = this.probePlayer;
    return new Promise<number>((resolve) => {
      let settled = false;
      let poll: ReturnType<typeof setInterval> | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (seconds: number) => {
        if (settled) return;
        settled = true;
        if (poll) clearInterval(poll);
        if (timer) clearTimeout(timer);
        /**
         * Only pause the probe while the track is genuinely not playing.
         *
         * The probe player is configured to keep the session alive (see where it
         * is created), so a pause is harmless — but not pausing it at all while
         * audio is running removes the failure mode entirely rather than
         * relying on that flag continuing to exist.
         */
        if (!this.wanted) {
          try {
            probe.pause();
          } catch {}
        }
        resolve(Number.isFinite(seconds) && seconds > 0 ? seconds : 0);
      };
      try {
        probe.replace(native);
        // AVFoundation reports duration asynchronously; polling is the only
        // portable way to wait for it without a status callback per probe.
        poll = setInterval(() => {
          const d = probe.duration;
          if (d && Number.isFinite(d) && d > 0.5) finish(d);
        }, 120);
        timer = setTimeout(() => finish(0), timeoutMs);
      } catch {
        finish(0);
      }
    });
  }

  play() {
    if (!this.player) return;
    this.wanted = true;
    this.lastCommandAt = Date.now();
    this.lastTick = Date.now();
    this.playStartedAt = Date.now();
    this.playRetries = 0;
    this.lastSeenPos = this.player.currentTime ?? 0;
    try {
      this.player.play();
    } catch {}
  }

  pause() {
    this.wanted = false;
    this.lastCommandAt = Date.now();
    this.playStartedAt = 0;
    this.playRetries = 0;
    try {
      this.player?.pause();
    } catch {}
  }

  seekTo(seconds: number) {
    /**
     * Clamp against the *loaded file's* length, never `trackDuration`.
     *
     * `trackDuration` is whatever the caller passed with `load()` — for an
     * imported track that is the 1s placeholder, because the real length is only
     * known once AVFoundation reports it. Clamping to it turned every seek into
     * `Math.min(1, x)` → ~0s, i.e. the song restarted instead of scrubbing.
     */
    const { target: clamped, max } = clampSeek(seconds, {
      realFile: this.realFile,
      nativeDuration: this.nativeDuration,
      trackDuration: this.trackDuration,
    });
    this.pos = clamped;
    const target = this.realFile ? this.pos : this.loopLength() > 0 ? this.pos % this.loopLength() : 0;
    try {
      void this.player?.seekTo(target).catch(() => {});
    } catch {}
    this.lastTick = Date.now();
    this.lastReported = this.pos;
    this.opts.onProgress(this.pos, max > 0 ? max : this.trackDuration);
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

  /** Duration the native player reports for the loaded file (0 until known). */
  get nativeDuration() {
    const d = this.player?.duration;
    return d && Number.isFinite(d) && d > 0.5 ? d : 0;
  }

  /** Length of the file currently loaded (0 for demo loops / before load). */
  get duration() {
    return this.realFile ? this.nativeDuration : this.trackDuration;
  }

  /** True when the loaded source is a real file rather than a bundled demo loop. */
  get isRealFile() {
    return this.realFile;
  }

  private tick() {
    if (!this.wanted) {
      this.lastTick = Date.now();
      return;
    }
    const now = Date.now();
    const dt = Math.min(0.6, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;

    /**
     * Watchdog: a "playing" player that has not moved is not playing.
     *
     * Only real files are checked — the demo loops deliberately restart, so
     * their position is not a reliable signal. Two seconds of silence is well
     * past a normal start, and re-issuing `play()` is harmless when audio *is*
     * already flowing, so a false positive costs nothing.
     */
    if (this.realFile && this.player && this.playStartedAt > 0) {
      const nativeNow = this.player.currentTime ?? 0;
      const moved = Math.abs(nativeNow - this.lastSeenPos) > 0.05;
      this.lastSeenPos = nativeNow;
      if (moved) {
        this.playRetries = 0;
        this.playStartedAt = now;
      } else if (now - this.playStartedAt > 2000 && this.playRetries < 3) {
        this.playRetries += 1;
        this.playStartedAt = now;
        try {
          this.player.play();
        } catch {
          /* the next tick tries again */
        }
        /**
         * A play that keeps being refused is usually not a refused command — it
         * is a *dead session*. Re-issuing `play()` cannot fix that on its own,
         * so after the first refused attempt the engine asks its owner to
         * re-activate the audio session. `play()` reactivates on the native
         * side, but only if the app still believes the session is active; the
         * session object has no way to know it was torn down by another player.
         */
        if (this.playRetries >= 2) this.opts.onNeedsActivation?.('playback stalled');
      }
    }
    this.sinceLoad += dt;
    if (this.fadeSeconds > 0) this.applyGain();

    if (this.realFile) {
      // A real track has a real position: read it from the native player so the
      // progress bar matches what is actually audible, and let the player's own
      // duration win over the (often unknown) imported-file guess.
      const native = this.player?.currentTime ?? 0;
      const nativeDur = this.nativeDuration;
      if (nativeDur > 0) this.trackDuration = nativeDur;
      if (Number.isFinite(native) && native >= 0) this.pos = native;
      const dur = this.trackDuration;
      if (dur > 0 && this.pos >= dur - 0.15) {
        this.pos = dur;
        this.wanted = false;
        this.opts.onProgress(this.pos, dur);
        this.opts.onEnded();
        return;
      }
      // Report when the position moves *or* the duration changes: the native
      // duration arrives a tick or two after load, and without that update the
      // seek bar stays at "unknown length" and every seek clamps to 0.
      if (Math.abs(this.pos - this.lastReported) >= 0.1 || dur !== this.lastReportedDur) {
        this.lastReported = this.pos;
        this.lastReportedDur = dur;
        this.opts.onProgress(this.pos, dur);
      }
      return;
    }

    this.pos += dt * this.rate;
    const dur = this.trackDuration;
    if (dur > 0 && this.pos >= dur - 0.02) {
      this.pos = dur;
      this.wanted = false;
      this.opts.onProgress(this.pos, dur);
      this.opts.onEnded();
      return;
    }
    // Keep the native demo loop roughly aligned after a big seek.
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
      this.probePlayer?.remove();
    } catch {}
    this.probePlayer = null;
    try {
      this.player?.remove();
    } catch {}
    this.player = null;
  }
}
