import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassTabBar } from '../components/TabBar';
import { MiniPlayer } from '../components/MiniPlayer';
import { useChrome } from '../components/chrome';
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
  /**
   * Tab history, so "back" can mean "the tab I came from".
   *
   * The tab bar is local state, not a navigator, so a back-swipe inside the shell
   * had nothing to pop. Keeping a small history makes the gesture behave the way
   * users expect — swipe right and you return to where you were — and at the first
   * tab it falls through to the platform's own exit behaviour.
   */
  const [history, setHistory] = useState<number[]>([]);
  const tabIndex = history.length ? history[history.length - 1] : 0;
  const tab = tabIndex;
  const setTab = useCallback(
    (next: number) => {
      setHistory((prev) => {
        const current = prev.length ? prev[prev.length - 1] : 0;
        if (next === current) return prev;
        return [...prev, next];
      });
    },
    [],
  );

  /** Go back one step: previous tab, or leave the app if this is the first tab. */
  const goBack = useCallback(() => {
    let handled = false;
    setHistory((prev) => {
      if (prev.length > 1) {
        handled = true;
        return prev.slice(0, -1);
      }
      // Let a pushed screen pop first if one is somehow still mounted.
      if (nav.canGoBack()) {
        handled = true;
        nav.goBack();
        return prev;
      }
      return prev;
    });
    if (!handled) {
      // Nothing left in the shell: hand control to the OS (suspend on iOS).
      BackHandler.exitApp();
    }
  }, [nav]);

  /**
   * Hardware/gesture back on Android, and the same action for the tab bar.
   * On iOS the edge swipe is provided by the gesture below.
   */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (history.length > 1) {
        goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [goBack, history.length]);

  /**
   * Swipe right from the left edge → previous tab.
   *
   * `activeOffsetX` keeps this from stealing vertical list scrolling, and the
   * gesture is limited to the left edge so it does not fight a horizontal rail
   * inside a screen.
   */
  const swipeBack = Gesture.Pan()
    .activeOffsetX(24)
    .failOffsetY([-24, 24])
    .onEnd((event) => {
      if (event.translationX > 70 && Math.abs(event.translationY) < 60) {
        runOnJS(goBack)();
      }
    });
  /**
   * Tapping the already-selected tab scrolls that list back to the top — the
   * iOS convention users expect, which previously did nothing at all.
   */
  const scrollTop = useRef<() => void>(null) as ScrollToTopRef;
  /**
   * Titles only. The eyebrow logo row and the "{n} songs · {n} folders" line were
   * decoration on top of a list that already stated its own contents, and they
   * pushed the first row further down on every tab. The one thing worth keeping is
   * scan feedback, which appears only while a scan is actually running.
   */
  const titles = ['Tracks', 'Library', 'Playlist'];
  const scanning = player.syncing ? `Scanning ${player.scanLabel || 'folders'}…` : null;

  return (
    <GestureDetector gesture={swipeBack}>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 20, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, paddingRight: 8, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.bold, fontSize: 34, letterSpacing: -1 }}>
              {titles[tab]}
            </Text>
            {scanning ? (
              <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>
                {scanning}
              </Text>
            ) : null}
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
      </View>
    </GestureDetector>
  );
}
