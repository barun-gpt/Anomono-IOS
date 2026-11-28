import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { font, useTheme } from '../lib/theme';
import { Glass, useDock } from './ui';

/**
 * Three primary destinations. "Online Music" was removed: the app is a local
 * player, so a tab of demo streams was the wrong thing in the primary nav.
 * "Library" replaces it and is where albums/artists/playlists/favourites live.
 */
const TABS = [
  { label: 'Tracks', icon: 'musical-notes' as const },
  { label: 'Library', icon: 'albums-outline' as const },
  { label: 'Playlist', icon: 'list' as const },
];

export function GlassTabBar({ index, onChange }: { index: number; onChange: (i: number) => void }) {
  const { theme } = useTheme();
  const dock = useDock();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  const stretch = useSharedValue(1);
  const pad = 5;
  const tabW = Math.max(0, (w - pad * 2) / TABS.length);

  useEffect(() => {
    if (!tabW) return;
    x.value = withSpring(index * tabW, { damping: 16, stiffness: 180, mass: 0.75 });
    stretch.value = withSequence(withTiming(1.28, { duration: 150 }), withSpring(1, { damping: 12, stiffness: 190 }));
  }, [index, stretch, tabW, x]);

  const lens = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { scaleX: stretch.value }],
  }));

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ position: 'absolute', left: 16, right: 16, bottom: dock.bottom, zIndex: 12 }}
    >
      <Glass float radius={30} intensity={58} style={{ height: dock.tabH }}>
        {tabW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: pad,
                bottom: pad,
                left: pad,
                width: tabW,
                borderRadius: 24,
                overflow: 'hidden',
                backgroundColor: theme.lens,
                borderWidth: 1,
                borderColor: theme.glassBorder,
              },
              lens,
            ]}
          >
            <LinearGradient colors={[theme.sheen, 'transparent']} style={{ height: 16 }} />
          </Animated.View>
        ) : null}
        <View style={{ flex: 1, flexDirection: 'row' }} accessibilityRole="tablist">
          {TABS.map((t, i) => {
            const on = i === index;
            return (
              <Pressable
                key={t.label}
                style={styles.tab}
                onPress={() => onChange(i)}
                // `tab` is a web-only ARIA role; on iOS the meaningful
                // announcement is "button, selected" with a spoken label.
                accessibilityRole="button"
                accessibilityLabel={t.label}
                accessibilityHint={on ? 'Scrolls this list to the top' : undefined}
                accessibilityState={{ selected: on }}
              >
                <Ionicons name={t.icon} size={18} color={on ? theme.text : theme.textMute} />
                <Text style={{ marginTop: 2, fontSize: 10.5, fontFamily: on ? font.semibold : font.medium, color: on ? theme.text : theme.textMute }}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}

export function GlassSheen({ trigger }: { trigger: number }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const x = useSharedValue(-200);
  useEffect(() => {
    x.value = -width * 0.35;
    x.value = withTiming(width * 1.15, { duration: 720, easing: Easing.out(Easing.cubic) });
  }, [trigger, width, x]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { rotate: '16deg' }],
  }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 18 }]}>
      <Animated.View style={[{ position: 'absolute', top: -120, bottom: -120, width: 110 }, style]}>
        <LinearGradient
          colors={['transparent', theme.sheen, 'rgba(255,255,255,0.05)', 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
