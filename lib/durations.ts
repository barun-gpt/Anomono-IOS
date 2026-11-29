/**
 * Track lengths, resolved once per file and remembered.
 *
 * Imported tracks are created with `duration: 0` because a folder walk copies
 * files without decoding them — asking AVFoundation for the length of a hundred
 * files during a scan would be slow and would hand the user a frozen spinner.
 * The consequence was every row in every list reading `0:00`, which is what this
 * module fixes: the length of a file is looked up the first time it is needed,
 * written back to the track, and persisted with the library.
 *
 * The native lookup lives behind an injectable probe so the resolution logic —
 * caching, de-duplication of concurrent requests, failure handling — is testable
 * without an audio subsystem.
 */

export type DurationProbe = (uri: string) => Promise<number>;

/** Guards against a broken file pinning a row at "loading" forever. */
const PROBE_TIMEOUT_MS = 6000;

interface ResolverOptions {
  /** Reads the real length of an audio file, in seconds. */
  probe: DurationProbe;
  /** Called once per successfully resolved uri so the value can be persisted. */
  onResolved?: (uri: string, seconds: number) => void;
  timeoutMs?: number;
}

export function createDurationResolver({ probe, onResolved, timeoutMs = PROBE_TIMEOUT_MS }: ResolverOptions) {
  /** uri -> seconds. A failed probe is cached as 0 so it is not retried in a loop. */
  const cache = new Map<string, number>();
  /** uri -> in-flight request, so ten rows for one file issue one probe. */
  const pending = new Map<string, Promise<number>>();
  /**
   * uris whose probe produced no answer because nothing could measure them yet
   * (the audio engine is created after the first render). These are retried rather
   * than cached as 0 — caching that first "nothing available" answer is exactly
   * the kind of bug that leaves a screen of 0:00 with no path back.
   */
  const unresolved = new Set<string>();

  const resolve = (uri: string): Promise<number> => {
    if (!uri) return Promise.resolve(0);
    const known = cache.get(uri);
    if (known !== undefined) return Promise.resolve(known);
    // A previous attempt found nothing; fall through and try again.
    const inFlight = pending.get(uri);
    if (inFlight) return inFlight;

    const request = (async () => {
      let seconds = 0;
      try {
        // A file the OS cannot open (revoked access, half-copied import) must
        // not hang the row that asked for it.
        const probed = await Promise.race([
          probe(uri),
          new Promise<number>((res) => setTimeout(() => res(0), timeoutMs)),
        ]);
        seconds = Number.isFinite(probed) && probed > 0 ? probed : 0;
      } catch {
        seconds = 0;
      }
      pending.delete(uri);
      if (seconds > 0) {
        cache.set(uri, seconds);
        unresolved.delete(uri);
        onResolved?.(uri, seconds);
      } else {
        // Unknown, not zero: the same file may be measurable once the engine is up.
        unresolved.add(uri);
      }
      return seconds;
    })();

    pending.set(uri, request);
    return request;
  };

  return {
    resolve,
    /** A length known without asking the native player (already stored). */
    peek: (uri: string) => cache.get(uri),
    /** True when a previous probe could not measure this file. */
    isUnresolved: (uri: string) => unresolved.has(uri),
    /** Seed from persisted data so a launch does not re-probe the whole library. */
    seed: (uri: string, seconds: number) => {
      if (uri && seconds > 0) cache.set(uri, seconds);
    },
    clear: () => {
      cache.clear();
      pending.clear();
      unresolved.clear();
    },
  };
}

export type DurationResolver = ReturnType<typeof createDurationResolver>;
