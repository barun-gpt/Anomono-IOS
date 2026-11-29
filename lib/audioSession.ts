/**
 * Audio-session recovery.
 *
 * ## The bug this exists for
 *
 * "Sometimes music doesn't play at all, there is no sound output."
 *
 * The audio *mode* (`playsInSilentMode`, background playback) was configured
 * exactly once, when the player mounted. That is not enough on iOS:
 *
 *  • The session is **deactivated** when playback stops and the system reclaims
 *    the audio route, and it is not automatically re-activated on the next
 *    `play()`.
 *  • An **interruption** (phone call, Siri, another app taking the route, a
 *    Bluetooth device connecting) leaves the session inactive. Nothing in the app
 *    listened for that, so the UI said "playing" while AVFoundation was silent.
 *  • `setAudioModeAsync` itself is async and can lose a race: a user tapping play
 *    immediately after launch called `play()` before the mode had been applied,
 *    which starts playback with the *default* (silent-switch-respecting, mono
 *    route) configuration.
 *
 * So: activate before every play, re-apply the mode after every interruption, and
 * allow the mode to be re-applied cheaply rather than only at mount.
 *
 * The retry policy is isolated here so it can be tested without audio hardware.
 */

export interface AudioSessionOptions {
  /** Applies playback mode (silent switch, background, interruption behaviour). */
  applyMode: () => Promise<void>;
  /** Explicitly activates the audio session. */
  activate: () => Promise<void>;
  /** Deactivates the session, for a full teardown. */
  deactivate: () => Promise<void>;
  /** Optional hook for logging/telemetry. */
  onError?: (stage: string, error: unknown) => void;
  /** Delay between activation attempts, in ms. */
  retryDelayMs?: number;
  /** How many times to retry activation before giving up. */
  retries?: number;
}

/**
 * Serialises every session operation.
 *
 * Without this, `/play/ → pause → play` issued two overlapping activations and
 * the second `setAudioModeAsync` could land after a `play()`, resetting the
 * session mid-stream. All commands now run one at a time, in order.
 */
export function createAudioSession(options: AudioSessionOptions) {
  const { applyMode, activate, deactivate, onError, retryDelayMs = 160, retries = 3 } = options;
  let queue: Promise<void> = Promise.resolve();
  let modeApplied = false;
  /** True while the session is believed active; play() re-activates if unsure. */
  let active = false;

  const run = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    // Keep the chain alive even when a task rejects.
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const ensureMode = async () => {
    if (modeApplied) return;
    try {
      await applyMode();
      modeApplied = true;
    } catch (error) {
      // A failed mode call is recoverable: the next play retries it.
      modeApplied = false;
      onError?.('applyMode', error);
      throw error;
    }
  };

  /**
   * Activate with bounded retries.
   *
   * Activation fails transiently while the system is still tearing down the
   * previous route (a call just ended, a Bluetooth device just disconnected), so
   * a short retry window recovers most of these without bothering the user.
   */
  const activateWithRetry = async () => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        await activate();
        active = true;
        return true;
      } catch (error) {
        lastError = error;
        onError?.(`activate:${attempt}`, error);
        if (attempt < retries) await wait(retryDelayMs * (attempt + 1));
      }
    }
    active = false;
    onError?.('activate:final', lastError);
    return false;
  };

  return {
    /** Apply mode once, then activate. Safe to call before every play. */
    prepareForPlayback(): Promise<boolean> {
      return run(async () => {
        // The mode must be applied first: activating with the wrong mode gives a
        // session that is active but silent through the iPhone's mute switch.
        await ensureMode().catch(() => undefined);
        if (active) return true;
        return activateWithRetry();
      });
    },

    /** Re-apply everything after an interruption or a route change. */
    recover(reason: string): Promise<boolean> {
      return run(async () => {
        onError?.(`recover:${reason}`, null);
        modeApplied = false;
        active = false;
        await ensureMode().catch(() => undefined);
        return activateWithRetry();
      });
    },

    /** Re-apply the mode without forcing a new activation (cheap, idempotent). */
    refreshMode(): Promise<void> {
      return run(async () => {
        modeApplied = false;
        await ensureMode().catch(() => undefined);
      });
    },

    /** Whether the last operation left the session active. */
    get active() {
      return active;
    },

    /** Mark the session inactive — e.g. the system reported it was interrupted. */
    markInterrupted() {
      active = false;
      modeApplied = false;
    },

    /** Full teardown. Never throws. */
    shutdown(): Promise<void> {
      return run(async () => {
        active = false;
        modeApplied = false;
        try {
          await deactivate();
        } catch (error) {
          onError?.('deactivate', error);
        }
      });
    },
  };
}

export type AudioSession = ReturnType<typeof createAudioSession>;
