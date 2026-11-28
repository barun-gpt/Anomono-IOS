import React from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { EqBars, Pill } from '../components/ui';
import { BANDS, EQ_PRESETS, clampGain, presetById } from '../lib/eq';
import { usePlayer } from '../lib/player';
import { useTheme } from '../lib/theme';

export function EqualizerScreen() {
  const { theme } = useTheme();
  const player = usePlayer();

  const setGain = (index: number, value: number) => {
    const next = [...player.eqGains];
    next[index] = clampGain(value);
    const stillPreset = EQ_PRESETS.find((p) => p.gains.every((g, i) => g === next[i]));
    player.setEq(stillPreset ? stillPreset.id : 'custom', next);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title="Equalizer" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', marginBottom: 12 }}>
          <EqBars color={theme.accent} active={player.isPlaying} />
          <Text style={{ color: theme.textMute, marginTop: 8 }}>
            {player.isPlaying ? 'Responding to playback' : 'Play a song to see the curve move'}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
          {EQ_PRESETS.map((p) => (
            <Pill
              key={p.id}
              label={p.name}
              active={player.eqPreset === p.id}
              onPress={() => player.setEq(p.id, p.gains)}
            />
          ))}
          {player.eqPreset === 'custom' ? <Pill label="Custom" active onPress={() => {}} /> : null}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }}>
          {BANDS.map((band, i) => (
            <VSlider
              key={band}
              label={band}
              value={player.eqGains[i] ?? 0}
              color={theme.fill}
              track={theme.track}
              onChange={(v) => setGain(i, v)}
              onReset={() => setGain(i, 0)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
          <Pill icon="refresh" label="Reset curve" onPress={() => player.setEq('flat', presetById('flat').gains)} />
          <Pill icon="musical-notes-outline" label="Vocal" onPress={() => player.setEq('vocal', presetById('vocal').gains)} />
          <Pill icon="pulse" label="Bass" onPress={() => player.setEq('bass', presetById('bass').gains)} />
        </View>
        <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 18, lineHeight: 18 }}>
          Gains are remembered on this iPhone and follow you between themes. Tap a band label to reset that band.
        </Text>
        {Platform.OS === 'web' ? (
          <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 10, lineHeight: 18 }}>
            Preview only: the web build has no 8-band audio graph, so curves are stored and drawn but not applied.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function VSlider({
  label,
  value,
  onChange,
  onReset,
  color,
  track,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  onReset: () => void;
  color: string;
  track: string;
}) {
  const h = 140;
  const pct = (value + 6) / 12;
  const update = (y: number) => {
    const clamped = Math.min(h, Math.max(0, y));
    onChange(6 - (clamped / h) * 12);
  };
  return (
    <View style={{ alignItems: 'center', width: 36 }}>
      <Text style={{ color, fontSize: 10, marginBottom: 6, fontVariant: ['tabular-nums'] }}>
        {value > 0 ? `+${value}` : value}
      </Text>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={`${label} hertz`}
        accessibilityValue={{ min: -6, max: 6, now: value }}
        style={{ height: h, width: 28, alignItems: 'center', justifyContent: 'flex-end' }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => update(e.nativeEvent.locationY)}
        onResponderMove={(e) => update(e.nativeEvent.locationY)}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          onChange(clampGain(value + (e.nativeEvent.actionName === 'increment' ? 0.5 : -0.5)))
        }
      >
        <View style={{ width: 4, height: h, borderRadius: 2, backgroundColor: track, overflow: 'hidden', justifyContent: 'flex-end' }}>
          <View style={{ height: Math.max(4, pct * h), backgroundColor: color }} />
        </View>
      </View>
      <Text
        accessibilityRole="button"
        accessibilityLabel={`Reset ${label} hertz band`}
        onPress={onReset}
        style={{ fontSize: 10, marginTop: 6, color: '#8E8E93' }}
      >
        {label}
      </Text>
    </View>
  );
}
