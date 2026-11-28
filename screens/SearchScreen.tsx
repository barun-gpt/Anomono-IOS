import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SelectionBar } from '../components/SelectionBar';
import { GlassIcon, SongRow } from '../components/ui';
import { getSong } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, Song } from '../lib/types';

export function SearchScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const pool = useMemo(() => [...player.library, ...player.online], [player.library, player.online]);
  const results = useMemo(() => {
    if (!query) return player.recents.map(getSong).filter((s): s is Song => !!s);
    return pool.filter((s) => `${s.title} ${s.artist} ${s.album} ${s.genre}`.toLowerCase().includes(query));
  }, [player.recents, pool, query]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <GlassIcon name="chevron-back" onPress={() => nav.goBack()} label="Back" />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Songs, artists, Chrome finds"
          placeholderTextColor={theme.textMute}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={{ flex: 1, backgroundColor: theme.card, color: theme.text, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.medium, fontSize: 16 }}
        />
      </View>
      <View style={{ marginTop: 12 }}><SelectionBar songs={results} /></View>
      <Text style={{ color: theme.textMute, fontFamily: font.medium, marginTop: 8, marginBottom: 6, paddingHorizontal: 20 }}>
        {query ? `${results.length} results` : 'Recently played'}
      </Text>
      <FlatList
        data={results}
        keyExtractor={(s) => s.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 40 }}
        renderItem={({ item }) => (
          <SongRow
            song={item}
            onPress={() => {
              player.playSong(item, results, { id: 'search', name: 'Search', kind: 'search' });
              nav.navigate('NowPlaying');
            }}
          />
        )}
        ListEmptyComponent={<Text style={{ color: theme.textMute, padding: 20 }}>No matches in your library or online.</Text>}
      />
    </KeyboardAvoidingView>
  );
}
