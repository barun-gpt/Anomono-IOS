import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { Song } from '../lib/types';
import { Cover, Pill } from './ui';

/**
 * The "..." sheet for a selection of tracks.
 *
 * The old selection bar exposed Play / Favourite / Repeat inline, which meant
 * a row of pills that grew with every feature. Long-press multi-select now
 * leads here instead: one list of actions, plus a playlist picker and a
 * confirmation step for the destructive one.
 */
export function TrackActionsSheet({
  ids,
  onClose,
}: {
  ids: string[];
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newName, setNewName] = useState('');
  const [sheet, setSheet] = useState<'menu' | 'playlists'>('menu');

  const songs = ids
    .map((id) => player.allSongs.find((s) => s.id === id))
    .filter((s): s is Song => !!s);
  const count = songs.length;
  const playable = songs.filter((s) => s.origin === 'online' || !!s.fileUri || player.downloads.includes(s.id));
  const allFav = count > 0 && songs.every((s) => player.isFav(s.id));

  const close = () => {
    setConfirmDelete(false);
    setSheet('menu');
    setNewName('');
    onClose();
  };

  if (!count) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={close} />
        <View
          style={{
            backgroundColor: theme.bg,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            maxHeight: '88%',
            paddingBottom: Math.max(insets.bottom, 16),
            width: '100%',
            maxWidth: 480,
            alignSelf: 'center',
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.divider }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 22, letterSpacing: -0.4 }}>
                {count} selected
              </Text>
              <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 2 }}>
                {sheet === 'menu' ? 'What would you like to do?' : 'Choose a playlist'}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={theme.text} />
            </Pressable>
          </View>

          {sheet === 'menu' ? (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                <Pill
                  icon="play"
                  label="Play"
                  active
                  onPress={() => {
                    if (!playable.length) {
                      player.flash('None of these can be played');
                      return;
                    }
                    player.playAll(playable, { id: 'selection', name: 'Selection', kind: 'tracks' });
                    close();
                  }}
                />
                <Pill icon="list" label="Queue" onPress={() => {
                  playable.forEach((s) => player.enqueue(s));
                  close();
                }} />
                <Pill icon="shuffle" label="Shuffle" onPress={() => {
                  if (!playable.length) return;
                  player.playAll(playable, { id: 'selection', name: 'Selection', kind: 'tracks' }, true);
                  close();
                }} />
              </View>

              <ActionRow
                icon={allFav ? 'heart-dislike-outline' : 'heart'}
                label={allFav ? 'Remove from Favourites' : 'Add to Favourites'}
                onPress={() => {
                  player.favouriteMany(songs.map((s) => s.id), !allFav);
                  close();
                }}
              />
              <ActionRow
                icon="albums-outline"
                label="Add to Playlist"
                detail={`${player.playlists.filter((p) => p.kind === 'user').length}`}
                onPress={() => setSheet('playlists')}
              />
              <ActionRow
                icon="download-outline"
                label="Download for offline"
                onPress={() => {
                  songs.forEach((s) => player.download(s));
                  close();
                }}
              />
              <ActionRow
                icon="trash-outline"
                label="Delete from Library"
                destructive
                onPress={() => setConfirmDelete(true)}
              />
            </ScrollView>
          ) : (
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
              <Pressable
                accessibilityRole="button"
                onPress={() => setSheet('menu')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, marginBottom: 4 }}
              >
                <Ionicons name="chevron-back" size={16} color={theme.textMute} />
                <Text style={{ color: theme.textMute, fontFamily: font.medium, fontSize: 13 }}>Back</Text>
              </Pressable>
              {player.playlists.filter((p) => p.kind === 'user').map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  onPress={() => {
                    player.addManyToPlaylist(p.id, songs.map((s) => s.id));
                    close();
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                >
                  <Cover uri={p.artwork ?? ''} fallback={theme.card} style={{ width: 44, height: 44, borderRadius: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontFamily: font.medium }}>{p.name}</Text>
                    <Text style={{ color: theme.textMute, fontSize: 12 }}>{p.songIds.length} songs</Text>
                  </View>
                  <Ionicons name="add" size={18} color={theme.text} />
                </Pressable>
              ))}
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="New playlist name"
                placeholderTextColor={theme.textMute}
                returnKeyType="done"
                accessibilityLabel="New playlist name"
                onSubmitEditing={() => {
                  if (!newName.trim()) return;
                  player.createPlaylist(newName.trim(), songs.map((s) => s.id));
                  setNewName('');
                  close();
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
              <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 8 }}>
                Press return to create a playlist with all {count} selected.
              </Text>
            </ScrollView>
          )}

          {confirmDelete ? (
            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: theme.divider,
                paddingHorizontal: 20,
                paddingTop: 14,
                marginTop: 4,
              }}
            >
              <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15 }}>
                Delete {count} song{count === 1 ? '' : 's'}?
              </Text>
              <Text style={{ color: theme.textMute, fontSize: 13, marginTop: 4, lineHeight: 19 }}>
                This removes them from your library, playlists and favourites, and deletes the copies
                Anomono made on this iPhone. Your originals in Files are untouched.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pill icon="trash" label={`Delete ${count}`} active onPress={() => {
                  player.deleteSongs(songs.map((s) => s.id));
                  close();
                }} />
                <Pill label="Cancel" onPress={() => setConfirmDelete(false)} />
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function ActionRow({
  icon,
  label,
  detail,
  destructive,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail?: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const color = destructive ? theme.danger : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }}
    >
      <Ionicons name={icon} size={19} color={color} />
      <Text style={{ flex: 1, color, fontFamily: font.medium, fontSize: 15 }}>{label}</Text>
      {detail ? <Text style={{ color: theme.textMute, fontSize: 12 }}>{detail}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={theme.textMute} />
    </Pressable>
  );
}
