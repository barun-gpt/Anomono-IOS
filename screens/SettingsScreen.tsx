import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { HSlider, Press, useDock } from '../components/ui';
import { usePlayer } from '../lib/player';
import { THEME_META, THEMES_LIST, font, useTheme } from '../lib/theme';
import type { SortMode2 } from '../lib/types';

/**
 * Settings screen.
 *
 * The header "⋯" menu used to be a grab-bag of navigation, playback options and
 * destructive-ish toggles all in one floating panel. Those belong here, in a
 * stable, scrollable, labelled place — the menu is now only navigation.
 */
export function SettingsScreen() {
  const { theme, setThemeId, themeId } = useTheme();
  const player = usePlayer();
  const dock = useDock();

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title="Settings" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: dock.listPad }} showsVerticalScrollIndicator={false}>
        <Section title="Appearance">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {THEMES_LIST.map((id) => {
              const on = id === themeId;
              const meta = THEME_META.find((m) => m.id === id);
              return (
                <Press
                  key={id}
                  label={`${meta?.name ?? id} theme`}
                  onPress={() => setThemeId(id)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 999,
                    backgroundColor: on ? theme.accent : theme.card,
                  }}
                >
                  <Text style={{ color: on ? theme.accentText : theme.text, fontFamily: font.medium, fontSize: 13 }}>
                    {meta?.name ?? id}
                  </Text>
                </Press>
              );
            })}
          </View>
        </Section>

        <Section title="Playback">
          <Toggle
            icon="phone-portrait-outline"
            label="Background playback"
            detail="Keep playing with the screen off"
            value={player.settings.playInBackground}
            onChange={(v) => player.updateSettings({ playInBackground: v })}
          />
          <Toggle
            icon="flash-outline"
            label="Crossfade"
            detail="Fade 2 seconds into the next song"
            value={player.settings.crossfade}
            onChange={(v) => player.updateSettings({ crossfade: v })}
          />
          <Toggle
            icon="play-forward-outline"
            label="Auto-advance"
            detail="Start the next collection when one ends"
            value={player.settings.autoNextPlaylist}
            onChange={(v) => player.updateSettings({ autoNextPlaylist: v })}
          />
          <Toggle
            icon="pulse-outline"
            label="Haptics"
            detail="Subtle taps on buttons and rows"
            value={player.settings.haptics}
            onChange={(v) => player.updateSettings({ haptics: v })}
          />
          <View style={{ paddingHorizontal: 4, paddingTop: 8 }}>
            <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 15 }}>Default volume</Text>
            <HSlider value={player.settings.autoSync ? player.volume : player.volume} onChange={player.setVolume} />
          </View>
        </Section>

        <Section title="Library">
          <Toggle
            icon="sync-outline"
            label="Auto-sync on launch"
            detail="Re-scan your folders every time the app opens"
            value={player.settings.autoSync}
            onChange={(v) => player.updateSettings({ autoSync: v })}
          />
          <Toggle
            icon="download-outline"
            label="Keep files on this iPhone"
            detail="Copy imported songs into the app so they always play"
            value={player.settings.keepAccess}
            onChange={(v) => player.updateSettings({ keepAccess: v })}
          />
          <View style={{ paddingHorizontal: 4, paddingTop: 8 }}>
            <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 15, marginBottom: 8 }}>Sort songs by</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(['recent', 'title', 'artist', 'album'] as SortMode2[]).map((mode) => {
                const on = (player.settings.sort2 ?? 'recent') === mode;
                return (
                  <Press
                    key={mode}
                    label={`Sort by ${mode}`}
                    onPress={() => player.updateSettings({ sort2: mode })}
                    style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: on ? theme.accent : theme.card }}
                  >
                    <Text style={{ color: on ? theme.accentText : theme.text, fontFamily: font.medium, fontSize: 13, textTransform: 'capitalize' }}>
                      {mode}
                    </Text>
                  </Press>
                );
              })}
            </View>
          </View>
        </Section>

        <Section title="Storage">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Ionicons name="musical-notes-outline" size={20} color={theme.text} />
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.regular, fontSize: 15 }}>Songs in library</Text>
            <Text style={{ color: theme.textMute, fontFamily: font.medium, fontSize: 14 }}>{player.library.length}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Ionicons name="folder-outline" size={20} color={theme.text} />
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.regular, fontSize: 15 }}>Synced folders</Text>
            <Text style={{ color: theme.textMute, fontFamily: font.medium, fontSize: 14 }}>{player.folders.length}</Text>
          </View>
        </Section>

        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, lineHeight: 18, marginTop: 20, textAlign: 'center' }}>
          Anomono 1.0.0
          {'\n'}Local music player. Your files stay on this iPhone.
        </Text>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ marginBottom: 22 }}>
      <Text
        style={{
          color: theme.textMute,
          fontFamily: font.semibold,
          fontSize: 12,
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          marginBottom: 8,
          paddingHorizontal: 4,
        }}
      >
        {title}
      </Text>
      <View style={{ backgroundColor: theme.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6 }}>
        {children}
      </View>
    </View>
  );
}

function Toggle({
  icon,
  label,
  detail,
  value,
  onChange,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 }}>
      <Ionicons name={icon} size={20} color={theme.text} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 15 }}>{label}</Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 1 }}>{detail}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: theme.divider, true: theme.accent }}
        thumbColor="#fff"
      />
    </View>
  );
}
