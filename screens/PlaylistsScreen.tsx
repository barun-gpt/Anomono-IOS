import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { playlistArt } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';
import type { Playlist, RootStackParamList, ScrollToTopRef } from '../lib/types';
import { Cover, Pill, Press, useDock } from '../components/ui';

export function PlaylistsScreen({ scrollTop }: { scrollTop?: ScrollToTopRef }) {
  const { theme } = useTheme();
  const dock = useDock();
  const player = usePlayer();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();
  const col = (Math.min(width, 480) - 44) / 2;
  const [open, setOpen] = useState(false);
  const listRef = useRef<FlatList<Playlist | { id: 'new' }>>(null);
  useEffect(() => {
    if (!scrollTop) return;
    scrollTop.current = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });
    return () => {
      scrollTop.current = null;
    };
  }, [scrollTop]);
  const [name, setName] = useState('');

  const data: Array<Playlist | { id: 'new' }> = [{ id: 'new' }, ...player.playlists];

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={listRef}
        data={data}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 14, paddingBottom: dock.listPad, paddingTop: 4 }}
        renderItem={({ item }) => {
          if (item.id === 'new') {
            return (
              <Press onPress={() => setOpen(true)} style={{ width: col }} label="New playlist">
                <View
                  style={{
                    width: col,
                    height: col * 1.05,
                    borderRadius: 22,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: theme.textMute,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.card,
                  }}
                >
                  <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>+ New</Text>
                  <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 4 }}>Playlist</Text>
                </View>
              </Press>
            );
          }
          const pl = item as Playlist;
          const count = player.resolve(pl).length;
          const saved = player.savedPlaylists.includes(pl.id);
          return (
            <Press onPress={() => nav.navigate('Playlist', { id: pl.id })} style={{ width: col }} label={pl.name}>
              <View style={{ width: col }}>
                <View style={{ width: col, height: col * 1.05, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: col * 0.28, borderBottomRightRadius: col * 0.28, overflow: 'hidden', backgroundColor: theme.card }}>
                  <Cover uri={playlistArt(pl)} fallback="#111" style={{ width: '100%', height: '100%' }} />
                </View>
                <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.semibold, fontSize: 14, marginTop: 8 }}>
                  {saved ? '♥ ' : ''}{pl.name}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.textMute, fontSize: 12, marginTop: 2 }}>
                  {count} songs
                </Text>
              </View>
            </Press>
          );
        }}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: theme.bg, borderRadius: 22, padding: 18 }}>
            <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 20 }}>New playlist</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Name"
              placeholderTextColor={theme.textMute}
              autoFocus
              returnKeyType="done"
              style={{ marginTop: 14, backgroundColor: theme.card, color: theme.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontFamily: font.medium, fontSize: 16 }}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Pill label="Cancel" onPress={() => setOpen(false)} />
              <Pill
                label="Create"
                active
                onPress={() => {
                  const id = player.createPlaylist(name || 'New Playlist', []);
                  setName('');
                  setOpen(false);
                  nav.navigate('Playlist', { id });
                }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
