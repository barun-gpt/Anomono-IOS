import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { folderLabel } from '../lib/catalog';
import { useSelection } from '../lib/selection';
import { clock } from '../lib/format';
import { tap } from '../lib/haptics';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { Song } from '../lib/types';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function useDock() {
  const insets = useSafeAreaInsets();
  const { current } = usePlayer();
  const bottom = Math.max(insets.bottom, 12);
  const tabH = 64;
  const mini = current ? 72 : 0;
  return {
    bottom,
    tabH,
    miniBottom: bottom + tabH + 10,
    listPad: bottom + tabH + mini + 28,
  };
}

export function Glass({
  children,
  style,
  intensity = 46,
  radius = 24,
  float = false,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  radius?: number;
  float?: boolean;
}) {
  const { theme } = useTheme();
  /**
   * The blur radius is a user preference (Settings → Glass). `intensity` is this
   * surface's own weight within that scale, so a subtle sheet and the floating tab
   * bar still read differently at the same setting.
   */
  const blurPx = Math.max(0, Math.round((theme.glassBlur ?? 22) * (intensity / 46)));
  const inner = (
    <View
      style={[
        {
          borderRadius: radius,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: theme.glassBorder,
          backgroundColor: theme.glass,
        },
        Platform.OS === 'web' && blurPx > 0
          ? ({
              backdropFilter: `blur(${blurPx}px) saturate(165%)`,
              WebkitBackdropFilter: `blur(${blurPx}px) saturate(165%)`,
            } as object)
          : null,
        style,
      ]}
    >
      {blurPx > 0 ? (
        <BlurView
          intensity={Math.min(100, Math.round(blurPx * 2.4))}
          tint={theme.dark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={[theme.sheen, 'transparent']}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '52%' }}
      />
      {children}
    </View>
  );
  if (!float) return inner;
  return (
    <View
      style={{
        shadowColor: theme.glow ? theme.accent : '#000',
        shadowOpacity: theme.glow ? 0.45 : theme.dark ? 0.4 : 0.12,
        shadowRadius: theme.glow ? 18 : 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 10,
      }}
    >
      {inner}
    </View>
  );
}

export function Press({
  children,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
  style,
  fill,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  style?: StyleProp<ViewStyle>;
  fill?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      style={fill ? styles.fill : undefined}
      delayLongPress={320}
      onLongPress={() => {
        tap();
        onLongPress?.();
      }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      onPressIn={() => {
        scale.value = withSpring(0.94, { damping: 16, stiffness: 320 });
        onPressIn?.();
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14, stiffness: 240 });
        onPressOut?.();
      }}
    >
      <Animated.View style={[style, anim, disabled ? { opacity: 0.4 } : null]}>{children}</Animated.View>
    </Pressable>
  );
}

export function GlassIcon({ name, onPress, label }: { name: IconName; onPress?: () => void; label?: string }) {
  const { theme } = useTheme();
  return (
    <Press onPress={onPress} label={label}>
      <Glass radius={22} intensity={40} style={styles.iconBtn}>
        <Ionicons name={name} size={20} color={theme.text} />
      </Glass>
    </Press>
  );
}

export function Pill({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon?: IconName;
  active?: boolean;
  onPress?: () => void;
}) {
  const { theme } = useTheme();
  const color = active ? theme.accentText : theme.text;
  const body = (
    <View style={styles.pillInner}>
      {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
      <Text style={{ color, fontFamily: font.medium, fontSize: 13 }}>{label}</Text>
    </View>
  );
  if (active) {
    return (
      <Press onPress={onPress} label={label}>
        <View style={[styles.pillSolid, { backgroundColor: theme.accent }]}>{body}</View>
      </Press>
    );
  }
  return (
    <Press onPress={onPress} label={label}>
      <Glass radius={999} intensity={32} style={styles.pillGlass}>
        {body}
      </Glass>
    </Press>
  );
}

export function Mark({ size = 16, color }: { size?: number; color?: string }) {
  const { theme } = useTheme();
  const c = color ?? theme.accent;
  return (
    <View
      style={{
        width: size,
        height: size * 1.18,
        borderTopLeftRadius: size * 0.28,
        borderTopRightRadius: size * 0.28,
        borderBottomLeftRadius: size / 2,
        borderBottomRightRadius: size / 2,
        borderWidth: 1.6,
        borderColor: c,
      }}
    />
  );
}

function Bar({ index, color, active }: { index: number; color: string; active: boolean }) {
  const h = useSharedValue(0.35);
  useEffect(() => {
    if (!active) {
      h.value = withTiming(0.3);
      return;
    }
    h.value = withDelay(
      index * 90,
      withRepeat(withSequence(withTiming(1, { duration: 280 + index * 40 }), withTiming(0.25, { duration: 300 })), -1, true),
    );
  }, [active, h, index]);
  const style = useAnimatedStyle(() => ({ height: 3 + h.value * 11 }));
  return <Animated.View style={[{ width: 3, borderRadius: 2, backgroundColor: color }, style]} />;
}

export function EqBars({ color, active }: { color: string; active: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 14, gap: 2 }}>
      {[0, 1, 2].map((i) => (
        <Bar key={i} index={i} color={color} active={active} />
      ))}
    </View>
  );
}

/**
 * A song row, in the style of the iOS Music app.
 *
 * Rows are a plain line of text with a hairline underneath — no thumbnail, no
 * filled card, no rounded box. The artwork is still available in the player and
 * in grouped lists; repeating it in every row made a dense list read as a wall of
 * tiles, and the square thumbnail was the "cards are square shaped" complaint.
 *
 * `showArtwork` exists for the album/artist drill-downs, where the single cover
 * at the top of the screen already does that job.
 */
export function SongRow({
  song,
  onPress,
  onLongPress,
  subtitle,
  trailing,
  showArtwork = false,
  hideArtwork = false,
  leading,
  isLast = false,
}: {
  song: Song;
  onPress: () => void;
  onLongPress?: () => void;
  subtitle?: string;
  trailing?: React.ReactNode;
  /** Render the small cover at the left. Off by default (Apple-Music style). */
  showArtwork?: boolean;
  /** Render a hairline under the row. Suppressed on the last row of a group. */
  isLast?: boolean;
  hideArtwork?: boolean;
  leading?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const sel = useSelection();
  const { current, isPlaying, inProgress, downloads, durationFor } = usePlayer();
  const active = current?.id === song.id;
  const selected = sel.has(song.id);
  /**
   * Title is the primary line and artist/album is secondary. This was inverted
   * before: the row rendered the *album* prominently with the song title in the
   * small line, which made every list read backwards.
   */
  const sub = subtitle ?? `${song.artist}${song.album ? ` · ${song.album}` : ''}`;
  const dl = inProgress[song.id];
  /**
   * An imported file has no stored length until it has been measured, which used
   * to render a confident and wrong `0:00` on every row. Unknown lengths show a
   * dash instead of a false zero.
   */
  const seconds = durationFor ? durationFor(song) : song.duration;
  const time = seconds > 0 ? clock(seconds) : '--:--';

  return (
    <View>
      <View style={[styles.row, { backgroundColor: active ? theme.card : 'transparent' }]}>
        <Press
          onPress={() => (sel.active ? sel.toggle(song.id) : onPress())}
          onLongPress={() => (onLongPress ? onLongPress() : sel.start(song.id))}
          label={`Play ${song.title}`}
          fill
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            {sel.active ? (
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={selected ? theme.accent : theme.textMute}
              />
            ) : null}
            {leading}
            {showArtwork && !hideArtwork ? (
              <View style={[styles.thumb, { backgroundColor: song.fallback }]}>
                <Cover uri={song.artwork} fallback={song.fallback} style={StyleSheet.absoluteFill} />
                {active && isPlaying ? (
                  <View style={styles.thumbEq}>
                    <EqBars color="#fff" active />
                  </View>
                ) : null}
              </View>
            ) : active && isPlaying ? (
              <View style={{ width: 14, alignItems: 'center' }}>
                <EqBars color={theme.accent} active />
              </View>
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                // 17/13 is Apple Music's ratio: the song name carries the row and
                // the artist/album line sits clearly beneath it.
                style={{ color: active ? theme.accent : theme.text, fontFamily: active ? font.semibold : font.medium, fontSize: 17 }}
              >
                {song.title}
                {song.explicit ? <Text style={{ color: theme.textMute, fontSize: 11 }}>  E</Text> : null}
              </Text>
              <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>
                {dl != null ? `Downloading ${Math.round(dl * 100)}%` : downloads.includes(song.id) ? `${sub} · On iPhone` : sub}
              </Text>
            </View>
          </View>
        </Press>
        <View style={styles.meta}>
          {trailing}
          <Text style={[styles.time, { color: theme.textMute, fontFamily: font.regular }]}>{time}</Text>
        </View>
      </View>
      {/* The separator Apple Music uses: inset to the text, not the full width. */}
      {!isLast ? (
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.divider, marginLeft: showArtwork && !hideArtwork ? 68 : 12 }} />
      ) : null}
    </View>
  );
}

export function Cover({
  uri,
  fallback,
  style,
}: {
  uri: string;
  fallback: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ backgroundColor: fallback, overflow: 'hidden' }, style]}>
      <LinearGradient colors={[fallback, '#09090b']} style={StyleSheet.absoluteFill} />
      {/* An empty uri is not a valid image source; it produced a failed request
          per row and a blank grey box instead of the gradient. */}
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={240} cachePolicy="memory-disk" />
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: string;
  onAction?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 28 }}>
      <Mark size={28} />
      <Ionicons name={icon} size={28} color={theme.textMute} style={{ marginTop: 16 }} />
      <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 18, marginTop: 12 }}>{title}</Text>
      <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 14, textAlign: 'center', marginTop: 6, lineHeight: 20 }}>{body}</Text>
      {action && onAction ? (
        <View style={{ marginTop: 16 }}>
          <Pill label={action} onPress={onAction} active />
        </View>
      ) : null}
    </View>
  );
}

export function OptionRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 8, alignItems: 'center' }}>
      {children}
    </ScrollView>
  );
}

/**
 * Flat `accessibilityValue*` props, which react-native-web maps to
 * `aria-valuemin` / `aria-valuemax` / `aria-valuenow`.
 *
 * They are not in React Native's own type surface (iOS reads the nested
 * `accessibilityValue` object instead), so they are applied as a spread rather
 * than fought through the type system. Without them the slider is exposed as
 * "adjustable" with no current value on web, which is both an accessibility bug
 * and the reason a seek regression could not be observed in tests.
 */
function ARIA_SLIDER_VALUE(now: number) {
  return {
    accessibilityValueMin: 0,
    accessibilityValueMax: 100,
    accessibilityValueNow: now,
  } as unknown as Record<string, unknown>;
}

export function HSlider({
  value,
  onChange,
  onActiveChange,
  onScrubStart,
  onScrubEnd,
  center = false,
  step,
  big = false,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  onActiveChange?: (active: boolean) => void;
  /** Fired once when the finger lands, before any movement. */
  onScrubStart?: () => void;
  /** Fired once when the finger lifts, with the final value. */
  onScrubEnd?: (v: number) => void;
  /** Bi-directional slider: 0.5 is the middle, so e.g. EQ gain can go +/-. */
  center?: boolean;
  /** Optional increment so keyboard/AT users still get usable granularity. */
  step?: number;
  /** Taller track and thumb — for the main seek bar, where the target is a thumb. */
  big?: boolean;
  /** Accessibility label; several sliders can be on one screen (Settings). */
  label?: string;
}) {
  const { theme } = useTheme();
  const [w, setW] = React.useState(1);
  const [dragging, setDragging] = React.useState(false);
  // While a finger is down the thumb must follow the finger, not the stale
  // playback value that keeps re-rendering from the 100ms progress tick.
  const [dragValue, setDragValue] = React.useState(value);
  const dragValueRef = React.useRef(value);
  React.useEffect(() => {
    if (!dragging) setDragValue(value);
  }, [dragging, value]);
  const shown = Math.min(1, Math.max(0, dragging ? dragValue : value));
  const quantize = (v: number) => (step ? Math.round(v / step) * step : v);

  const compute = (x: number) => quantize(Math.min(1, Math.max(0, x / Math.max(1, w))));

  /**
   * A seek bar must NOT jump when the finger merely lands on it: the user is
   * aiming for a thumb that is 14pt wide. We only commit a position once the
   * finger has actually moved, or on release after a deliberate tap.
   */
  const begin = (x: number) => {
    dragValueRef.current = value;
    setDragValue(value);
    setDragging(true);
    onActiveChange?.(true);
    onScrubStart?.();
    // A tap far from the thumb is still a seek; a tap near it is not.
    if (Math.abs(compute(x) - value) > 0.02) {
      dragValueRef.current = compute(x);
      setDragValue(compute(x));
    }
  };
  const move = (x: number) => {
    const next = compute(x);
    dragValueRef.current = next;
    setDragValue(next);
    onChange(next);
  };
  const end = () => {
    const final = dragValueRef.current;
    setDragging(false);
    onActiveChange?.(false);
    onChange(final);
    onScrubEnd?.(final);
  };

  const trackH = big ? 6 : 4;
  const thumb = big ? 20 : 14;

  return (
    <View
      style={{ height: big ? 44 : 32, justifyContent: 'center' }}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // Keep the gesture once granted: without this a vertical scroll stealing
      // the responder mid-drag aborts the seek and (worse) leaves `seeking` on.
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => begin(e.nativeEvent.locationX)}
      onResponderMove={(e) => move(e.nativeEvent.locationX)}
      onResponderRelease={end}
      onResponderTerminate={end}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label ?? 'Seek'}
      /**
       * The value must be exposed twice, in two shapes.
       *
       * iOS/VoiceOver reads the nested `accessibilityValue` object. react-native-web
       * only understands the *flat* `accessibilityValueNow/Min/Max` props, so the
       * nested object alone produced an adjustable slider with no `aria-valuenow`
       * on web — invisible to screen readers and untestable.
       */
      accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}
      {...ARIA_SLIDER_VALUE(Math.round(shown * 100))}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const delta = step ?? 0.05;
        const next = e.nativeEvent.actionName === 'increment' ? shown + delta : shown - delta;
        onChange(quantize(Math.min(1, Math.max(0, next))));
      }}
    >
      <View style={{ height: trackH, borderRadius: trackH / 2, backgroundColor: theme.track, overflow: 'hidden' }}>
        {center ? (
          <>
            <View
              style={{
                position: 'absolute',
                left: `${Math.min(50, shown * 100)}%`,
                width: `${Math.abs(shown - 0.5) * 100}%`,
                height: trackH,
                backgroundColor: theme.fill,
              }}
            />
            <View style={{ position: 'absolute', left: '50%', width: 1, height: trackH, backgroundColor: theme.textMute, opacity: 0.5 }} />
          </>
        ) : (
          <View style={{ width: `${Math.round(shown * 100)}%`, height: trackH, backgroundColor: theme.fill }} />
        )}
      </View>
      <View
        style={{
          position: 'absolute',
          left: `${Math.round(shown * 100)}%`,
          marginLeft: -thumb / 2,
          width: thumb,
          height: thumb,
          borderRadius: thumb / 2,
          backgroundColor: theme.fill,
          transform: [{ scale: dragging ? 1.25 : 1 }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pillInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // minHeight 44 keeps every pill a full-size touch target on iOS.
  pillSolid: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 999 },
  pillGlass: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  fill: { flex: 1, minWidth: 0 },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    // 13pt vertical clears the 44pt minimum without a padded card look, and
    // leaves a long title free to run to the trailing controls.
    paddingVertical: 13,
    paddingLeft: 4,
    paddingRight: 2,
    borderRadius: 12,
    gap: 6,
  },
  meta: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  slot: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  time: { width: 46, fontSize: 13, textAlign: 'right', fontVariant: ['tabular-nums'] },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', flexShrink: 0 },
  thumbEq: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.28)' },
  heart: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
