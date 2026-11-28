import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { font } from '../lib/theme';
import type { Song } from '../lib/types';

export function archHeight(width: number) {
  return width * 1.18;
}

export function ArchCover({
  song,
  width,
  showTitle = true,
  titleSize = 22,
}: {
  song: Song;
  width: number;
  showTitle?: boolean;
  titleSize?: number;
}) {
  const h = archHeight(width);
  const neon = song.mood === 'neon';
  return (
    <View
      style={{
        width,
        height: h,
        alignSelf: 'center',
        backgroundColor: song.fallback,
        overflow: 'hidden',
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        borderBottomLeftRadius: width / 2,
        borderBottomRightRadius: width / 2,
      }}
    >
      <LinearGradient colors={[song.fallback, '#07060c', '#1a0810']} style={StyleSheet.absoluteFill} />
      {/*
        Only pass a uri when there is one. `source={{ uri: '' }}` made expo-image
        request the screen's own URL on web and log a failed load on iOS; the
        gradient underneath is the intended fallback for artwork-less songs.
      */}
      {song.artwork ? (
        <Image source={{ uri: song.artwork }} style={{ width, height: h * 1.05 }} contentFit="cover" transition={280} cachePolicy="memory-disk" />
      ) : null}
      {neon ? (
        <LinearGradient
          colors={['rgba(12,28,80,0.2)', 'rgba(180,16,48,0.34)', 'rgba(0,0,0,0.05)']}
          start={{ x: 0, y: 0.15 }}
          end={{ x: 1, y: 0.75 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient
        colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.78)']}
        locations={[0, 0.4, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />
      {showTitle ? (
        <View style={{ position: 'absolute', left: 18, right: 18, bottom: width * 0.3, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontFamily: font.bold, fontSize: titleSize, letterSpacing: -0.4, textAlign: 'center' }}>
            {song.title}
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontFamily: font.medium, fontSize: Math.max(12, titleSize * 0.56), marginTop: 4, textAlign: 'center' }}>
            {song.artist}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
