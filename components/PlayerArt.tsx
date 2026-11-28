import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useRef } from 'react';
import { PanResponder, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { RepeatMode } from '../lib/types';
import { font, useTheme } from '../lib/theme';
import type { Song } from '../lib/types';
import { ArchCover, archHeight } from './ArchCover';
import { Press } from './ui';

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function sweep(start: number, end: number) {
  let delta = end - start;
  while (delta < 0) delta += 360;
  while (delta >= 360) delta -= 360;
  return delta;
}

function lerpAngle(start: number, end: number, t: number) {
  return start + sweep(start, end) * t;
}

function arcPath(cx: number, cy: number, r: number, start: number, end: number) {
  const s = polar(cx, cy, r, start);
  const e = polar(cx, cy, r, end);
  let delta = end - start;
  while (delta < 0) delta += 360;
  const large = delta > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

type Geo = {
  cx: number;
  cy: number;
  r: number;
  leftStart: number;
  leftEnd: number;
  rightStart: number;
  rightEnd: number;
};

function ratioFrom(x: number, y: number, g: Geo) {
  let deg = (Math.atan2(y - g.cy, x - g.cx) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const right = x >= g.cx;
  const start = right ? g.rightStart : g.leftStart;
  const end = right ? g.rightEnd : g.leftEnd;
  const span = sweep(start, end) || 1;
  let along = deg - start;
  while (along < 0) along += 360;
  return Math.min(1, Math.max(0, along / span));
}

function nearArc(x: number, y: number, g: Geo) {
  return Math.abs(Math.hypot(x - g.cx, y - g.cy) - g.r) < 40;
}

export function PlayerArt({
  song,
  width,
  progress,
  timeLabel,
  onTimePress,
  shuffle,
  repeat,
  onShuffle,
  onRepeatOne,
  onRepeatAll,
  onSeek,
  onSeekStart,
  onSeekEnd,
}: {
  song: Song;
  width: number;
  progress: number;
  timeLabel: string;
  onTimePress: () => void;
  shuffle: boolean;
  repeat: RepeatMode;
  onShuffle: () => void;
  onRepeatOne: () => void;
  onRepeatAll: () => void;
  onSeek: (ratio: number) => void;
  onSeekStart: () => void;
  onSeekEnd: () => void;
}) {
  const { theme } = useTheme();
  const h = archHeight(width);
  const pad = 22;
  const svgW = width + pad * 2;
  const svgH = h + 28;
  const cx = pad + width / 2;
  const cy = h - width / 2;
  const r = width / 2 + 14;
  const leftStart = 112;
  const leftEnd = 198;
  const rightStart = 342;
  const rightEnd = 68;
  const p = Math.min(1, Math.max(0, progress));
  const leftAt = lerpAngle(leftStart, leftEnd, p);
  const rightAt = lerpAngle(rightStart, rightEnd, p);
  const leftKnob = polar(cx, cy, r, leftAt);
  const rightKnob = polar(cx, cy, r, rightAt);
  const seeking = useRef(false);
  const geo = useRef<Geo>({ cx, cy, r, leftStart, leftEnd, rightStart, rightEnd });
  geo.current = { cx, cy, r, leftStart, leftEnd, rightStart, rightEnd };
  const cbs = useRef({ onSeek, onSeekStart, onSeekEnd });
  cbs.current = { onSeek, onSeekStart, onSeekEnd };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (e) => nearArc(e.nativeEvent.locationX, e.nativeEvent.locationY, geo.current),
      onMoveShouldSetPanResponder: (e) => seeking.current || nearArc(e.nativeEvent.locationX, e.nativeEvent.locationY, geo.current),
      onPanResponderGrant: (e) => {
        const g = geo.current;
        if (!nearArc(e.nativeEvent.locationX, e.nativeEvent.locationY, g)) return;
        seeking.current = true;
        cbs.current.onSeekStart();
        cbs.current.onSeek(ratioFrom(e.nativeEvent.locationX, e.nativeEvent.locationY, g));
      },
      onPanResponderMove: (e) => {
        if (!seeking.current) return;
        cbs.current.onSeek(ratioFrom(e.nativeEvent.locationX, e.nativeEvent.locationY, geo.current));
      },
      onPanResponderRelease: () => {
        if (!seeking.current) return;
        seeking.current = false;
        cbs.current.onSeekEnd();
      },
      onPanResponderTerminate: () => {
        seeking.current = false;
        cbs.current.onSeekEnd();
      },
    }),
  ).current;

  const chip = (on: boolean) => ({
    minWidth: 44,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
    gap: 3,
    backgroundColor: on ? theme.accent : 'transparent',
    borderWidth: 1,
    borderColor: on ? theme.accent : theme.divider,
  });

  return (
    <View style={{ width, alignSelf: 'center' }}>
      <View style={{ width, height: h }}>
        <ArchCover song={song} width={width} />
        <View style={{ position: 'absolute', left: -pad, top: 0, width: svgW, height: svgH }} {...responder.panHandlers}>
          <Svg width={svgW} height={svgH} pointerEvents="none">
            <Path d={arcPath(cx, cy, r, leftStart, leftEnd)} stroke={theme.track} strokeWidth={2.4} fill="none" strokeLinecap="round" />
            <Path d={arcPath(cx, cy, r, rightStart, rightEnd)} stroke={theme.track} strokeWidth={2.4} fill="none" strokeLinecap="round" />
            {p > 0.01 ? (
              <>
                <Path d={arcPath(cx, cy, r, leftStart, leftAt)} stroke={theme.fill} strokeWidth={2.6} fill="none" strokeLinecap="round" />
                <Path d={arcPath(cx, cy, r, rightStart, rightAt)} stroke={theme.fill} strokeWidth={2.6} fill="none" strokeLinecap="round" />
              </>
            ) : null}
            <Circle cx={leftKnob.x} cy={leftKnob.y} r={5.5} fill={theme.fill} />
            <Circle cx={leftKnob.x} cy={leftKnob.y} r={2.2} fill={theme.playerIcon} />
            <Circle cx={rightKnob.x} cy={rightKnob.y} r={5.5} fill={theme.fill} />
            <Circle cx={rightKnob.x} cy={rightKnob.y} r={2.2} fill={theme.playerIcon} />
          </Svg>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: -20 }}>
        <Press onPress={onShuffle} label="Shuffle">
          <View style={chip(shuffle)}>
            <Ionicons name="shuffle" size={16} color={shuffle ? theme.accentText : theme.text} />
          </View>
        </Press>
        <Press onPress={onTimePress} label="Time" style={{ flex: 1 }}>
          <Text style={{ textAlign: 'center', color: theme.text, fontFamily: font.medium, fontSize: 20, letterSpacing: 0.6, fontVariant: ['tabular-nums'] }}>
            {timeLabel}
          </Text>
        </Press>
        <Press onPress={onRepeatOne} label="Repeat one song">
          <View style={chip(repeat === 'one')}>
            <Ionicons name="repeat" size={15} color={repeat === 'one' ? theme.accentText : theme.text} />
            <Text style={{ color: repeat === 'one' ? theme.accentText : theme.text, fontFamily: font.semibold, fontSize: 11 }}>1</Text>
          </View>
        </Press>
        <View style={{ width: 6 }} />
        <Press onPress={onRepeatAll} label="Repeat playlist">
          <View style={chip(repeat === 'all')}>
            <Ionicons name="repeat" size={15} color={repeat === 'all' ? theme.accentText : theme.text} />
            <Text style={{ color: repeat === 'all' ? theme.accentText : theme.text, fontFamily: font.semibold, fontSize: 11 }}>All</Text>
          </View>
        </Press>
      </View>
    </View>
  );
}
