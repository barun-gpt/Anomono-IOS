import * as Haptics from 'expo-haptics';

/**
 * Haptics used to fire on every press regardless of user preference. A tiny
 * module-level flag (kept in sync by the player store) lets settings turn it off.
 */
let enabled = true;

export function setHapticsEnabled(value: boolean) {
  enabled = value;
}

export function tap() {
  if (!enabled) return;
  Haptics.selectionAsync().catch(() => {});
}

/**
 * Kept for callers that want a stronger confirmation than `tap()`. These are
 * currently unused by the UI, so they stay tiny and side-effect-free.
 */
export function impact() {
  if (!enabled) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

export function success() {
  if (!enabled) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
