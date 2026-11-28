import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Text, View } from 'react-native';
import { usePlayer } from '../lib/player';
import { useSelection } from '../lib/selection';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, Song } from '../lib/types';
import { OptionRow, Pill } from './ui';

export function SelectionBar({ songs }: { songs: Song[] }) {
  const { theme } = useTheme();
  const sel = useSelection();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  if (!sel.active) return null;
  const all = songs.length > 0 && songs.every((s) => sel.has(s.id));
  const picked = songs.filter((s) => sel.has(s.id));
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 13, paddingHorizontal: 8, marginBottom: 8 }}>
        {sel.count} selected
      </Text>
      <OptionRow>
        <Pill label={all ? 'Clear' : 'Select all'} icon={all ? 'close' : 'checkmark-done'} onPress={() => (all ? sel.clear() : sel.selectAll(songs.map((s) => s.id)))} />
        <Pill
          label="Play"
          icon="play"
          onPress={() => {
            if (!picked.length) return;
            player.playAll(picked, { id: 'selection', name: 'Selection', kind: 'tracks' });
            nav.navigate('NowPlaying');
          }}
        />
        <Pill
          label="Favourite"
          icon="heart"
          onPress={() => picked.forEach((s) => { if (!player.isFav(s.id)) player.toggleFavourite(s.id); })}
        />
        <Pill
          label="Repeat song"
          icon="repeat"
          onPress={() => {
            const song = picked[0];
            if (!song) return;
            player.playSong(song);
            player.setRepeatMode('one');
            nav.navigate('NowPlaying');
          }}
        />
        <Pill label="Done" onPress={sel.clear} />
      </OptionRow>
    </View>
  );
}
