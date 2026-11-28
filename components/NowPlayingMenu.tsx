import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChrome } from './chrome';
import { tap } from '../lib/haptics';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, Song } from '../lib/types';

/**
 * The ⋯ menu **for the track you are playing**.
 *
 * Everything here concerns *this song*, or the act of listening to it: favourite,
 * repeat, lyrics, speed, EQ, sleep timer, queue, playlist, share. The app-wide
 * header menu is deliberately not this — mixing per-track actions into a panel
 * reachable from every tab is what made the old UI unpredictable, because its
 * contents changed depending on what happened to be playing.
 */
export function NowPlayingMenu({
  visible,
  onClose,
  song,
  mode,
  onLyrics,
}: {
  visible: boolean;
  onClose: () => void;
  song: Song;
  mode: 'player' | 'queue' | 'lyrics';
  onLyrics: () => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const chrome = useChrome();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [picker, setPicker] = useState(false);
  const [newName, setNewName] = useState('');
  const fav = player.isFav(song.id);
  const mine = player.playlists.filter((p) => p.kind === 'user');

  /** Close first, then run — otherwise a modal can swallow the queued change. */
  const act = (fn: () => void) => {
    tap();
    onClose();
    const run = () => fn();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  const groupLabel: TextStyle = {
    color: theme.textMute,
    fontFamily: font.semibold,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 16,
    marginBottom: 2,
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (picker) setPicker(false);
        else onClose();
      }}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={onClose} />
        <View
          style={{
            backgroundColor: theme.bg,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            maxHeight: '84%',
            paddingBottom: Math.max(insets.bottom, 14),
            width: '100%',
            maxWidth: 480,
            alignSelf: 'center',
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.divider }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }}>
            {picker ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={() => setPicker(false)}
                hitSlop={10}
                style={{ marginRight: 10 }}
              >
                <Ionicons name="chevron-back" size={22} color={theme.text} />
              </Pressable>
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.bold, fontSize: 19 }}>
                {picker ? 'Add to playlist' : song.title}
              </Text>
              <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 2 }}>
                {picker ? song.title : song.artist}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={theme.text} />
            </Pressable>
          </View>

          {picker ? (
            <ScrollView
              style={{ maxHeight: 420 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {mine.length ? (
                mine.map((p) => {
                  const has = p.songIds.includes(song.id);
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}${has ? ', already added' : ''}`}
                      onPress={() => {
                        if (!has) player.addToPlaylist(p.id, song.id);
                        onClose();
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}
                    >
                      <Ionicons name={has ? 'checkmark-circle' : 'add-circle-outline'} size={20} color={has ? theme.accent : theme.text} />
                      <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium, fontSize: 15 }}>{p.name}</Text>
                      <Text style={{ color: theme.textMute, fontSize: 12 }}>{p.songIds.length}</Text>
                    </Pressable>
                  );
                })
              ) : (
                <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 6 }}>
                  No playlists yet — create one below.
                </Text>
              )}
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="New playlist name"
                placeholderTextColor={theme.textMute}
                returnKeyType="done"
                accessibilityLabel="New playlist name"
                onSubmitEditing={() => {
                  if (!newName.trim()) return;
                  player.createPlaylist(newName.trim(), [song.id]);
                  setNewName('');
                  onClose();
                }}
                style={{
                  marginTop: 14,
                  backgroundColor: theme.card,
                  color: theme.text,
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  paddingVertical: 13,
                  fontFamily: font.medium,
                  fontSize: 15,
                }}
              />
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                <Toggle icon={fav ? 'heart' : 'heart-outline'} label={fav ? 'Favourited' : 'Favourite'} on={fav} onPress={() => act(() => player.toggleFavourite(song.id))} />
                <Toggle
                  icon="repeat"
                  label="Repeat 1"
                  on={player.repeat === 'one'}
                  onPress={() => act(() => player.setRepeatMode(player.repeat === 'one' ? 'off' : 'one'))}
                />
                <Toggle
                  icon="repeat"
                  label="Repeat all"
                  on={player.repeat === 'all'}
                  onPress={() => act(() => player.setRepeatMode(player.repeat === 'all' ? 'off' : 'all'))}
                />
                <Toggle icon="text-outline" label="Lyrics" on={mode === 'lyrics'} onPress={() => act(onLyrics)} />
              </View>

              <Text style={groupLabel}>Listening</Text>
              <Row icon="speedometer-outline" label="Playback speed" detail={`${player.rate}x`} onPress={() => act(chrome.openRate)} />
              <Row icon="options-outline" label="Equaliser" detail={player.eqPreset === 'flat' ? 'Flat' : player.eqPreset} onPress={() => act(() => nav.navigate('Equalizer'))} />
              <Row icon="timer-outline" label="Sleep timer" onPress={() => act(chrome.openSleep)} />
              <Row icon="phone-portrait-outline" label="Background playback" onPress={() => act(chrome.openPlayback)} />

              <Text style={groupLabel}>This song</Text>
              <Row icon="play-forward-outline" label="Play next" onPress={() => act(() => player.playNext(song))} />
              <Row icon="list-outline" label="Add to queue" onPress={() => act(() => player.enqueue(song))} />
              <Row icon="add-circle-outline" label="Add to playlist" onPress={() => setPicker(true)} />
              <Row
                icon={player.isFav(song.id) ? 'heart-dislike-outline' : 'heart-outline'}
                label="Go to artist"
                onPress={() => act(() => nav.navigate('Collection', { kind: 'artist', name: song.artist }))}
                hidden={!song.artist || song.artist === 'Unknown Artist'}
              />
              <Row
                icon="share-outline"
                label="Share"
                onPress={() => {
                  onClose();
                  void Share.share({ message: `Listening to ${song.title} by ${song.artist} on Anomono` }).catch(() => {});
                }}
              />
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Row({
  icon,
  label,
  detail,
  onPress,
  hidden,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail?: string;
  onPress: () => void;
  hidden?: boolean;
}) {
  const { theme } = useTheme();
  if (hidden) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 }}
    >
      <Ionicons name={icon} size={19} color={theme.text} />
      <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium, fontSize: 15 }}>{label}</Text>
      {detail ? <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12 }}>{detail}</Text> : null}
      <Ionicons name="chevron-forward" size={15} color={theme.textMute} />
    </Pressable>
  );
}

function Toggle({
  icon,
  label,
  on,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 14,
        minHeight: 44,
        borderRadius: 999,
        backgroundColor: on ? theme.accent : theme.card,
      }}
    >
      <Ionicons name={icon} size={16} color={on ? theme.accentText : theme.text} />
      <Text style={{ color: on ? theme.accentText : theme.text, fontFamily: font.medium, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
