import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Cover, Press, useDock } from '../components/ui';
import type { IconName } from '../components/ui';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef } from '../lib/types';

/**
 * The Library tab.
 *
 * Replaces the old "Online Music" catalogue. The app is a local-music player, so
 * a tab of streamable demo content was the wrong thing to put in the primary
 * navigation — this is where users actually go to drill into their own music.
 *
 * Layout: a grid of large tap targets (each ≥ 96pt tall, well above the 44pt
 * minimum) followed by "recently added". Everything is a real destination
 * rather than a dead-end row.
 */
export function LibraryScreen({ scrollTop }: { scrollTop?: ScrollToTopRef }) {
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const scrollRef = useRef<ScrollView>(null);
  const [pressed, setPressed] = useState<string | null>(null);

  useEffect(() => {
    if (!scrollTop) return;
    scrollTop.current = () => scrollRef.current?.scrollTo({ y: 0, animated: true });
    return () => {
      scrollTop.current = null;
    };
  }, [scrollTop]);

  const counts = useMemo(() => {
    const albums = new Set(player.library.map((s) => s.album).filter(Boolean));
    const artists = new Set(player.library.map((s) => s.artist).filter(Boolean));
    return {
      songs: player.library.length,
      albums: albums.size,
      artists: artists.size,
      playlists: player.playlists.filter((p) => p.kind === 'user').length,
      favourites: player.favourites.length,
      folders: player.folders.length,
    };
  }, [player.favourites.length, player.folders.length, player.library, player.playlists]);

  const recent = useMemo(
    () => [...player.library].sort((a, b) => 0).slice(0, 6),
    [player.library],
  );

  const tiles: { key: string; label: string; detail: string; icon: IconName; to: () => void; accent?: boolean }[] = [
    {
      key: 'songs',
      label: 'All Songs',
      detail: `${counts.songs} track${counts.songs === 1 ? '' : 's'}`,
      icon: 'musical-notes',
      to: () => nav.navigate('Library', { section: 'AllSongs' }),
      accent: true,
    },
    {
      key: 'albums',
      label: 'Albums',
      detail: `${counts.albums} album${counts.albums === 1 ? '' : 's'}`,
      icon: 'disc',
      to: () => nav.navigate('Library', { section: 'Albums' }),
    },
    {
      key: 'artists',
      label: 'Artists',
      detail: `${counts.artists} artist${counts.artists === 1 ? '' : 's'}`,
      icon: 'mic',
      to: () => nav.navigate('Library', { section: 'Artists' }),
    },
    {
      key: 'playlists',
      label: 'Playlists',
      detail: `${counts.playlists} playlist${counts.playlists === 1 ? '' : 's'}`,
      icon: 'albums',
      to: () => nav.navigate('Library', { section: 'Playlists' }),
    },
    {
      key: 'favourites',
      label: 'Favourites',
      detail: `${counts.favourites} saved`,
      icon: 'heart',
      to: () => nav.navigate('Library', { section: 'Favourites' }),
    },
    {
      key: 'folders',
      label: 'Folders',
      detail: `${counts.folders} synced`,
      icon: 'folder',
      to: () => nav.navigate('Library', { section: 'Folders' }),
    },
  ];

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: dock.listPad, paddingTop: 4 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {tiles.map((tile) => {
          const wide = tile.key === 'songs';
          return (
            <Press
              key={tile.key}
              label={`${tile.label}, ${tile.detail}`}
              onPress={tile.to}
              onPressIn={() => setPressed(tile.key)}
              onPressOut={() => setPressed(null)}
              style={{
                width: wide ? '100%' : '48%',
                flexGrow: wide ? 0 : 1,
                minWidth: wide ? undefined : 150,
                height: wide ? 108 : 96,
                borderRadius: 20,
                // A tint on the hero tile makes the primary destination obvious;
                // everything else stays on the same neutral surface.
                backgroundColor: tile.accent ? theme.accent : theme.card,
                padding: 16,
                justifyContent: 'space-between',
                opacity: pressed === tile.key ? 0.72 : 1,
              }}
            >
              <Ionicons name={tile.icon} size={24} color={tile.accent ? theme.accentText : theme.text} />
              <View>
                <Text
                  numberOfLines={1}
                  style={{
                    color: tile.accent ? theme.accentText : theme.text,
                    fontFamily: font.semibold,
                    fontSize: wide ? 20 : 16,
                  }}
                >
                  {tile.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: tile.accent ? theme.accentText : theme.textMute,
                    opacity: tile.accent ? 0.78 : 1,
                    fontFamily: font.regular,
                    fontSize: 12,
                    marginTop: 2,
                  }}
                >
                  {tile.detail}
                </Text>
              </View>
            </Press>
          );
        })}
      </View>

      {recent.length ? (
        <>
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 17, marginTop: 26, marginBottom: 12, paddingHorizontal: 2 }}>
            Recently added
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
            {recent.map((song) => (
              <Press
                key={song.id}
                label={`Play ${song.title}`}
                onPress={() => player.playSong(song, recent, { id: 'recent-added', name: 'Recently added', kind: 'tracks' })}
                style={{ width: 116 }}
              >
                <Cover uri={song.artwork} fallback={song.fallback} style={{ width: 116, height: 116, borderRadius: 18 }} />
                <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.medium, fontSize: 13, marginTop: 8 }}>
                  {song.title}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 11, marginTop: 1 }}>
                  {song.artist}
                </Text>
              </Press>
            ))}
          </ScrollView>
        </>
      ) : null}

      <Press
        label="Add music"
        onPress={() => nav.navigate('Sync')}
        style={{
          marginTop: 22,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: theme.card,
          borderRadius: 18,
          padding: 16,
          borderWidth: 1,
          borderColor: theme.divider,
        }}
      >
        <Ionicons name="add-circle-outline" size={22} color={theme.accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15 }}>Add music</Text>
          <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 2 }}>
            Import files or grant a folder to sync automatically
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.textMute} />
      </Press>
    </ScrollView>
  );
}
