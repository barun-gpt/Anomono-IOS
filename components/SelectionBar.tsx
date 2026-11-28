import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePlayer } from '../lib/player';
import { useSelection } from '../lib/selection';
import { font, useTheme } from '../lib/theme';
import type { Song } from '../lib/types';
import { TrackActionsSheet } from './TrackActionsSheet';
import { Pill } from './ui';

/**
 * Multi-select bar for track lists.
 *
 * Selection is entered by long-pressing a row. The bar offers:
 *   • Select all / Deselect all  (one tap, `songs` is the visible list)
 *   • an explicit ✕ that exits selection mode
 *   • the "..." action sheet (favourite, playlist, delete, download, queue)
 */
export function SelectionBar({ songs }: { songs: Song[] }) {
  const { theme } = useTheme();
  const sel = useSelection();
  const player = usePlayer();
  const [actionsOpen, setActionsOpen] = useState(false);

  if (!sel.active) return null;

  const all = songs.length > 0 && songs.every((s) => sel.has(s.id));
  const picked = songs.filter((s) => sel.has(s.id));

  return (
    <View
      style={{
        marginBottom: 10,
        backgroundColor: theme.card,
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, color: theme.text, fontFamily: font.semibold, fontSize: 14 }}>
          {sel.count} selected
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={all ? 'Deselect all' : 'Select all'}
          onPress={() => (all ? sel.clear() : sel.selectAll(songs.map((s) => s.id)))}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 }}
        >
          <Ionicons name={all ? 'remove-circle-outline' : 'checkmark-done'} size={16} color={theme.text} />
          <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 13 }}>
            {all ? 'Deselect all' : 'Select all'}
          </Text>
        </Pressable>
        {/* The ✕ exits selection mode entirely, distinct from "Deselect all". */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Exit selection"
          onPress={sel.clear}
          hitSlop={10}
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.bg,
          }}
        >
          <Ionicons name="close" size={16} color={theme.text} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
        <Pill
          icon="play"
          label="Play"
          onPress={() => {
            if (!picked.length) return;
            player.playAll(picked, { id: 'selection', name: 'Selection', kind: 'tracks' });
          }}
        />
        <Pill
          icon="heart-outline"
          label="Favourite"
          onPress={() => player.favouriteMany(picked.map((s) => s.id), true)}
        />
        {/* The three dots open the full action sheet. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More actions"
          onPress={() => setActionsOpen(true)}
          hitSlop={8}
          style={{
            width: 38,
            height: 34,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.accent,
          }}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={theme.accentText} />
        </Pressable>
      </View>

      <TrackActionsSheet
        ids={actionsOpen ? picked.map((s) => s.id) : []}
        onClose={() => {
          setActionsOpen(false);
          // Acting on a selection ends the selection, matching iOS Files.
          sel.clear();
        }}
      />
    </View>
  );
}
