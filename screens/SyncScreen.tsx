import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, View } from 'react-native';
import { StackHeader } from '../components/Header';
import { Pill } from '../components/ui';
import type { IconName } from '../components/ui';
import { persistImport } from '../lib/downloads';
import { AUDIO_EXTENSIONS } from '../lib/deviceScan';
import { resolveIdentity } from '../lib/metadata';
import { File } from 'expo-file-system';
import { dateLabel } from '../lib/format';
import { success } from '../lib/haptics';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';

export function SyncScreen() {
  const { theme } = useTheme();
  const player = usePlayer();
  const [importing, setImporting] = useState(false);
  const when = player.lastScan ? dateLabel(player.lastScan) : 'Not yet';

  /**
   * Import individual files through the documents picker.
   *
   * This is the fallback for "I have a handful of tracks, not a folder", and
   * the only route into the library on iOS < 13 style providers. Files are
   * copied into the sandbox by `persistImport`.
   */
  const importFiles = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: `audio/*`,
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      let added = 0;
      for (const asset of result.assets) {
        try {
          const saved = await persistImport(asset.uri, asset.name);
          /**
           * The same resolver the folder scan uses.
           *
           * This path had its own copy of the naming logic and never learned to
           * read tags, so a file added here was named from its filename while the
           * identical file added by folder sync got its proper tags — the
           * "shows a custom name instead of the song" report.
           */
          const meta = await resolveIdentity({
            fileName: asset.name,
            read: async (offset, length) => {
              const blob = new File(saved.uri).slice(offset, offset + length);
              return new Uint8Array(await blob.arrayBuffer());
            },
          });
          const song = player.addImported({
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            duration: 0,
            uri: saved.uri,
            bytes: saved.bytes,
            fingerprint: `${asset.uri}|${saved.bytes}`,
            originalName: asset.name,
            year: meta.year,
            track: meta.track,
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
      <StackHeader title="Local Music Sync" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 28, letterSpacing: -0.6 }}>Sync your music</Text>
        <Text style={{ color: theme.textDim, fontFamily: font.regular, fontSize: 15, lineHeight: 22, marginTop: 8 }}>
          iOS keeps every app’s storage private, so no app can scan the whole device on its own. Anomono reads
          the folders you grant it — then walks them recursively, including every subfolder, and imports each
          audio file it finds.
        </Text>
        <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 13, lineHeight: 20, marginTop: 8 }}>
          Tip: grant a broad folder such as <Text style={{ fontFamily: font.semibold }}>On My iPhone</Text> or your
          music library in iCloud Drive once, and everything inside is picked up — no per-file picking.
        </Text>

        {/* Primary action: grant a folder and scan it immediately. */}
        <View style={{ marginTop: 20, backgroundColor: theme.card, borderRadius: 20, padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="folder-open-outline" size={20} color={theme.text} />
            <Text style={{ flex: 1, color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Folders in Anomono</Text>
            <Text style={{ color: theme.textMute, fontSize: 12 }}>{player.folders.length}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <Pill icon="add" label="Add folder" active onPress={() => void player.addFolderAndScan()} />
            <Pill
              icon={player.syncing ? 'hourglass-outline' : 'sync'}
              label={player.syncing ? 'Scanning…' : 'Auto-sync now'}
              onPress={() => void (player.folders.length ? player.startSync('refresh') : player.addFolderAndScan())}
            />
            {player.syncing ? <ActivityIndicator color={theme.textMute} /> : null}
          </View>
          <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 10 }}>
            Last scan {when}
            {player.scanLabel ? ` · ${player.scanLabel}` : ''}
          </Text>

          {player.folders.length ? (
            <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: theme.divider, paddingTop: 6 }}>
              {player.folders.map((folder) => {
                const scan = player.folderScan[folder.id];
                const scanning = scan?.status === 'scanning';
                return (
                  <View key={folder.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 }}>
                    <Ionicons name="folder" size={16} color={theme.textMute} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: theme.text, fontFamily: font.medium, fontSize: 14 }}>
                        {folder.name}
                      </Text>
                      <Text numberOfLines={1} style={{ color: theme.textMute, fontSize: 11 }}>{folder.uri}</Text>
                    </View>
                    <Text style={{ color: scanning ? theme.accent : theme.textDim, fontFamily: font.medium, fontSize: 12 }}>
                      {scanning ? 'Scanning' : scan ? `${scan.found} new` : 'Waiting'}
                    </Text>
                    <Text
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${folder.name}`}
                      onPress={() => player.removeFolder(folder.id)}
                      style={{ color: theme.danger, fontSize: 12 }}
                    >
                      Remove
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={{ color: theme.textMute, fontSize: 13, marginTop: 12, lineHeight: 19 }}>
              No folders yet. Tap <Text style={{ fontFamily: font.semibold }}>Add folder</Text> and pick where your music
              lives — On My iPhone, iCloud Drive, or an external drive.
            </Text>
          )}
        </View>

        {/* Auto-sync behaviour */}
        <View style={{ marginTop: 14, backgroundColor: theme.card, borderRadius: 18, padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Auto-sync on launch</Text>
              <Text style={{ color: theme.textMute, marginTop: 3, fontSize: 13, lineHeight: 18 }}>
                Re-scan your granted folders every time Anomono opens, so new files appear in Tracks automatically.
              </Text>
            </View>
            <Switch
              value={player.settings.autoSync}
              onValueChange={(v) => player.updateSettings({ autoSync: v })}
              trackColor={{ false: theme.divider, true: theme.accent }}
              thumbColor="#fff"
            />
          </View>
          <View style={{ height: 1, backgroundColor: theme.divider, marginVertical: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Keep files on this iPhone</Text>
              <Text style={{ color: theme.textMute, marginTop: 3, fontSize: 13, lineHeight: 18 }}>
                Anomono copies each song into its own storage, so it keeps playing even if the folder grant is
                revoked or the file leaves iCloud.
              </Text>
            </View>
            <Switch
              value={player.settings.keepAccess}
              onValueChange={(v) => player.updateSettings({ keepAccess: v })}
              trackColor={{ false: theme.divider, true: theme.accent }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Individual files */}
        <View style={{ marginTop: 14, backgroundColor: theme.card, borderRadius: 18, padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="cloud-upload-outline" size={20} color={theme.text} />
            <Text style={{ color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Import individual files</Text>
          </View>
          <Text style={{ color: theme.textMute, fontSize: 13, marginTop: 6, lineHeight: 19 }}>
            For a handful of tracks rather than a folder. Any of {AUDIO_EXTENSIONS.slice(0, 8).join(', ')} and more.
          </Text>
          <View style={{ marginTop: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Pill
              icon={importing ? 'hourglass-outline' : 'document-outline'}
              label={importing ? 'Importing…' : 'Choose files'}
              onPress={() => void importFiles()}
            />
            {importing ? <ActivityIndicator color={theme.textMute} /> : null}
          </View>
          <Text style={{ color: theme.textMute, fontSize: 12, marginTop: 10 }}>
            {player.importedCount} songs in your library
          </Text>
        </View>

        {/* Recently imported, with quick actions */}
        {player.imported.length ? (
          <View style={{ marginTop: 14, backgroundColor: theme.card, borderRadius: 18, padding: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <Ionicons name="musical-notes-outline" size={20} color={theme.text} />
              <Text style={{ flex: 1, color: theme.text, fontFamily: font.semibold, fontSize: 16 }}>Recently imported</Text>
              <Text style={{ color: theme.textMute, fontSize: 12 }}>{player.importedCount}</Text>
            </View>
            {player.imported.slice(0, 6).map((song) => (
              <View key={song.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, gap: 10 }}>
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

        <Text style={{ color: theme.textMute, fontSize: 12, lineHeight: 18, marginTop: 16 }}>
          Playback does not stop while a scan runs. With the screen off the current song still advances, and the
          next playlist starts when this one ends.
        </Text>
      </ScrollView>
    </View>
  );
}

/** Kept for the icon typing import above. */
export type SyncIconName = IconName;
