import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Text, View } from 'react-native';
import { OUTPUTS } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList } from '../lib/types';
import { Cover, Glass, Press, useDock } from './ui';

export function MiniPlayer() {
  const { theme } = useTheme();
  const dock = useDock();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { current, isPlaying, isBuffering, toggle, isFav, toggleFavourite, output, progress, duration } = usePlayer();
  const pos = progress;
  if (!current) return null;
  // Prefer the measured length: an imported track's queue entry carries a 1s
  // placeholder until the file is loaded, which pinned this bar at 100%.
  const total = duration > 0 ? duration : current.duration || 0;
  const ratio = total ? Math.min(1, pos / total) : 0;
  const device = OUTPUTS.find((d) => d.id === output);
  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: dock.miniBottom, zIndex: 11 }}>
      <Press onPress={() => nav.navigate('NowPlaying')} label="Open now playing">
        <Glass float radius={22} intensity={54} style={{ height: 64, justifyContent: 'center' }}>
          {isBuffering ? (
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' }}>
              <View style={{ width: 28, height: 2, borderRadius: 2, backgroundColor: theme.accent }} />
            </View>
          ) : null}
          <View style={{ position: 'absolute', left: 14, right: 14, top: 0, height: 2, borderRadius: 2, backgroundColor: theme.track }}>
            <View style={{ width: `${ratio * 100}%`, height: 2, backgroundColor: theme.fill }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 10 }}>
            <Cover uri={current.artwork} fallback={current.fallback} style={{ width: 44, height: 44, borderRadius: 12 }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, fontSize: 14 }}>
                {current.title}
              </Text>
              <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 1 }}>
                {current.artist}
                {output !== 'iphone' && device ? `  ·  ${device.name}` : ''}
              </Text>
            </View>
            <Press onPress={() => toggleFavourite(current.id)} label="Favourite">
              <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={isFav(current.id) ? 'heart' : 'heart-outline'} size={18} color={isFav(current.id) ? theme.accent : theme.text} />
              </View>
            </Press>
            <Press onPress={toggle} label={isPlaying ? 'Pause' : 'Play'}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.playerButton, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color={theme.playerIcon} style={{ marginLeft: isPlaying ? 0 : 2 }} />
              </View>
            </Press>
          </View>
        </Glass>
      </Press>
    </View>
  );
}
