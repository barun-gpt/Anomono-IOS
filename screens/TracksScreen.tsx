import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Text, View, useWindowDimensions } from 'react-native';
import { SelectionBar } from '../components/SelectionBar';
import { TrackActionsSheet } from '../components/TrackActionsSheet';
import { Cover, EmptyState, OptionRow, Pill, Press, useDock } from '../components/ui';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef, Song } from '../lib/types';
import { SongRow } from '../components/ui';

export function TracksScreen({ scrollTop }: { scrollTop?: ScrollToTopRef }) {
  const listRef = useRef<FlatList<Song>>(null);
  useEffect(() => {
    if (!scrollTop) return;
    scrollTop.current = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });
    return () => {
      scrollTop.current = null;
    };
  }, [scrollTop]);
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [favOnly, setFavOnly] = useState(false);
  const [actionsFor, setActionsFor] = useState<string[]>([]);
  const { width } = useWindowDimensions();
  const artW = Math.min(250, Math.min(width, 480) - 120);

  const data = useMemo(() => {
    let list = favOnly ? player.library.filter((s) => player.favourites.includes(s.id)) : [...player.library];
    if (player.settings.sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (player.settings.sort === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
    else if (player.settings.sort === 'duration') list.sort((a, b) => a.duration - b.duration);
    return list;
  }, [favOnly, player.favourites, player.library, player.settings.sort]);

  // No demo fallback: an empty library shows the empty state instead of a
  // fabricated "featured" song that could not be played.
  const hero = player.current ?? player.library[0] ?? null;
  const recentSongs = player.recents
    .map((id) => player.allSongs.find((s) => s.id === id))
    .filter((s): s is Song => !!s)
    .slice(0, 8);

  const playVisible = (shuf = false) => {
    if (!data.length) {
      player.flash(favOnly ? 'No favourites yet' : 'Library is still syncing');
      return;
    }
    player.playAll(data, { id: favOnly ? 'smart-fav' : 'tracks', name: favOnly ? 'Favourites' : 'Tracks', kind: favOnly ? 'smart' : 'tracks' }, shuf);
    nav.navigate('NowPlaying');
  };

  return (
    <FlatList
      ref={listRef}
      style={{ flex: 1 }}
      data={data}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingBottom: dock.listPad, paddingHorizontal: 12 }}
      refreshControl={<RefreshControl refreshing={player.syncing} onRefresh={() => player.startSync('refresh')} tintColor={theme.text} />}
      ListHeaderComponent={
        <View style={{ paddingBottom: 8 }}>
          <View style={{ marginBottom: 12 }}>
            <SelectionBar songs={data} />
            <OptionRow>
              <Pill icon="play" label="Play All" onPress={() => playVisible(false)} />
              <Pill icon="shuffle" label="Shuffle" onPress={() => playVisible(true)} />
              <Pill icon={favOnly ? 'heart' : 'heart-outline'} label="Favourites" active={favOnly} onPress={() => setFavOnly((v) => !v)} />
              {/* One press rescans every granted folder and imports anything new. */}
              <Pill
                icon={player.syncing ? 'hourglass-outline' : 'sync'}
                label={player.syncing ? 'Syncing…' : 'Auto-sync'}
                onPress={() => void (player.folders.length ? player.startSync('refresh') : player.addFolderAndScan())}
              />
            </OptionRow>
          </View>
          {hero ? (
            <Press onPress={() => nav.navigate('NowPlaying')} label="Open player">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10, paddingHorizontal: 4 }}>
                <Cover uri={hero.artwork} fallback={hero.fallback} style={{ width: artW * 0.42, height: artW * 0.42, borderRadius: 16 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textMute, fontFamily: font.medium, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase' }}>
                    {player.isPlaying ? 'Now playing' : 'Up next'}
                  </Text>
                  <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.bold, fontSize: 20, marginTop: 4 }}>
                    {hero.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: theme.textDim, fontFamily: font.regular, fontSize: 14, marginTop: 2 }}>
                    {hero.artist}
                  </Text>
                </View>
              </View>
            </Press>
          ) : null}
          {recentSongs.length > 0 && !favOnly ? (
            <View style={{ marginTop: 8, marginBottom: 6 }}>
              <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16, paddingHorizontal: 8, marginBottom: 8 }}>Recently played</Text>
              <FlatList
                horizontal
                data={recentSongs}
                keyExtractor={(s) => s.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 8, gap: 10 }}
                renderItem={({ item }) => (
                  <Press
                    onPress={() => {
                      player.playSong(item, recentSongs, { id: 'smart-recent', name: 'Recently Played', kind: 'smart' });
                      nav.navigate('NowPlaying');
                    }}
                  >
                    <View style={{ width: 92 }}>
                      <Cover uri={item.artwork} fallback={item.fallback} style={{ width: 92, height: 92, borderRadius: 16 }} />
                      <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.medium, fontSize: 12, marginTop: 6 }}>{item.title}</Text>
                    </View>
                  </Press>
                )}
              />
            </View>
          ) : null}
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16, paddingHorizontal: 8, marginTop: 12, marginBottom: 4 }}>
            {favOnly ? 'Favourites' : 'All tracks'}
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <SongRow
          song={item}
          onPress={() => player.playSong(item, data, { id: favOnly ? 'smart-fav' : 'tracks', name: favOnly ? 'Favourites' : 'Tracks', kind: favOnly ? 'smart' : 'tracks' })}
          // Long-press starts multi-select (handled inside SongRow), this adds a
          // per-row entry point to the same action sheet.
          trailing={
            <Press onPress={() => setActionsFor([item.id])} label={`Actions for ${item.title}`} style={{ paddingHorizontal: 6 }}>
              <Ionicons name="ellipsis-horizontal" size={18} color={theme.textMute} />
            </Press>
          }
        />
      )}
      ListEmptyComponent={
        <EmptyState
          icon={favOnly ? 'heart-outline' : 'sync'}
          title={favOnly ? 'No favourites yet' : player.syncing ? 'Scanning your folders' : 'No music yet'}
          body={
            favOnly
              ? 'Tap the heart on any song. Favourites stay on this phone.'
              : 'Grant access to a folder and Anomono will import every audio file inside it, including subfolders. Auto-sync runs again on each launch.'
          }
          action={favOnly ? undefined : 'Choose a folder'}
          onAction={favOnly ? undefined : () => void player.addFolderAndScan()}
        />
      }
      ListFooterComponent={
        <TrackActionsSheet
          ids={actionsFor}
          onClose={() => setActionsFor([])}
        />
      }
    />
  );
}
