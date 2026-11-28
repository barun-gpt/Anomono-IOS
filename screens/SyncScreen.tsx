import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { Pill } from '../components/ui';
import type { IconName } from '../components/ui';
import { FOLDERS } from '../lib/catalog';
import { persistImport } from '../lib/downloads';
import { success } from '../lib/haptics';
import { dateLabel } from '../lib/format';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';

export function SyncScreen() {
  const { theme } = useTheme();
  const player = usePlayer();
  const [importing, setImporting] = useState(false);
  const when = player.lastScan ? dateLabel(player.lastScan) : 'Not yet';

  const importFiles = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      let added = 0;
      for (const asset of result.assets) {
        try {
          const saved = await persistImport(asset.uri, asset.name);
          const rawTitle = asset.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
          const guessed = rawTitle.split(' - ');
          const artist = guessed.length > 1 ? guessed[0].trim() : 'Imported';
          const title = guessed.length > 1 ? guessed.slice(1).join(' - ').trim() : rawTitle;
          const song = player.addImported({
            title: title || asset.name,
            artist,
            album: 'From Files',
            duration: 0,
            uri: saved.uri,
            bytes: saved.bytes,
          });
          if (song) added += 1;
        } catch {
          player.flash(`Could not import ${asset.name}`);
        }
      }
      if (added) {
        success();
        player.flash(`Imported ${added} song${added === 1 ? '' : 's'}`);
      }
    } catch {
      player.flash('Import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StackHeader title="Sync Local Songs" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 28, letterSpacing: -0.6 }}>Local music</Text>
        <Text style={{ color: theme.textDim, fontFamily: font.regular, fontSize: 15, lineHeight: 22, marginTop: 8 }}>
          Anomono can only read audio you explicitly hand it — iOS keeps other apps’ folders private. Tap Import below to pick songs from the Files app (iCloud Drive, On My iPhone, Downloads, or anything a browser saved into Files).
        </Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, lineHeight: 20, marginTop: 8 }}>
          Tip: files can be bulk-selected in the picker, and everything imported stays on this iPhone.
        </Text>
        <View style={{ marginTop: 16, backgroundColor: theme.card, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Demo library</Text>
            <Text style={{ color: theme.textMute, marginTop: 3, fontSize: 13 }}>Fill Tracks with the bundled sample catalog on launch</Text>
          </View>
          <Switch value={player.settings.autoSync} onValueChange={(v) => player.updateSettings({ autoSync: v })} trackColor={{ false: theme.divider, true: theme.accent }} thumbColor="#fff" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Pill
            icon="folder-open-outline"
            label={importing ? 'Importing…' : 'Import files'}
            onPress={() => void importFiles()}
          />
          <Pill icon="sync" label={player.syncing ? 'Scanning…' : 'Refresh demo library'} onPress={() => player.startSync(player.library.length ? 'refresh' : 'full')} />
          <Text style={{ color: theme.textMute, fontSize: 12 }}>Last scan {when}</Text>
        </View>

        <View style={{ marginTop: 22, backgroundColor: theme.card, borderRadius: 18, padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="folder-open-outline" size={20} color={theme.text} />
            <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Import from Files</Text>
          </View>
          <Text style={{ color: theme.textMute, fontSize: 13, marginTop: 6, lineHeight: 19 }}>
            Pick any audio from iCloud Drive, On My iPhone, a browser download saved to Files, or a USB drive. Files are copied into Anomono, so they keep playing offline.
          </Text>
          <View style={{ marginTop: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Pill icon={importing ? 'hourglass-outline' : 'cloud-upload-outline'} label={importing ? 'Importing' : 'Choose files'} active onPress={importFiles} />
            {importing ? <ActivityIndicator color={theme.textMute} /> : null}
          </View>
          <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 10 }}>
            {player.importedCount} imported · {player.downloads.length} downloaded
          </Text>
          {player.imported.length ? (
            <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: theme.divider, paddingTop: 10 }}>
              {player.imported.slice(0, 6).map((song) => (
                <View key={song.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 10 }}>
                  <Ionicons name="musical-note" size={16} color={theme.textMute} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.medium, fontSize: 14 }}>{song.title}</Text>
                    <Text numberOfLines={1} style={{ color: theme.textMute, fontSize: 11 }}>{song.artist}</Text>
                  </View>
                  <Text
                    accessibilityRole="button"
                    onPress={() => player.removeImported(song.id)}
                    style={{ color: theme.danger, fontSize: 12 }}
                  >
                    Remove
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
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
