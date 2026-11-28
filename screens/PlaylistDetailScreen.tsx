import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Text, View, useWindowDimensions } from 'react-native';
import { ArchCover } from '../components/ArchCover';
import { StackHeader } from '../components/Header';
import { SelectionBar } from '../components/SelectionBar';
import { EmptyState, OptionRow, Pill, Press, SongRow, useDock } from '../components/ui';
import { getSong, playlistArt } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, Song } from '../lib/types';
import { Cover } from '../components/ui';

export function PlaylistDetailScreen() {
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Playlist'>>();
  const { width } = useWindowDimensions();
  const pl = player.playlists.find((p) => p.id === route.params.id);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const songs = pl ? player.resolve(pl) : [];
  const shown = songs;
  const saved = pl ? player.savedPlaylists.includes(pl.id) : false;
  const artSong = songs[0] ?? getSong('s-badguy');
  const artW = Math.min(220, Math.min(width, 480) - 140);
  const pool = useMemo(() => [...player.library, ...player.online], [player.library, player.online]);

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
            {artSong ? <ArchCover song={{ ...artSong, artwork: playlistArt(pl), title: pl.name, artist: pl.description }} width={artW} titleSize={16} /> : null}
            <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 12, textAlign: 'center', paddingHorizontal: 24 }}>
              {pl.description} \u00b7 {songs.length} songs
            </Text>
            <View style={{ marginTop: 14, alignSelf: 'stretch' }}>
              <SelectionBar songs={shown} />
              <OptionRow>
                <Pill icon="play" label="Play All" onPress={() => { if (!shown.length) { player.flash('Nothing to play yet'); return; } player.playAll(shown, source); nav.navigate('NowPlaying'); }} />
                <Pill icon="shuffle" label="Shuffle" onPress={() => { if (!shown.length) { player.flash('Nothing to play yet'); return; } player.playAll(shown, source, true); nav.navigate('NowPlaying'); }} />
                <Pill icon={saved ? 'heart' : 'heart-outline'} label="Favourites" active={saved} onPress={() => player.toggleSavedPlaylist(pl.id)} />
                {pl.kind === 'user' ? <Pill icon="add" label="Add songs" onPress={() => setAdding(true)} /> : null}
                {pl.kind === 'user' ? <Pill icon="trash-outline" label="Delete" onPress={() => { player.deletePlaylist(pl.id); nav.goBack(); }} /> : null}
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
        ListEmptyComponent={<EmptyState icon="musical-notes-outline" title="No songs" body="Add songs, or wait for sync to finish." />}
      />
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 54 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, alignItems: 'center' }}>
            <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 22 }}>Add songs</Text>
            <Pill
              label={picked.length ? `Add ${picked.length}` : 'Close'}
              active={picked.length > 0}
              onPress={() => {
                picked.forEach((id) => player.addToPlaylist(pl.id, id));
                setPicked([]);
                setAdding(false);
              }}
            />
          </View>
          <FlatList
            data={pool}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ padding: 12, paddingBottom: dock.listPad }}
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              return (
                <Press onPress={() => setPicked((prev) => (prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]))}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                    <Cover uri={item.artwork} fallback={item.fallback} style={{ width: 44, height: 44, borderRadius: 10 }} />
                    <Text style={{ flex: 1, color: theme.text, fontFamily: font.medium }}>{item.title}</Text>
                    <Text style={{ color: on ? theme.accent : theme.textMute }}>{on ? 'Added' : 'Add'}</Text>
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
