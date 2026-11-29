import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { SelectionBar } from '../components/SelectionBar';
import { TrackActionsSheet } from '../components/TrackActionsSheet';
import { Cover, EmptyState, Pill, Press, SongRow, useDock } from '../components/ui';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { LibraryRoute, RootStackParamList, Song } from '../lib/types';

/**
 * One screen for every Library destination.
 *
 * Kept as a single route with a `section` param rather than six near-identical
 * files: the list rendering, empty states and selection plumbing are shared, and
 * only the grouping differs. Albums/Artists render group headers, not ad-hoc
 * nested lists, so scrolling stays smooth and the tap target is the whole row.
 */
export function LibrarySectionScreen() {
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute();
  const section = ((route.params as { section?: LibraryRoute } | undefined)?.section ?? 'AllSongs') as LibraryRoute;
  const [actionsFor, setActionsFor] = useState<string[]>([]);

  const titles: Record<LibraryRoute, string> = {
    AllSongs: 'All Songs',
    Albums: 'Albums',
    Artists: 'Artists',
    Playlists: 'Playlists',
    Favourites: 'Favourites',
    Folders: 'Folders',
  };

  const songs = useMemo(() => {
    const base = player.library;
    if (section === 'Favourites') return base.filter((s) => player.favourites.includes(s.id));
    return base;
  }, [player.favourites, player.library, section]);

  /**
   * Tracks grouped by album or artist. The group *name* is the row title and the
   * artist sits underneath — the app previously highlighted the album name and
   * demoted the song title, which read backwards.
   */
  const groups = useMemo(() => {
    const out = new Map<string, Song[]>();
    if (section !== 'Albums' && section !== 'Artists') return out;
    for (const song of songs) {
      const key = section === 'Albums' ? song.album || 'Unknown Album' : song.artist || 'Unknown Artist';
      const list = out.get(key);
      if (list) list.push(song);
      else out.set(key, [song]);
    }
    return out;
  }, [section, songs]);

  if (section === 'Albums' || section === 'Artists') {
    const entries = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StackHeader title={titles[section]} />
        <FlatList
          data={entries}
          keyExtractor={([name]) => name}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: dock.listPad }}
          ListEmptyComponent={
            <EmptyState
              icon={section === 'Albums' ? 'disc-outline' : 'mic-outline'}
              title={`No ${section.toLowerCase()} yet`}
              body="Import music or grant a folder and your library will be organised here automatically."
              action="Add music"
              onAction={() => nav.navigate('Sync')}
            />
          }
          renderItem={({ item: [name, tracks] }) => (
            <Press
              label={`${name}, ${tracks.length} songs`}
              onPress={() => nav.navigate('Collection', { kind: section === 'Albums' ? 'album' : 'artist', name })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}
            >
              <Cover
                uri={tracks[0]?.artwork}
                fallback={tracks[0]?.fallback ?? theme.card}
                style={{ width: 56, height: 56, borderRadius: section === 'Albums' ? 14 : 28 }}
              />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>
                  {name}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>
                  {section === 'Albums' ? tracks[0]?.artist : `${tracks.length} song${tracks.length === 1 ? '' : 's'}`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMute} />
            </Press>
          )}
        />
      </View>
    );
  }

  if (section === 'Playlists') {
    const mine = player.playlists.filter((p) => p.kind === 'user');
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StackHeader title="Playlists" />
        <FlatList
          data={mine}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: dock.listPad }}
          ListEmptyComponent={
            <EmptyState
              icon="albums-outline"
              title="No playlists yet"
              body="Create one from the ⋯ menu on any song, or from the Playlists tile."
            />
          }
          renderItem={({ item: p }) => (
            <Press
              label={p.name}
              onPress={() => nav.navigate('Playlist', { id: p.id })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}
            >
              <Cover uri={p.artwork ?? ''} fallback={theme.card} style={{ width: 56, height: 56, borderRadius: 14 }} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>{p.name}</Text>
                <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>
                  {p.songIds.length} song{p.songIds.length === 1 ? '' : 's'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMute} />
            </Press>
          )}
        />
      </View>
    );
  }

  if (section === 'Folders') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <StackHeader title="Folders" />
        <FlatList
          data={player.folders}
          keyExtractor={(f) => f.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: dock.listPad }}
          ListHeaderComponent={
            <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 10 }}>
              <Pill icon="add" label="Add folder" active onPress={() => void player.addFolderAndScan()} />
              <Pill
                icon={player.syncing ? 'hourglass-outline' : 'sync'}
                label={player.syncing ? 'Syncing…' : 'Sync now'}
                onPress={() => void player.startSync('refresh')}
              />
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="folder-open-outline"
              title="No folders yet"
              body="Grant access to a folder and Anomono imports every audio file inside it, subfolders included."
              action="Choose a folder"
              onAction={() => void player.addFolderAndScan()}
            />
          }
          renderItem={({ item: f }) => {
            const scan = player.folderScan[f.id];
            return (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="folder" size={20} color={theme.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, fontSize: 15 }}>{f.name}</Text>
                  <Text numberOfLines={1} style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 12, marginTop: 2 }}>
                    {scan ? `${scan.found} new` : 'Waiting for first scan'}
                  </Text>
                </View>
                <Press label={`Remove ${f.name}`} onPress={() => player.removeFolder(f.id)}>
                  <Text style={{ color: theme.danger, fontFamily: font.medium, fontSize: 13 }}>Remove</Text>
                </Press>
              </View>
            );
          }}
        />
      </View>
    );
  }

  // AllSongs / Favourites — the shared track list.
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title={titles[section]} />
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: dock.listPad }}
        ListHeaderComponent={
          <View style={{ paddingBottom: 6 }}>
            <SelectionBar songs={songs} />
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4, paddingBottom: 8 }}>
              <Pill icon="play" label="Play All" onPress={() => player.playAll(songs, { id: 'library', name: titles[section], kind: 'tracks' })} />
              <Pill
                icon="shuffle"
                label="Shuffle"
                onPress={() => player.playAll(songs, { id: 'library', name: titles[section], kind: 'tracks' }, true)}
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon={section === 'Favourites' ? 'heart-outline' : 'musical-notes-outline'}
            title={section === 'Favourites' ? 'No favourites yet' : 'No songs yet'}
            body={
              section === 'Favourites'
                ? 'Tap the heart in a song’s ⋯ menu to save it here.'
                : 'Import music or grant a folder to sync automatically.'
            }
            action={section === 'Favourites' ? undefined : 'Add music'}
            onAction={section === 'Favourites' ? undefined : () => nav.navigate('Sync')}
          />
        }
        renderItem={({ item }) => (
          <SongRow
            song={item}
            onPress={() => player.playSong(item, songs, { id: 'library', name: titles[section], kind: 'tracks' })}
            trailing={
              <Press
                label={`Actions for ${item.title}`}
                onPress={() => setActionsFor([item.id])}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color={theme.textMute} />
              </Press>
            }
          />
        )}
        ListFooterComponent={<TrackActionsSheet ids={actionsFor} onClose={() => setActionsFor([])} />}
      />
    </View>
  );
}

/** Tracks of a single album or artist, reached from the Albums/Artists lists. */
export function CollectionScreen() {
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const route = useRoute();
  const { kind, name } = (route.params as { kind: 'album' | 'artist'; name: string }) ?? { kind: 'artist', name: '' };
  const [actionsFor, setActionsFor] = useState<string[]>([]);

  const songs = useMemo(() => {
    const matching = player.library.filter((s) =>
      kind === 'album' ? (s.album || 'Unknown Album') === name : (s.artist || 'Unknown Artist') === name,
    );
    /**
     * Album order, not alphabetical order.
     *
     * An album's tracks are numbered; sorting them by title scrambles the record
     * into whatever order the letters happen to fall in. When the files carry
     * track numbers they are honoured, and files without one sort after the
     * numbered ones by title so a partly-tagged album still reads sensibly.
     */
    if (kind === 'album') {
      return [...matching].sort((a, b) => {
        const ta = a.track ?? Number.MAX_SAFE_INTEGER;
        const tb = b.track ?? Number.MAX_SAFE_INTEGER;
        if (ta !== tb) return ta - tb;
        return a.title.localeCompare(b.title);
      });
    }
    return [...matching].sort((a, b) => a.album.localeCompare(b.album) || (a.track ?? 0) - (b.track ?? 0) || a.title.localeCompare(b.title));
  }, [kind, name, player.library]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title={name} />
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: dock.listPad }}
        ListHeaderComponent={
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <Cover uri={songs[0]?.artwork} fallback={songs[0]?.fallback ?? theme.card} style={{ width: 132, height: 132, borderRadius: kind === 'album' ? 20 : 66 }} />
            <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 22, marginTop: 12, textAlign: 'center' }}>{name}</Text>
            <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, marginTop: 2 }}>
              {songs.length} song{songs.length === 1 ? '' : 's'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 8 }}>
              <Pill icon="play" label="Play" active onPress={() => player.playAll(songs, { id: 'collection', name, kind: 'tracks' })} />
              <Pill icon="shuffle" label="Shuffle" onPress={() => player.playAll(songs, { id: 'collection', name, kind: 'tracks' }, true)} />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <SongRow
            song={item}
            // Title first, artist second — the reverse of the old layout.
            subtitle={`${item.artist} · ${item.album}`}
            onPress={() => player.playSong(item, songs, { id: 'collection', name, kind: 'tracks' })}
            trailing={
              <Press
                label={`Actions for ${item.title}`}
                onPress={() => setActionsFor([item.id])}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color={theme.textMute} />
              </Press>
            }
          />
        )}
        ListFooterComponent={<TrackActionsSheet ids={actionsFor} onClose={() => setActionsFor([])} />}
      />
    </View>
  );
}
