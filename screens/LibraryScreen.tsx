import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Press, useDock } from '../components/ui';
import type { IconName } from '../components/ui';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef } from '../lib/types';

/**
 * The Library tab.
 *
 * Replaces the old "Online Music" catalogue. The app is a local-music player, so
 * a tab of streamable demo content was the wrong thing to put in the primary
 * navigation — this is where users actually go to drill into their own music.
 *
 * Layout: a single column of text rows with hairline separators — the shape the
 * iOS Music app uses for the same job. An earlier version used a grid of square
 * tiles with a count on each; that read as a home screen of widgets and repeated
 * numbers the destination already shows.
 */
export function LibraryScreen({ scrollTop }: { scrollTop?: ScrollToTopRef }) {
  const { theme } = useTheme();
  const dock = useDock();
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

  /**
   * The destinations, in the order the Music app uses: songs first, then the ways
   * of grouping them. No counts — the destination shows its own contents.
   */
  const tiles: { key: string; label: string; icon: IconName; to: () => void }[] = [
    { key: 'songs', label: 'Songs', icon: 'musical-notes', to: () => nav.navigate('Library', { section: 'AllSongs' }) },
    { key: 'playlists', label: 'Playlists', icon: 'list', to: () => nav.navigate('Library', { section: 'Playlists' }) },
    { key: 'artists', label: 'Artists', icon: 'mic', to: () => nav.navigate('Library', { section: 'Artists' }) },
    { key: 'albums', label: 'Albums', icon: 'disc', to: () => nav.navigate('Library', { section: 'Albums' }) },
    { key: 'favourites', label: 'Favourites', icon: 'heart', to: () => nav.navigate('Library', { section: 'Favourites' }) },
    { key: 'folders', label: 'Folders', icon: 'folder', to: () => nav.navigate('Library', { section: 'Folders' }) },
  ];

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: dock.listPad, paddingTop: 2 }}
      showsVerticalScrollIndicator={false}
    >
      {/**
       * A plain list with a hairline between rows, matching the Music app.
       *
       * The previous grid of 96pt tiles ("cards are square shaped") read as a home
       * screen of widgets for what is really a six-item menu, and every tile carried
       * a count that the destination already states. Rows are one line of text, an
       * icon and a chevron; the review line is 56pt tall, well above the 44pt
       * minimum.
       */}
      <View>
        {tiles.map((tile, i) => (
          <View key={tile.key}>
            <Press
              label={tile.label}
              onPress={tile.to}
              onPressIn={() => setPressed(tile.key)}
              onPressOut={() => setPressed(null)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                minHeight: 56,
                paddingVertical: 12,
                opacity: pressed === tile.key ? 0.55 : 1,
              }}
            >
              <Ionicons name={tile.icon} size={22} color={theme.text} />
              <Text style={{ flex: 1, color: theme.text, fontFamily: font.regular, fontSize: 18 }}>{tile.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textMute} />
            </Press>
            {i < tiles.length - 1 ? (
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.divider, marginLeft: 36 }} />
            ) : null}
          </View>
        ))}
      </View>

      <Press
        label="Add music"
        onPress={() => nav.navigate('Sync')}
        style={{ marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 12 }}
      >
        <Ionicons name="add-circle-outline" size={22} color={theme.accent} />
        <Text style={{ flex: 1, color: theme.accent, fontFamily: font.medium, fontSize: 16 }}>Add music</Text>
        <Ionicons name="chevron-forward" size={18} color={theme.textMute} />
      </Press>
    </ScrollView>
  );
}
