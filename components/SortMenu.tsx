import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/haptics';
import { font, useTheme } from '../lib/theme';
import type { SortMode2 } from '../lib/types';

const OPTIONS: { id: SortMode2; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { id: 'recent', label: 'Recently added', icon: 'time-outline' },
  { id: 'title', label: 'Title', icon: 'text-outline' },
  { id: 'artist', label: 'Artist', icon: 'person-outline' },
  { id: 'album', label: 'Album', icon: 'disc-outline' },
];

/**
 * "Sort by" control for the Tracks screen.
 *
 * Sorting used to hide inside the app-wide ⋯ menu, where it cycled blindly
 * through values with no idea what the current order was. A labelled control on
 * the screen it affects, showing the active option, is both discoverable and
 * reversible. Rendered as a small popover anchored under the button (not an
 * iOS action sheet) so it stays a one-tap change.
 */
export function SortMenu({ value, onChange }: { value: SortMode2; onChange: (v: SortMode2) => void }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const current = OPTIONS.find((o) => o.id === value) ?? OPTIONS[0];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sort by ${current.label}`}
        accessibilityHint="Opens the sort options"
        onPress={() => {
          tap();
          setOpen((v) => !v);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          // 44pt tall: the minimum comfortable touch target.
          minHeight: 44,
          paddingHorizontal: 12,
          borderRadius: 999,
          backgroundColor: theme.card,
        }}
      >
        <Ionicons name="swap-vertical" size={14} color={theme.text} />
        <Text style={{ color: theme.text, fontFamily: font.medium, fontSize: 13 }}>
          {current.label}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={theme.textMute} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close sort menu"
          />
          <View
            style={{
              position: 'absolute',
              top: '22%',
              right: 20,
              minWidth: 214,
              backgroundColor: theme.bg,
              borderRadius: 18,
              paddingVertical: 6,
              borderWidth: 1,
              borderColor: theme.divider,
              shadowColor: '#000',
              shadowOpacity: 0.28,
              shadowRadius: 22,
              shadowOffset: { width: 0, height: 8 },
              elevation: 12,
            }}
          >
            <Text
              style={{
                color: theme.textMute,
                fontFamily: font.semibold,
                fontSize: 11,
                letterSpacing: 1.1,
                textTransform: 'uppercase',
                paddingHorizontal: 14,
                paddingTop: 8,
                paddingBottom: 4,
              }}
            >
              Sort by
            </Text>
            {OPTIONS.map((o) => {
              const on = o.id === value;
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={o.label}
                  onPress={() => {
                    tap();
                    onChange(o.id);
                    setOpen(false);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 46 }}
                >
                  <Ionicons name={o.icon} size={17} color={on ? theme.accent : theme.textMute} />
                  <Text style={{ flex: 1, color: on ? theme.accent : theme.text, fontFamily: on ? font.semibold : font.regular, fontSize: 15 }}>
                    {o.label}
                  </Text>
                  {on ? <Ionicons name="checkmark" size={17} color={theme.accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </>
  );
}
