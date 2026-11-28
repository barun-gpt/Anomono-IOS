import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { playlistArt } from '../lib/catalog';
import { GENRES } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef, Song } from '../lib/types';
import { SelectionBar } from '../components/SelectionBar';
import { Cover, OptionRow, Pill, Press, SongRow, useDock } from '../components/ui';

export function OnlineScreen({ scrollTop }: { scrollTop?: ScrollToTopRef }) {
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
  const [genre, setGenre] = useState('All');
  const charts = player.playlists.find((p) => p.id === 'global-chart');
  const [offlineOnly, setOfflineOnly] = useState(false);
  const radios = player.playlists.filter((p) => p.kind === 'radio' || p.kind === 'online');
  const songs = useMemo(() => {
    let list = player.online.filter((s) => genre === 'All' || s.genre === genre);
    if (offlineOnly) list = list.filter((s) => player.downloads.includes(s.id));
    return list;
  }, [genre, offlineOnly, player.downloads, player.online]);

  return (
    <FlatList
      ref={listRef}
      style={{ flex: 1 }}
      data={songs}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingBottom: dock.listPad, paddingHorizontal: 8 }}
      refreshControl={<RefreshControl refreshing={player.syncing} onRefresh={() => player.startSync('refresh')} tintColor={theme.text} />}
      ListHeaderComponent={
        <View style={{ paddingBottom: 8 }}>
          <Press
            onPress={() => {
              if (!charts) return;
              const list = player.resolve(charts);
              if (!list.length) {
                player.flash('Chart is still loading');
                return;
              }
              player.playAll(list, { id: charts.id, name: charts.name, kind: charts.kind });
              nav.navigate('NowPlaying');
            }}
          >
            <LinearGradient colors={[theme.accent, theme.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ marginHorizontal: 8, borderRadius: 22, padding: 18, minHeight: 132, justifyContent: 'flex-end' }}>
              <Text style={{ color: theme.accentText, fontFamily: font.medium, fontSize: 12, letterSpacing: 1 }}>ONLINE</Text>
              <Text style={{ color: theme.accentText, fontFamily: font.bold, fontSize: 26, letterSpacing: -0.5, marginTop: 4 }}>Global Chart</Text>
              <Text style={{ color: theme.accentText, opacity: 0.8, marginTop: 4 }}>Play the songs moving right now</Text>
            </LinearGradient>
          </Press>
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16, marginTop: 18, marginBottom: 8, paddingHorizontal: 8 }}>Stations</Text>
          <FlatList
            horizontal
            data={radios}
            keyExtractor={(p) => p.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 8, gap: 12 }}
            renderItem={({ item }) => (
              <Press onPress={() => nav.navigate('Playlist', { id: item.id })} style={{ width: 148 }}>
                <Cover uri={playlistArt(item)} fallback="#111" style={{ width: 148, height: 148, borderRadius: 18 }} />
                <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, marginTop: 8 }}>{item.name}</Text>
                <Text numberOfLines={1} style={{ color: theme.textMute, fontSize: 12 }}>{item.kind === 'radio' ? 'Radio' : 'Online'}</Text>
              </Press>
            )}
          />
          <View style={{ marginTop: 16 }}>
            <OptionRow>
              {GENRES.map((g) => (
                <Pill key={g} label={g} active={genre === g} onPress={() => setGenre(g)} />
              ))}
              <Pill icon="cloud-download-outline" label="Downloaded" active={offlineOnly} onPress={() => setOfflineOnly((v) => !v)} />
            </OptionRow>
          </View>
          <SelectionBar songs={songs} />
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16, marginTop: 16, marginBottom: 6, paddingHorizontal: 8 }}>Browse</Text>
        </View>
      }
      renderItem={({ item }) => (
        <SongRow
          song={item}
          onPress={() => player.playSong(item, songs, { id: 'online', name: 'Online Music', kind: 'online' })}
        />
      )}
      ListEmptyComponent={
        <View style={{ padding: 28, alignItems: 'center' }}>
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 17 }}>
            {offlineOnly ? 'No downloads in this genre' : 'Nothing here yet'}
          </Text>
          <Text style={{ color: theme.textMute, textAlign: 'center', marginTop: 6, lineHeight: 20 }}>
            {offlineOnly
              ? 'Tap the download pill on a song to save it for offline play.'
              : 'Try another genre, or turn off the Downloaded filter.'}
          </Text>
        </View>
      }
    />
  );
}
