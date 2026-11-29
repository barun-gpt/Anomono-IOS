/**
 * Seek clamping, isolated so it can be tested without a native audio player.
 *
 * This is where the reported "dragging the seek bar restarts the song" bug lived.
 * Imported tracks are queued with a placeholder `duration: 1` until AVFoundation
 * reports the real length, and both the engine and the player clamped seeks
 * against that placeholder — so every drag resolved to `Math.min(1, x)`, i.e.
 * ~0 seconds, and the song appeared to jump back to the start.
 *
 * The rule that replaces it:
 *  • a real file is clamped to the length the native player actually reports;
 *  • if that length is not known yet, the requested position is honoured rather
 *    than clamped to a guess (a seek that lands slightly past the end is far less
 *    surprising than a seek that silently rewinds to zero);
 *  • a demo loop keeps its existing wall-clock duration behaviour.
 */
export interface SeekContext {
  /** True when the loaded source is a real audio file, not a bundled demo loop. */
  realFile: boolean;
  /** Length reported by the native player, 0 until it is known. */
  nativeDuration: number;
  /** Length the caller passed to `load()` — a placeholder for imported tracks. */
  trackDuration: number;
}

export function clampSeek(seconds: number, ctx: SeekContext): { target: number; max: number } {
  const requested = Number.isFinite(seconds) ? seconds : 0;
  if (ctx.realFile) {
    const known = ctx.nativeDuration > 0 ? ctx.nativeDuration : 0;
    if (known > 0) {
      return { target: Math.min(Math.max(0, requested), known), max: known };
    }
    // Length unknown: trust the caller instead of clamping to the placeholder.
    return { target: Math.max(0, requested), max: 0 };
  }
  const known = ctx.trackDuration > 0 ? ctx.trackDuration : 0;
  return {
    target: known > 0 ? Math.min(Math.max(0, requested), known) : Math.max(0, requested),
    max: known,
  };
}
