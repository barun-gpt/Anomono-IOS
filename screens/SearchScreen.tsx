import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SelectionBar } from '../components/SelectionBar';
import { EmptyState, GlassIcon, OptionRow, Pill, SongRow } from '../components/ui';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { RootStackParamList, Song } from '../lib/types';

export function SearchScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [q, setQ] = useState('');
  const [field, setField] = useState<'all' | 'title' | 'artist' | 'album'>('all');
  const query = q.trim().toLowerCase();
  const pool = player.allSongs;

  const results = useMemo(() => {
    if (!query) {
      return player.recents
        .map((id) => pool.find((s) => s.id === id))
        .filter((s): s is Song => !!s);
    }
    const hay = (s: Song) =>
      field === 'title'
        ? s.title
        : field === 'artist'
          ? s.artist
          : field === 'album'
            ? s.album
            : `${s.title} ${s.artist} ${s.album} ${s.genre}`;
    const hits = pool.filter((s) => hay(s).toLowerCase().includes(query));
    // Rank: title startsWith > title includes > artist > everything else.
    const score = (s: Song) => {
      const t = s.title.toLowerCase();
      const a = s.artist.toLowerCase();
      if (t.startsWith(query)) return 0;
      if (t.includes(query)) return 1;
      if (a.startsWith(query)) return 2;
      if (a.includes(query)) return 3;
      return 4;
    };
    return [...hits].sort((x, y) => score(x) - score(y) || x.title.localeCompare(y.title));
  }, [field, player.recents, pool, query]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <GlassIcon name="chevron-back" onPress={() => nav.goBack()} label="Back" />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 14 }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Songs, artists, Chrome finds"
            placeholderTextColor={theme.textMute}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search library"
            style={{ flex: 1, color: theme.text, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.medium, fontSize: 16 }}
          />
          {q.length > 0 ? (
            <Text accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQ('')} style={{ color: theme.textMute, paddingHorizontal: 12, fontSize: 18 }}>×</Text>
          ) : null}
        </View>
      </View>
      <View style={{ marginTop: 10 }}>
        <OptionRow>
          {(['all', 'title', 'artist', 'album'] as const).map((f) => (
            <Pill key={f} label={f[0].toUpperCase() + f.slice(1)} active={field === f} onPress={() => setField(f)} />
          ))}
        </OptionRow>
      </View>
      <View style={{ marginTop: 8 }}>
        <SelectionBar songs={results} />
      </View>
      <Text style={{ color: theme.textMute, fontFamily: font.medium, marginTop: 8, marginBottom: 6, paddingHorizontal: 20 }}>
        {query ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Recently played'}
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
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title={query ? 'No matches' : 'Search your music'}
            body={
              query
                ? `Nothing in your library matches “${q.trim()}”. Try a different word or switch the filter.`
                : 'Find a song by title, artist, album or genre, then tap to play it.'
            }
          />
        }
      />
    </KeyboardAvoidingView>
  );
}
