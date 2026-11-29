import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { FlatList, Pressable, Share, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArchCover } from '../components/ArchCover';
import { NowPlayingMenu } from '../components/NowPlayingMenu';
import { GlassIcon, HSlider, Pill, Press } from '../components/ui';
import { clock, dotTime } from '../lib/format';
import { lyricsFor } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { font, useTheme } from '../lib/theme';

type Mode = 'player' | 'queue' | 'lyrics';

export function NowPlayingScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const player = usePlayer();
  const [menu, setMenu] = useState(false);
  const pos = player.progress;
  const win = useWindowDimensions();
  const width = Math.min(win.width, 480);
  const height = win.height;
  const [mode, setMode] = useState<Mode>('player');
  const [remain, setRemain] = useState(false);
  const song = player.current;
  const artW = Math.min(width - 76, 360, Math.max(168, (height - 440) / 1.18));

  const close = () => {
    if (nav.canGoBack()) nav.goBack();
  };

  if (!song) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 12, paddingHorizontal: 20 }}>
        <GlassIcon name="chevron-back" onPress={close} label="Back" />
        <Text style={{ color: theme.text, fontFamily: font.bold, fontSize: 28, marginTop: 24 }}>Nothing playing</Text>
        <Text style={{ color: theme.textMute, marginTop: 8 }}>Pick a track from Tracks, or import audio from the Files app in Sync.</Text>
      </View>
    );
  }

  /**
   * The length actually loaded. An imported track is queued with a placeholder
   * duration of 1s until AVFoundation reports the real one, so preferring the
   * queue entry made the ratio divide by ~1 and the bar could not be dragged.
   * The engine's measured duration now takes priority.
   */
  const total = player.duration > 0 ? player.duration : song.duration || 0;
  const ratio = total ? Math.min(1, pos / total) : 0;
  const shown = remain ? Math.max(0, total - pos) : pos;
  const lyrics = lyricsFor(song);
  const line = [...lyrics].reverse().find((l) => pos >= l.t) ?? lyrics[0];
  const next = player.queue[player.index + 1];
  const fading = player.settings.crossfade && total - pos < 2.2 && next;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon name="chevron-back" onPress={close} label="Back" />
        <Text style={{ color: theme.textMute, fontFamily: font.medium, fontSize: 12 }} numberOfLines={1}>
          {player.source?.name ?? 'Anomono'}
        </Text>
        <GlassIcon name="ellipsis-horizontal" onPress={() => setMenu(true)} label="Song options" />
      </View>

      <View style={{ flex: 1 }}>
        {mode === 'player' ? (
          <View style={{ flex: 1, paddingTop: 8 }}>
            <ArchCover song={song} width={artW} />
            {fading ? (
              <Text style={{ textAlign: 'center', color: theme.textMute, marginTop: 6, fontSize: 12 }}>Crossfade · {next.title}</Text>
            ) : player.eqPreset !== 'flat' ? (
              <Text style={{ textAlign: 'center', color: theme.textMute, marginTop: 6, fontSize: 12 }}>EQ · {player.eqPreset}</Text>
            ) : player.audioError ? (
              /**
               * An error the user can act on.
               *
               * Previously this line just *reported* silence — it named the
               * problem and left the user stuck with it. Tapping it now rebuilds
               * the session, which is the only in-app way back from a session
               * that something else tore down.
               */
              <Press
                onPress={() => {
                  void player.restartAudio();
                }}
                label="Restart audio session"
                style={{ marginTop: 6, paddingHorizontal: 16 }}
              >
                <Text style={{ textAlign: 'center', color: theme.danger, fontSize: 12 }} numberOfLines={2}>
                  {player.audioError}
                </Text>
                <Text style={{ textAlign: 'center', color: theme.accent, fontSize: 12, marginTop: 2 }}>Tap to restart audio</Text>
              </Press>
            ) : null}
            <View style={{ flex: 1 }} />
          </View>
        ) : null}

        {mode === 'queue' ? (
          <FlatList
            style={{ flex: 1 }}
            data={player.queue}
            keyExtractor={(item, i) => `${item.id}-${i}`}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
            ListHeaderComponent={
              <View style={{ marginBottom: 8, alignItems: 'center' }}>
                <ArchCover song={song} width={artW} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Pill
                    icon="shuffle"
                    label="Shuffle"
                    active={player.shuffle}
                    onPress={() => player.playAll(player.queue, player.source ?? { id: 'queue', name: 'Queue', kind: 'tracks' }, true)}
                  />
                  <Pill icon="trash-outline" label="Clear" onPress={() => player.clearQueue()} />
                </View>
              </View>
            }
            renderItem={({ item, index }) => {
              const on = index === player.index;
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => player.playSong(item, player.queue, player.source ?? { id: 'queue', name: 'Queue', kind: 'tracks' })}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 36 }}
                >
                  <Text numberOfLines={1} style={{ flex: 1, color: on ? theme.text : theme.textDim, fontFamily: on ? font.semibold : font.regular, fontSize: 16 }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 15, fontVariant: ['tabular-nums'], marginLeft: 12 }}>
                    {dotTime(item.duration)}
                  </Text>
                  {!on && player.queue.length > 1 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title} from queue`} onPress={() => player.removeFromQueue(index)} hitSlop={10} style={{ marginLeft: 12 }}>
                      <Ionicons name="close" size={16} color={theme.textMute} />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            }}
          />
        ) : null}

        {mode === 'lyrics' ? (
          <FlatList
            style={{ flex: 1 }}
            data={lyrics}
            keyExtractor={(item, i) => `${i}-${item.line}`}
            contentContainerStyle={{ paddingHorizontal: 28, paddingTop: 28, paddingBottom: 12 }}
            renderItem={({ item }) => {
              const on = item.line === line.line;
              return (
                <Text style={{ color: on ? theme.text : theme.textMute, fontFamily: on ? font.semibold : font.regular, fontSize: on ? 22 : 18, lineHeight: 32, marginBottom: 14 }}>
                  {item.line}
                </Text>
              );
            }}
          />
        ) : null}
      </View>

      {mode === 'queue' ? (
        <Press onPress={() => setMode('player')} label="Show player">
          <View style={{ alignItems: 'center', paddingBottom: 4 }}>
            <Ionicons name="chevron-down" size={22} color={theme.textMute} />
          </View>
        </Press>
      ) : null}

      <View style={{ paddingHorizontal: 22, paddingTop: 4 }}>
        {/* Time, centred. The repeat buttons that used to sit here are gone —
            they duplicated the mode control beside the slider. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle remaining time"
          onPress={() => setRemain((v) => !v)}
          style={{ alignSelf: 'center', marginBottom: 2, paddingVertical: 4, paddingHorizontal: 12 }}
        >
          <Text style={{ textAlign: 'center', color: theme.text, fontFamily: font.medium, fontSize: 16, fontVariant: ['tabular-nums'] }}>
            {remain ? '-' : ''}{clock(shown, true)}
          </Text>
        </Pressable>
        {/*
          The seek bar keeps the full width. The playback-mode button used to sit
          here, crowding the scrub target; it now mirrors the queue button on the
          opposite side of the transport row.
        */}
        <HSlider
          big
          value={ratio}
          onActiveChange={player.setSeeking}
          onScrubEnd={(v) => player.seekTo(v * total)}
          onChange={(v) => player.seekTo(v * total)}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: -2 }}>
          <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 11, fontVariant: ['tabular-nums'] }}>{clock(pos)}</Text>
          <Text style={{ color: theme.textMute, fontFamily: font.regular, fontSize: 11, fontVariant: ['tabular-nums'] }}>{clock(total)}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 2, paddingBottom: 4 }}>
        {/*
          Mode control on the far left, the queue button on the far right: the two
          "how does this play" controls sit at the ends of the transport row, with
          previous / ±15s / play / next between them.
        */}
        <PlayModeButton />
        <Press onPress={player.prev} label="Previous">
          <Ionicons name="play-skip-back" size={mode === 'player' ? 28 : 24} color={theme.text} />
        </Press>
        <Press onPress={() => player.skipBy(-15)} label="Back 15 seconds">
          <Ionicons name="play-back" size={20} color={theme.textDim} />
        </Press>
        <Press onPress={player.toggle} label={player.isPlaying ? 'Pause' : 'Play'}>
          <View
            style={{
              width: mode === 'player' ? 72 : 52,
              height: mode === 'player' ? 72 : 52,
              borderRadius: 99,
              backgroundColor: theme.playerButton,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: theme.glow ? theme.accent : '#000',
              shadowOpacity: theme.glow ? 0.65 : 0.16,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }}
          >
            <Ionicons name={player.isPlaying ? 'pause' : 'play'} size={mode === 'player' ? 30 : 22} color={theme.playerIcon} style={{ marginLeft: player.isPlaying ? 0 : 3 }} />
          </View>
        </Press>
        <Press onPress={() => player.skipBy(15)} label="Forward 15 seconds">
          <Ionicons name="play-forward" size={20} color={theme.textDim} />
        </Press>
        <Press onPress={player.next} label="Next">
          <Ionicons name="play-skip-forward" size={mode === 'player' ? 28 : 24} color={theme.text} />
        </Press>
        <QueueButton active={mode === 'queue'} onPress={() => setMode(mode === 'queue' ? 'player' : 'queue')} />
      </View>

      <View style={{ paddingBottom: Math.max(insets.bottom, 14) }} />

      <NowPlayingMenu
        visible={menu}
        onClose={() => setMenu(false)}
        song={song}
        mode={mode}
        onLyrics={() => setMode(mode === 'lyrics' ? 'player' : 'lyrics')}
      />
    </View>
  );
}

/**
 * The single playback-mode control: shuffle → repeat one → repeat all → off.
 *
 * A 44pt target, and the label states the *current* mode rather than "shuffle",
 * so VoiceOver announces "shuffle, on" instead of a button whose name changes
 * meaning as you tap it.
 */
function PlayModeButton() {
  const { theme } = useTheme();
  const player = usePlayer();
  const mode = player.shuffle ? 'shuffle' : player.repeat === 'one' ? 'one' : player.repeat === 'all' ? 'all' : 'off';
  const on = mode !== 'off';
  const label =
    mode === 'shuffle' ? 'Shuffle on' : mode === 'one' ? 'Repeat one song' : mode === 'all' ? 'Repeat all songs' : 'Playback mode off';
  return (
    <Press onPress={player.cyclePlayMode} label={label} style={{}}>
      <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons
          name={mode === 'shuffle' ? 'shuffle' : mode === 'off' ? 'repeat-outline' : 'repeat'}
          size={21}
          color={on ? theme.accent : theme.textMute}
        />
        {mode === 'one' ? (
          // The iOS convention for "one": a small 1 over the repeat glyph.
          <Text style={{ position: 'absolute', right: 9, top: 8, color: theme.accent, fontFamily: font.bold, fontSize: 9 }}>1</Text>
        ) : null}
      </View>
    </Press>
  );
}

/**
 * The queue toggle, mirroring `PlayModeButton` at the other end of the row.
 *
 * Both are 44×44 with the same baseline, so the transport row reads as a single
 * band rather than a set of differently-sized controls.
 */
function QueueButton({ active, onPress }: { active: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Press onPress={onPress} label="Queue" style={{}}>
      <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="list" size={21} color={active ? theme.accent : theme.textMute} />
        <View style={{ position: 'absolute', bottom: 7, width: 4, height: 4, borderRadius: 2, backgroundColor: active ? theme.accent : 'transparent' }} />
      </View>
    </Press>
  );
}
