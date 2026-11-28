import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { Pill } from '../components/ui';
import type { IconName } from '../components/ui';
import { FOLDERS } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';

export function SyncScreen() {
  const { theme } = useTheme();
  const player = usePlayer();
  const when = player.lastScan ? new Date(player.lastScan).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Not yet';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title="Sync Local Songs" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 28, letterSpacing: -0.6 }}>Every folder</Text>
        <Text style={{ color: theme.textDim, fontFamily: font.regular, fontSize: 15, lineHeight: 22, marginTop: 8 }}>
          Anomono watches Music, Downloads, Files, Chrome, WhatsApp, Voice Memos, Bluetooth, Telegram, and Recorder. New audio is added automatically, including files saved from Chrome.
        </Text>
        <View style={{ marginTop: 16, backgroundColor: theme.card, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Automatic sync</Text>
            <Text style={{ color: theme.textMute, marginTop: 3, fontSize: 13 }}>Scan on launch and whenever you pull to refresh</Text>
          </View>
          <Switch value={player.settings.autoSync} onValueChange={(v) => player.updateSettings({ autoSync: v })} trackColor={{ false: theme.divider, true: theme.accent }} thumbColor="#fff" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'center' }}>
          <Pill icon="sync" label={player.syncing ? 'Scanning\u2026' : 'Scan all folders'} onPress={() => player.startSync(player.library.length ? 'refresh' : 'full')} />
          <Text style={{ color: theme.textMute, fontSize: 12 }}>Last scan {when}</Text>
        </View>
        <View style={{ marginTop: 18, gap: 10 }}>
          {FOLDERS.map((folder) => {
            const scan = player.folderScan[folder.id];
            const chrome = folder.id.startsWith('chrome');
            return (
              <View key={folder.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: 16, padding: 12, borderWidth: chrome ? 1 : 0, borderColor: theme.accent }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={folder.icon as IconName} size={18} color={theme.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontFamily: font.semibold }}>{folder.name}</Text>
                  <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 2 }}>{folder.path}</Text>
                </View>
                <Text style={{ color: scan?.status === 'scanning' ? theme.accent : theme.textDim, fontFamily: font.medium, fontSize: 12 }}>
                  {scan?.status === 'scanning' ? 'Scanning' : scan ? `${scan.found} songs` : 'Waiting'}
                </Text>
              </View>
            );
          })}
        </View>
        <Text style={{ color: theme.textMute, fontSize: 12, lineHeight: 18, marginTop: 16 }}>
          Playback does not stop while a scan runs. With the screen off, the current song still advances, and the next playlist starts when this one ends.
        </Text>
      </ScrollView>
    </View>
  );
}
