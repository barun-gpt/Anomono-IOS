import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { SelectionBar } from '../components/SelectionBar';
import { EmptyState, OptionRow, Pill, SongRow } from '../components/ui';
import { bytesLabel } from '../lib/format';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { Song } from '../lib/types';

export function DownloadsScreen() {
  const { theme } = useTheme();
  const player = usePlayer();
  // Resolve against the full library, not just the online catalog: imported
  // songs that were "downloaded" used to disappear from this screen because
  // getSong() does not know about imported ids.
  const byId = new Map(player.allSongs.map((s) => [s.id, s]));
  const songs = player.downloads
    .map((id) => byId.get(id))
    .filter((s): s is Song => !!s);
  const pending = Object.entries(player.inProgress);
  const failed = Object.values(player.downloadMeta).filter((d) => d.status === 'failed');
  const bytes = songs.reduce((sum, s) => sum + (player.downloadMeta[s.id]?.bytes ?? 0), 0);
  const known = songs.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title="Downloads" />
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
            <View style={{ backgroundColor: theme.card, borderRadius: 18, padding: 16 }}>
              <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 28 }}>{songs.length}</Text>
              <Text style={{ color: theme.textMute, marginTop: 2 }}>
                songs on this iPhone{known ? ` · ${bytesLabel(bytes)}` : ''}
              </Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.track, marginTop: 12, overflow: 'hidden' }}>
                <View style={{ width: `${Math.min(100, songs.length * 6)}%`, height: 6, backgroundColor: theme.fill }} />
              </View>
            </View>
            <View style={{ marginTop: 12 }}>
              <SelectionBar songs={songs} />
              <OptionRow>
                <Pill
                  icon="play"
                  label="Play All"
                  onPress={() => songs.length && player.playAll(songs, { id: 'downloads', name: 'Downloads', kind: 'downloads' })}
                />
                {songs.length ? (
                  <Pill
                    icon="shuffle"
                    label="Shuffle"
                    onPress={() => songs.length && player.playAll(songs, { id: 'downloads', name: 'Downloads', kind: 'downloads' }, true)}
                  />
                ) : null}
              </OptionRow>
            </View>
            {pending.map(([id, p]) => {
              const song = byId.get(id);
              return (
                <View key={id} style={{ marginTop: 12 }}>
                  <Text style={{ color: theme.text, fontFamily: font.medium }}>{song?.title ?? 'Song'}</Text>
                  <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.track, marginTop: 6, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.round(p * 100)}%`, height: 4, backgroundColor: theme.fill }} />
                  </View>
                </View>
              );
            })}
            {failed.map((entry) => {
              const song = byId.get(entry.id);
              return (
                <View key={entry.id} style={{ marginTop: 12 }}>
                  <Text style={{ color: theme.danger, fontFamily: font.medium }}>{song?.title ?? 'Song'} failed to download</Text>
                  <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 2 }} numberOfLines={2}>{entry.error ?? 'Try again later'}</Text>
                </View>
              );
            })}
          </View>
        }
        renderItem={({ item }) => (
          <View>
            <SongRow
              song={item}
              onPress={() => player.playSong(item, songs, { id: 'downloads', name: 'Downloads', kind: 'downloads' })}
            />
            <Text
              accessibilityRole="button"
              onPress={() => player.removeDownload(item.id)}
              style={{ color: theme.danger, fontSize: 12, paddingLeft: 72, marginBottom: 6 }}
            >
              Remove download
            </Text>
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="cloud-download-outline"
            title="No downloads"
            body="Save online songs for offline play. Local tracks are already on this iPhone."
          />
        }
      />
    </View>
  );
}
