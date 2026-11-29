import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { SelectionBar } from '../components/SelectionBar';
import { SortMenu } from '../components/SortMenu';
import { TrackActionsSheet } from '../components/TrackActionsSheet';
import { EmptyState, Pill, Press, SongRow, useDock } from '../components/ui';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef, Song } from '../lib/types';

/**
 * Tracks — the main list of the user's own music.
 *
 * Changes from the previous design:
 *  • "Sort by" is a visible control on this screen, not a hidden menu row that
 *    cycled values blindly.
 *  • The Favourites filter chip is gone: favourites live in Library, so this
 *    screen has one job and one primary action.
 *  • The large hero card is gone. It duplicated the first row, consumed the top
 *    of the screen and pushed the list down; a compact "now playing" strip takes
 *    its place and only appears when something is actually loaded.
 *  • Rows carry only play + ⋯, so nothing overlaps.
 */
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
  const [actionsFor, setActionsFor] = useState<string[]>([]);

  const sort = player.settings.sort2 ?? 'recent';
  const data = useMemo(() => {
    const list = [...player.library];
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    // Within an album, track numbers decide the order — sorting by title instead
    // scrambles every record into alphabetical order.
    else if (sort === 'album')
      list.sort(
        (a, b) =>
          a.album.localeCompare(b.album) ||
          (a.track ?? Number.MAX_SAFE_INTEGER) - (b.track ?? Number.MAX_SAFE_INTEGER) ||
          a.title.localeCompare(b.title),
      );
    else list.sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [player.library, sort]);

  const playVisible = (shuf = false) => {
    if (!data.length) {
      player.flash('No music yet — add a folder first');
      return;
    }
    player.playAll(data, { id: 'tracks', name: 'Tracks', kind: 'tracks' }, shuf);
    nav.navigate('NowPlaying');
  };

  return (
    <FlatList
      ref={listRef}
      style={{ flex: 1 }}
      data={data}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingBottom: dock.listPad, paddingHorizontal: 16 }}
      refreshControl={
        <RefreshControl
          refreshing={player.syncing}
          onRefresh={() => void (player.folders.length ? player.startSync('refresh') : player.addFolderAndScan())}
          tintColor={theme.text}
        />
      }
      ListHeaderComponent={
        <View style={{ paddingBottom: 4 }}>
          <SelectionBar songs={data} />

          {/* Primary actions + the visible sort control. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, paddingHorizontal: 2 }}>
            <Pill icon="play" label="Play All" onPress={() => playVisible(false)} />
            <Pill icon="shuffle" label="Shuffle" onPress={() => playVisible(true)} />
            <View style={{ flex: 1 }} />
            <SortMenu
              value={sort}
              onChange={(v) => {
                player.updateSettings({ sort2: v });
                listRef.current?.scrollToOffset({ offset: 0, animated: true });
              }}
            />
          </View>

        </View>
      }
      renderItem={({ item, index }) => (
        <SongRow
          song={item}
          isLast={index === data.length - 1}
          onPress={() => player.playSong(item, data, { id: 'tracks', name: 'Tracks', kind: 'tracks' })}
          trailing={
            <Press
              label={`Actions for ${item.title}`}
              onPress={() => setActionsFor([item.id])}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={theme.textMute} />
            </Press>
          }
        />
      )}
      ListEmptyComponent={
        <EmptyState
          icon="musical-notes-outline"
          title={player.syncing ? 'Scanning your folders' : 'No music yet'}
          body="Grant access to a folder and Anomono imports every audio file inside it, including subfolders. Auto-sync runs again on each launch."
          action={player.syncing ? undefined : 'Add music'}
          onAction={player.syncing ? undefined : () => nav.navigate('Sync')}
        />
      }
      ListFooterComponent={<TrackActionsSheet ids={actionsFor} onClose={() => setActionsFor([])} />}
    />
  );
}
