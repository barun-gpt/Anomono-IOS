import * as Haptics from 'expo-haptics';

export function tap() {
  Haptics.selectionAsync().catch(() => {});
}

export function impact() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}
