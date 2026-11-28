import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArchCover } from '../components/ArchCover';
import { StackHeader } from '../components/Header';
import { SelectionBar } from '../components/SelectionBar';
import { EmptyState, OptionRow, Pill, Press, SongRow } from '../components/ui';
import { playlistArt } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList } from '../lib/types';
import { Cover } from '../components/ui';

export function PlaylistDetailScreen() {
  const { theme } = useTheme();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Playlist'>>();
  const { width } = useWindowDimensions();
  const pl = player.playlists.find((p) => p.id === route.params.id);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const insets = useSafeAreaInsets();
  const songs = pl ? player.resolve(pl) : [];
  const shown = songs;
  const saved = pl ? player.savedPlaylists.includes(pl.id) : false;
  const totalSec = songs.reduce((sum, s) => sum + s.duration, 0);
  // No demo fallback: a playlist full of imported (artwork-less) tracks now
  // renders its own cover fallback instead of a bundled demo song's art.
  const artSong = songs[0] ?? null;
  const artW = Math.min(220, Math.min(width, 480) - 140);
  const pool = useMemo(() => player.allSongs, [player.allSongs]);

  if (!pl) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StackHeader title="Playlist" />
        <EmptyState icon="albums-outline" title="Missing playlist" body="This collection is no longer on the device." />
      </View>
    );
  }

  const source = { id: pl.id, name: pl.name, kind: pl.kind };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title={pl.name} />
      <FlatList
        data={shown}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ paddingBottom: 40, paddingHorizontal: 12 }}
        ListHeaderComponent={
          <View style={{ alignItems: 'center', paddingBottom: 12 }}>
            <ArchCover
              song={{
                // Imported tracks have no artwork; the playlist art + fallback
                // colour keep the hero renderable without a demo song.
                ...(artSong ?? { artwork: '', fallback: theme.card, title: pl.name, artist: pl.description }),
                artwork: playlistArt(pl),
                title: pl.name,
                artist: pl.description,
              }}
              width={artW}
              titleSize={16}
            />
            <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 12, textAlign: 'center', paddingHorizontal: 24 }}>
              {pl.description} · {songs.length} song{songs.length === 1 ? '' : 's'}
              {songs.length ? ` · ${Math.max(1, Math.round(totalSec / 60))} min` : ''}
            </Text>
            <View style={{ marginTop: 14, alignSelf: 'stretch' }}>
              <SelectionBar songs={shown} />
              <OptionRow>
                <Pill icon="play" label="Play All" onPress={() => { if (!shown.length) { player.flash('Nothing to play yet'); return; } player.playAll(shown, source); nav.navigate('NowPlaying'); }} />
                <Pill icon="shuffle" label="Shuffle" onPress={() => { if (!shown.length) { player.flash('Nothing to play yet'); return; } player.playAll(shown, source, true); nav.navigate('NowPlaying'); }} />
                <Pill icon={saved ? 'heart' : 'heart-outline'} label="Favourites" active={saved} onPress={() => player.toggleSavedPlaylist(pl.id)} />
                <Pill icon="play-forward" label="Queue" onPress={() => { if (!shown.length) { player.flash('Nothing to queue'); return; } shown.forEach((s) => player.enqueue(s)); }} />
                {pl.kind === 'user' ? <Pill icon="add" label="Add songs" onPress={() => setAdding(true)} /> : null}
                {pl.kind === 'user' ? (
                  <Pill
                    icon="trash-outline"
                    label="Delete"
                    onPress={() => {
                      Alert.alert('Delete playlist?', `"${pl.name}" will be removed. Songs stay in your library.`, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => {
                            player.deletePlaylist(pl.id);
                            nav.goBack();
                          },
                        },
                      ]);
                    }}
                  />
                ) : null}
              </OptionRow>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View>
            <SongRow song={item} onPress={() => player.playSong(item, shown, source)} />
            {pl.kind === 'user' ? (
              <Press onPress={() => player.removeFromPlaylist(pl.id, item.id)}>
                <Text style={{ color: theme.textMute, fontSize: 12, paddingLeft: 72, marginTop: -4, marginBottom: 6 }}>Remove</Text>
              </Press>
            ) : null}
          </View>
        )}
        ListEmptyComponent={<EmptyState icon="musical-notes-outline" title="No songs" body="Add songs from your library, or import audio from the Files app." />}
      />
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, alignItems: 'center' }}>
            <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 22 }}>Add songs</Text>
            <Pill
              label={picked.length ? `Add ${picked.length}` : 'Close'}
              active={picked.length > 0}
              onPress={() => {
                if (picked.length) {
                  picked.forEach((id) => player.addToPlaylist(pl.id, id));
                  player.flash(`Added ${picked.length} to ${pl.name}`);
                }
                setPicked([]);
                setAdding(false);
              }}
            />
          </View>
          <View style={{ paddingHorizontal: 16, marginTop: 10 }}>
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder="Find a song"
              placeholderTextColor={theme.textMute}
              accessibilityLabel="Find a song"
              style={{ backgroundColor: theme.card, color: theme.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.medium }}
            />
          </View>
          <FlatList
            data={pool.filter((s) => {
              const needle = filter.trim().toLowerCase();
              if (!needle) return true;
              return `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(needle);
            })}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              const inList = pl.songIds.includes(item.id);
              return (
                <Press
                  disabled={inList}
                  label={inList ? `${item.title} is already in ${pl.name}` : undefined}
                  onPress={() => setPicked((prev) => (prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]))}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, opacity: inList ? 0.45 : 1 }}>
                    <Cover uri={item.artwork} fallback={item.fallback} style={{ width: 44, height: 44, borderRadius: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.medium }}>{item.title}</Text>
                      <Text numberOfLines={1} style={{ color: theme.textMute, fontSize: 12 }}>{item.artist}</Text>
                    </View>
                    {inList ? (
                      <Text style={{ color: theme.textMute, fontSize: 12 }}>In playlist</Text>
                    ) : (
                      // Previously a song that was already in the playlist still
                      // toggled into the selection, so "Add 3" could add zero.
                      <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={on ? theme.accent : theme.textDim} />
                    )}
                  </View>
                </Press>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}
