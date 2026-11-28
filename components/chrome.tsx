import Ionicons from '@expo/vector-icons/Ionicons';
import { NavigationContext } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OUTPUTS, playlistArt } from '../lib/catalog';
import { clock, timeLabel } from '../lib/format';
import { tap } from '../lib/haptics';
import { usePlayer } from '../lib/player';
import { THEME_META, THEMES, font, useTheme } from '../lib/theme';
import type { IconName } from './ui';
import type { RootStackParamList, ThemeId } from '../lib/types';
import { Cover, Glass, HSlider, Pill, Press } from './ui';

/** Module-level bridge to the active stack navigator (ChromeProvider sits above it). */
const navRef: { current: NativeStackNavigationProp<RootStackParamList> | null } = { current: null };

/** Lazy navigation so the overlay can render before (or without) a navigator. */
function useLazyNav() {
  const fallback = useContext(NavigationContext) as unknown as
    | NativeStackNavigationProp<RootStackParamList>
    | undefined;
  return useMemo(
    () => ({
      navigate: (name: keyof RootStackParamList, params?: object) => {
        // Resolved at press time: `useNavigation()` throws during render when the
        // overlay is mounted outside the navigator (which crashed the app).
        const nav = navRef.current ?? fallback;
        if (!nav) return;
        (nav.navigate as unknown as (n: string, p?: object) => void)(name, params);
      },
    }),
    [fallback],
  );
}

interface ChromeApi {
  openMenu: () => void;
  openThemes: () => void;
  openSleep: () => void;
  openPlayback: () => void;
  openAdd: (songId: string) => void;
  openSettings: () => void;
  openRate: () => void;
}

const ChromeContext = createContext<ChromeApi | null>(null);

export function useChrome() {
  const ctx = useContext(ChromeContext);
  if (!ctx) throw new Error('useChrome outside provider');
  return ctx;
}

export function ChromeProvider({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [themes, setThemes] = useState(false);
  const [sleep, setSleep] = useState(false);
  const [playback, setPlayback] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [addId, setAddId] = useState<string | null>(null);
  const api = useMemo<ChromeApi>(
    () => ({
      openMenu: () => setMenu(true),
      openThemes: () => setThemes(true),
      openSleep: () => setSleep(true),
      openPlayback: () => setPlayback(true),
      openAdd: (id) => setAddId(id),
      openSettings: () => setSettingsOpen(true),
      openRate: () => setRateOpen(true),
    }),
    [],
  );
  return (
    <ChromeContext.Provider value={api}>
      {children}
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        onThemes={() => {
          setMenu(false);
          setThemes(true);
        }}
        onSleep={() => {
          setMenu(false);
          setSleep(true);
        }}
        onPlayback={() => {
          setMenu(false);
          setPlayback(true);
        }}
        onSettings={() => {
          setMenu(false);
          setSettingsOpen(true);
        }}
        onRate={() => {
          setMenu(false);
          setRateOpen(true);
        }}
        onAdd={(id) => {
          setMenu(false);
          setAddId(id);
        }}
      />
      <ThemeSheet visible={themes} onClose={() => setThemes(false)} />
      <SleepSheet visible={sleep} onClose={() => setSleep(false)} />
      <PlaybackSheet visible={playback} onClose={() => setPlayback(false)} />
      <SettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <RateSheet visible={rateOpen} onClose={() => setRateOpen(false)} />
      <AddSheet songId={addId} onClose={() => setAddId(null)} />
      <Toast />
      <ScreenOff />
    </ChromeContext.Provider>
  );
}

function OverflowMenu({
  visible,
  onClose,
  onThemes,
  onSleep,
  onPlayback,
  onSettings,
  onRate,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  onThemes: () => void;
  onSleep: () => void;
  onPlayback: () => void;
  onSettings: () => void;
  onRate: () => void;
  onAdd: (id: string) => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useContext(NavigationContext);
  navRef.current = navigation as unknown as NativeStackNavigationProp<RootStackParamList> | null;
  const nav = useLazyNav();
  const player = usePlayer();
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withTiming(visible ? 1 : 0, { duration: 180 });
  }, [visible, v]);
  const anim = useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [{ translateY: (1 - v.value) * -8 }, { scale: 0.96 + v.value * 0.04 }],
  }));
  if (!visible) return null;
  const go = (fn: () => void) => {
    onClose();
    fn();
  };
  const song = player.current;
  const album = song
    ? player.playlists.find((p) => p.id === song.albumId) ??
      player.playlists.find((p) => p.kind !== 'smart' && p.kind !== 'user' && p.songIds.includes(song.id))
    : undefined;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 80 }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View style={[{ position: 'absolute', top: insets.top + 78, right: 16, width: 292 }, anim]}>
        <Glass radius={22} intensity={70} float style={{ paddingVertical: 6 }}>
          <MenuRow icon="cloud-download-outline" label="Downloads" detail={String(player.downloads.length)} onPress={() => go(() => nav.navigate('Downloads'))} />
          <MenuRow icon="sync" label="Sync Local Songs" detail={player.settings.autoSync ? 'Auto' : 'Off'} onPress={() => go(() => nav.navigate('Sync'))} />
          <MenuRow icon="speedometer-outline" label="Playback Speed" detail={`${player.rate}x`} onPress={onRate} />
          <MenuRow icon="color-palette-outline" label="Themes" detail={theme.name} onPress={onThemes} />
          <View style={{ height: 1, backgroundColor: theme.divider, marginVertical: 4 }} />
          <MenuRow icon="options-outline" label="Equalizer" detail={player.eqPreset === 'flat' ? 'Flat' : player.eqPreset} onPress={() => go(() => nav.navigate('Equalizer'))} />
          <MenuRow icon="timer-outline" label="Sleep Timer" onPress={onSleep} />
          <MenuRow icon="moon-outline" label="Screen Off" detail="Keeps playing" onPress={() => go(() => player.setScreenOff(true))} />
          <MenuRow icon="phone-portrait-outline" label="Playback" onPress={onPlayback} />
          <MenuRow icon="settings-outline" label="Settings" onPress={onSettings} />
          <MenuRow
            icon="swap-vertical"
            label="Sort Tracks"
            detail={player.settings.sort}
            onPress={() => {
              const order = ['added', 'title', 'artist', 'duration'] as const;
              const n = order[(order.indexOf(player.settings.sort) + 1) % order.length];
              player.updateSettings({ sort: n });
              player.flash(`Sorted by ${n}`);
              onClose();
            }}
          />
          {song ? (
            <>
              <View style={{ height: 1, backgroundColor: theme.divider, marginVertical: 4 }} />
              <MenuRow icon="repeat" label="Repeat 1 song" detail={player.repeat === 'one' ? 'On' : undefined} onPress={() => { player.setRepeatMode('one'); onClose(); }} />
              <MenuRow icon="repeat" label="Repeat all tracks" detail={player.repeat === 'all' ? 'On' : undefined} onPress={() => { player.setRepeatMode('all'); onClose(); }} />
              <MenuRow
                icon={player.isFav(song.id) ? 'heart' : 'heart-outline'}
                label={player.isFav(song.id) ? 'Unfavourite' : 'Favourite'}
                onPress={() => {
                  player.toggleFavourite(song.id);
                  onClose();
                }}
              />
              <MenuRow icon="add-circle-outline" label="Add to Playlist" onPress={() => onAdd(song.id)} />
              <MenuRow icon="play-forward-outline" label="Play Next" onPress={() => { player.playNext(song); onClose(); }} />
              <MenuRow icon="list-outline" label="Add to Queue" onPress={() => { player.enqueue(song); onClose(); }} />
              <MenuRow
                icon="share-outline"
                label="Share"
                onPress={() => {
                  onClose();
                  Share.share({ message: `Listening to ${song.title} by ${song.artist} on Anomono` }).catch(() => {});
                }}
              />
              {album ? (
                <MenuRow icon="albums-outline" label="Go to Album" detail={album.name} onPress={() => go(() => nav.navigate('Playlist', { id: album.id }))} />
              ) : null}
            </>
          ) : null}
        </Glass>
      </Animated.View>
    </View>
  );
}

function MenuRow({ icon, label, detail, onPress }: { icon: IconName; label: string; detail?: string; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 }}
    >
      <Ionicons name={icon} size={18} color={theme.text} />
      <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium, fontSize: 15 }}>{label}</Text>
      {detail ? <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12 }}>{detail}</Text> : null}
    </Pressable>
  );
}

function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={onClose} />
        <View style={{ backgroundColor: theme.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%', paddingBottom: Math.max(insets.bottom, 16), width: '100%', maxWidth: 480, alignSelf: 'center', overflow: 'hidden' }}>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.divider }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }}>
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.bold, fontSize: 22, letterSpacing: -0.4 }}>{title}</Text>
            <Press onPress={onClose} label="Close">
              <Ionicons name="close" size={22} color={theme.text} />
            </Press>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

function ThemeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme, themeId, setThemeId } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title="Themes">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={132} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18, gap: 12 }}>
        {THEME_META.map((meta) => {
          const selected = themeId === meta.id;
          const preview = meta.id === 'auto' ? theme : THEMES[meta.id];
          return (
            <Press
              key={meta.id}
              onPress={() => setThemeId(meta.id as ThemeId)}
              style={{ width: 120 }}
              label={meta.name}
            >
              <View style={{ width: 120, height: 156, backgroundColor: preview.bg, borderRadius: 18, padding: 12, borderWidth: selected ? 2 : 1, borderColor: selected ? preview.accent : preview.glassBorder }}>
                {meta.id === 'auto' ? (
                  <View style={{ height: 42, borderRadius: 10, overflow: 'hidden', flexDirection: 'row', marginBottom: 10 }}>
                    <View style={{ flex: 1, backgroundColor: THEMES.light.bg }} />
                    <View style={{ flex: 1, backgroundColor: THEMES.dark.accent }} />
                  </View>
                ) : (
                  <View
                    style={{
                      width: 34,
                      height: 42,
                      alignSelf: 'center',
                      marginBottom: 10,
                      borderTopLeftRadius: 8,
                      borderTopRightRadius: 8,
                      borderBottomLeftRadius: 17,
                      borderBottomRightRadius: 17,
                      backgroundColor: preview.accent,
                    }}
                  />
                )}
                <Text style={{ color: preview.text, fontFamily: font.semibold, fontSize: 15 }}>{meta.name}</Text>
                <Text style={{ color: preview.textMute, fontFamily: font.regular, fontSize: 11, marginTop: 2 }}>{meta.hint}</Text>
                {selected ? <Ionicons name="checkmark-circle" size={16} color={preview.accent} style={{ position: 'absolute', top: 10, right: 10 }} /> : null}
              </View>
            </Press>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

function SleepSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const { sleep, setSleep } = usePlayer();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [visible]);
  const remaining = sleep?.kind === 'minutes' ? Math.max(0, Math.ceil((sleep.until - now) / 1000)) : null;
  const options: { id: '15' | '30' | '45' | '60' | 'track' | 'playlist' | null; label: string }[] = [
    { id: '15', label: '15 min' },
    { id: '30', label: '30 min' },
    { id: '45', label: '45 min' },
    { id: '60', label: '60 min' },
    { id: 'track', label: 'End of track' },
    { id: 'playlist', label: 'End of playlist' },
    { id: null, label: 'Off' },
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title="Sleep Timer">
      <View style={{ paddingHorizontal: 20, paddingBottom: 16, gap: 10 }}>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 14, lineHeight: 20 }}>
          Playback stops on its own. Tracks still advance with the screen off until the timer ends.
        </Text>
        {remaining != null ? (
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 28, fontVariant: ['tabular-nums'] }}>{clock(remaining, true)}</Text>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
          {options.map((o) => {
            const active = o.id === null ? !sleep : sleep?.kind === 'minutes' ? String(sleep.minutes) === o.id : sleep?.kind === o.id;
            return <Pill key={o.label} label={o.label} active={active} onPress={() => setSleep(o.id)} />;
          })}
        </ScrollView>
      </View>
    </Sheet>
  );
}

function RateSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const player = usePlayer();
  const rates = [0.8, 1, 1.25, 1.5, 2];
  return (
    <Sheet visible={visible} onClose={onClose} title="Playback Speed">
      <View style={{ paddingHorizontal: 20, paddingBottom: 20, gap: 12 }}>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 14 }}>
          Great for podcasts, voice memos, and learning a chorus.
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {rates.map((r) => (
            <Pill key={r} label={`${r}x`} active={player.rate === r} onPress={() => { player.setRate(r); onClose(); }} />
          ))}
        </ScrollView>
      </View>
    </Sheet>
  );
}

function PlaybackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const player = usePlayer();
  return (
    <Sheet visible={visible} onClose={onClose} title="Playback">
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20, gap: 4 }}>
        <Toggle label="Auto-sync local music" detail="Music, Chrome, Downloads, Files, and every folder" value={player.settings.autoSync} onChange={(v) => player.updateSettings({ autoSync: v })} />
        <Toggle label="Play with screen off" detail="Songs advance while the display is asleep" value={player.settings.playInBackground} onChange={(v) => player.updateSettings({ playInBackground: v })} />
        <Toggle label="Auto-switch playlist" detail="When one ends — including with the screen off" value={player.settings.autoNextPlaylist} onChange={(v) => player.updateSettings({ autoNextPlaylist: v })} />
        <Toggle label="Crossfade" detail="Fade the last 2 seconds into the next song" value={player.settings.crossfade} onChange={(v) => player.updateSettings({ crossfade: v })} />
        <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15, marginTop: 14 }}>Volume</Text>
        <HSlider value={player.volume} onChange={player.setVolume} />
        <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15, marginTop: 8 }}>Output</Text>
        {/*
          iOS routes audio itself: plug in AirPods or press the AirPlay button in
          Control Center. The app cannot and must not pick a device, so this is a
          read-only indicator plus a real link to the system picker instructions
          — previously it was a fake picker that claimed to switch output.
        */}
        {OUTPUTS.map((d) => (
          <View
            key={d.id}
            accessibilityRole="text"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: d.id === player.output ? 1 : 0.55 }}
          >
            <Ionicons name={d.icon as IconName} size={18} color={theme.text} />
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium }}>{d.name}</Text>
            {d.id === player.output ? (
              <Text style={{ color: theme.accent, fontFamily: font.semibold, fontSize: 12 }}>Selected</Text>
            ) : null}
          </View>
        ))}
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, lineHeight: 18 }}>
          Switch devices from Control Center’s AirPlay button or by connecting your headphones — iOS handles routing, and the choice is remembered above.
        </Text>
        <View style={{ marginTop: 8 }}>
          <Pill label="Preview playlist handoff" icon="play-forward" onPress={player.previewHandoff} />
        </View>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 12, lineHeight: 18 }}>
          Anomono keeps an audio session running, so the next song starts even with the screen off. When the playlist ends, it opens the next one automatically.
        </Text>
        {player.activity.slice(0, 5).map((a) => (
          <Text key={a.id} style={{ color: theme.textDim, fontFamily: font.regular, fontSize: 12, marginTop: 6 }}>
            {timeLabel(a.at)}  {a.message}
          </Text>
        ))}
      </ScrollView>
    </Sheet>
  );
}

function SettingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const player = usePlayer();
  return (
    <Sheet visible={visible} onClose={onClose} title="Settings">
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 4 }}>
        <Toggle
          label="Haptics"
          detail="A small tap of feedback on every control"
          value={player.settings.haptics}
          onChange={(v) => player.updateSettings({ haptics: v })}
        />
        <Toggle
          label="Play with screen off"
          detail="Keeps the audio session alive in the background"
          value={player.settings.playInBackground}
          onChange={(v) => player.updateSettings({ playInBackground: v })}
        />
        <Toggle
          label="Auto-sync local music"
          detail="Scan Music, Chrome, Downloads, Files and more on launch"
          value={player.settings.autoSync}
          onChange={(v) => player.updateSettings({ autoSync: v })}
        />
        <Toggle
          label="Auto-switch playlist"
          detail="Keep the music going when a playlist ends"
          value={player.settings.autoNextPlaylist}
          onChange={(v) => player.updateSettings({ autoNextPlaylist: v })}
        />
        <Toggle
          label="Crossfade"
          detail="Blend the last two seconds of each song"
          value={player.settings.crossfade}
          onChange={(v) => player.updateSettings({ crossfade: v })}
        />
        <View style={{ height: 1, backgroundColor: theme.divider, marginVertical: 14 }} />
        <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15 }}>Storage</Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 4 }}>
          {player.downloads.length} downloaded · {player.importedCount} imported from Files
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          <Pill icon="folder-open-outline" label="Import music" onPress={() => { onClose(); player.flash('Open Sync → Import from Files'); }} />
          <Pill icon="trash-outline" label="Clear queue" onPress={() => { player.clearQueue(); }} />
        </View>
        <View style={{ height: 1, backgroundColor: theme.divider, marginVertical: 14 }} />
        <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15 }}>About</Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 4, lineHeight: 19 }}>
          Anomono 1.0.0 — a design-faithful music player. Demo songs stream royalty-free bundled loops; your own audio can be imported from the Files app.
        </Text>
      </ScrollView>
    </Sheet>
  );
}

function Toggle({ label, detail, value, onChange }: { label: string; detail: string; value: boolean; onChange: (v: boolean) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 15 }}>{label}</Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 2 }}>{detail}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: theme.divider, true: theme.accent }} thumbColor="#fff" accessibilityLabel={label} />
    </View>
  );
}

function AddSheet({ songId, onClose }: { songId: string | null; onClose: () => void }) {
  const { theme } = useTheme();
  const player = usePlayer();
  const [name, setName] = useState('');
  const song = songId ? player.allSongs.find((s) => s.id === songId) : undefined;
  const mine = player.playlists.filter((p) => p.kind === 'user');
  return (
    <Sheet visible={!!songId} onClose={onClose} title="Add to Playlist">
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: theme.textMute, fontFamily: font.regular, marginBottom: 10 }}>{song ? song.title : 'Song'}</Text>
        {mine.length === 0 ? <Text style={{ color: theme.textDim, marginBottom: 8 }}>No playlists yet. Create one below.</Text> : null}
        {mine.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => {
              if (songId) player.addToPlaylist(p.id, songId);
              onClose();
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
          >
            <Cover uri={playlistArt(p)} fallback={theme.card} style={{ width: 44, height: 44, borderRadius: 10 }} />
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium }}>{p.name}</Text>
            <Ionicons name="add" size={18} color={theme.text} />
          </Pressable>
        ))}
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="New playlist name"
          placeholderTextColor={theme.textMute}
          returnKeyType="done"
          accessibilityLabel="New playlist name"
          onSubmitEditing={() => {
            if (!name.trim() || !songId) return;
            player.createPlaylist(name.trim(), [songId]);
            setName('');
            onClose();
          }}
          style={{
            marginTop: 12,
            backgroundColor: theme.card,
            color: theme.text,
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
            fontFamily: font.medium,
            fontSize: 16,
          }}
        />
      </ScrollView>
    </Sheet>
  );
}

function Toast() {
  const { notice } = usePlayer();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  if (!notice) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 10, left: 18, right: 18, zIndex: 90 }}>
      <Glass radius={16} intensity={60} float style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 14 }}>{notice}</Text>
      </Glass>
    </View>
  );
}

function ScreenOff() {
  const { theme } = useTheme();
  const player = usePlayer();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!player.screenOff) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [player.screenOff]);
  if (!player.screenOff) return null;
  const song = player.current;
  const ratio = song && player.duration > 0 ? Math.min(1, player.progress / player.duration) : 0;
  const nextSong = player.queue[player.index + 1];
  const pack = !nextSong && player.settings.autoNextPlaylist ? player.peekNext() : null;
  const upcoming = nextSong ? `Next · ${nextSong.title}` : pack ? `Playlist ends · ${pack.source.name}` : 'End of queue';
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#050506', zIndex: 100, paddingHorizontal: 22, paddingTop: 72 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="lock-closed" size={14} color="rgba(255,255,255,0.7)" />
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontFamily: font.medium, fontSize: 13 }}>
          Display asleep · audio session active
        </Text>
      </View>
      <Text style={{ color: '#fff', fontFamily: font.bold, fontSize: 64, letterSpacing: -1.5, marginTop: 18 }}>
        {timeLabel(now).slice(0, 5)}
      </Text>
      <Text style={{ color: 'rgba(255,255,255,0.55)', fontFamily: font.regular, marginTop: 4 }}>
        {player.isPlaying ? 'Songs keep switching with the screen off' : 'Playback paused'}
      </Text>
      {song ? (
        <View style={{ marginTop: 28, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.06)' }}>
          <View style={{ flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' }}>
            <Cover uri={song.artwork} fallback={song.fallback} style={{ width: 64, height: 64, borderRadius: 14 }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: '#fff', fontFamily: font.semibold, fontSize: 16 }}>{song.title}</Text>
              <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.65)', marginTop: 2 }}>{song.artist}</Text>
              <Text style={{ color: theme.accent, marginTop: 6, fontFamily: font.medium, fontSize: 12 }}>{upcoming}</Text>
            </View>
          </View>
          <View style={{ height: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
            <View style={{ width: `${ratio * 100}%`, height: 3, backgroundColor: theme.accent }} />
          </View>
        </View>
      ) : null}
      {player.handoff ? (
        <View style={{ marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' }}>
          <Text style={{ color: '#fff', fontFamily: font.semibold }}>Switched playlist</Text>
          <Text style={{ color: 'rgba(255,255,255,0.75)', marginTop: 4 }}>Now playing {player.handoff} · screen off</Text>
        </View>
      ) : null}
      <ScrollView style={{ marginTop: 18, flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {player.activity.slice(0, 8).map((a) => (
          <Text key={a.id} style={{ color: 'rgba(255,255,255,0.62)', fontFamily: font.regular, fontSize: 13 }}>
            {timeLabel(a.at)}   {a.message}
          </Text>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 28 }}>
        <View style={{ flex: 1 }}>
          <Pill label="Preview handoff" onPress={player.previewHandoff} />
        </View>
        <View style={{ flex: 1 }}>
          <Pill label="Wake" icon="sunny-outline" active onPress={() => player.setScreenOff(false)} />
        </View>
      </View>
    </View>
  );
}
