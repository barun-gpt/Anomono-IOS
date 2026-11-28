import { NavigationContext } from '@react-navigation/native';
import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, useTheme } from '../lib/theme';
import { useChrome } from './chrome';
import { GlassIcon } from './ui';

export function StackHeader({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  // Reading the context (instead of `useNavigation()`) keeps the header renderable
  // outside a navigator: `useNavigation` throws when there is no navigation object,
  // which used to crash every screen that forgot its StackHeader.
  const nav = React.useContext(NavigationContext);
  const { theme } = useTheme();
  const chrome = useChrome();
  return (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.bg }}>
      <GlassIcon
        name="chevron-back"
        onPress={() => {
          if (nav?.canGoBack()) {
            nav.goBack();
          } else if (nav) {
            // Reached by a deep link or restored state: still get the user out
            // instead of leaving a dead-looking back arrow.
            nav.navigate('Main' as never);
          }
        }}
        label="Back"
      />
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>
        {title}
      </Text>
      <GlassIcon name="ellipsis-horizontal" onPress={chrome.openMenu} label="Menu" />
    </View>
  );
}
