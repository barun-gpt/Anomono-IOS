import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSheen, GlassTabBar } from '../components/TabBar';
import { MiniPlayer } from '../components/MiniPlayer';
import { useChrome } from '../components/chrome';
import { Image } from 'expo-image';
import { GlassIcon } from '../components/ui';
import { tap } from '../lib/haptics';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, ScrollToTopRef } from '../lib/types';
import { LibraryScreen } from './LibraryScreen';
import { PlaylistsScreen } from './PlaylistsScreen';
import { TracksScreen } from './TracksScreen';

export function MainShell() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const chrome = useChrome();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [tab, setTab] = useState(0);
  /**
   * Tapping the already-selected tab scrolls that list back to the top — the
   * iOS convention users expect, which previously did nothing at all.
   */
  const scrollTop = useRef<() => void>(null) as ScrollToTopRef;
  const folders = player.folders.length;
  const titles = ['Tracks', 'Library', 'Playlist'];
  const subs = [
    player.syncing
      ? `Scanning ${player.scanLabel || 'folders'}…`
      : `${player.library.length} song${player.library.length === 1 ? '' : 's'} · ${folders} folder${folders === 1 ? '' : 's'}`,
    'Albums, artists and folders',
    `${player.playlists.length} collections`,
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 20, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Image source={require('../assets/images/1795849723198_8143s4cs1.png')} style={{ width: 26, height: 26, borderRadius: 7 }} contentFit="cover" />
              <Text style={{ color: theme.textMute, fontFamily: font.semibold, fontSize: 11, letterSpacing: 1.8 }}>ANOMONO</Text>
            </View>
            <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 34, letterSpacing: -1, marginTop: 2 }}>{titles[tab]}</Text>
            <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>{subs[tab]}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}>
            {/*
              One search affordance and one app menu, in the same place on every
              tab. Previously the menu also appeared on every pushed screen and
              duplicated itself inside Now Playing; those now have their own
              contextual actions.
            */}
            <GlassIcon name="search" label="Search" onPress={() => nav.navigate('Search')} />
            <GlassIcon name="ellipsis-horizontal" label="Menu" onPress={chrome.openMenu} />
          </View>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          {tab === 0 ? <TracksScreen scrollTop={scrollTop} /> : null}
          {tab === 1 ? <LibraryScreen scrollTop={scrollTop} /> : null}
          {tab === 2 ? <PlaylistsScreen scrollTop={scrollTop} /> : null}
        </View>
      </View>
      <MiniPlayer />
      <GlassTabBar
        index={tab}
        onChange={(i) => {
          tap();
          if (i === tab) {
            scrollTop.current?.();
            return;
          }
          setTab(i);
        }}
      />
      <GlassSheen trigger={tab} />
    </View>
  );
}
