import Ionicons from '@expo/vector-icons/Ionicons';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
// Import each weight from its own module: importing the package index pulls all
// 18 Inter files (~6 MB) into the app bundle even though only 4 are used.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChromeProvider, navigationRef } from './components/chrome';
import { PlayerProvider, usePlayer } from './lib/player';
import { SelectionProvider } from './lib/selection';
import { font, ThemeProvider, useTheme } from './lib/theme';
import type { RootStackParamList } from './lib/types';
import { EqualizerScreen } from './screens/EqualizerScreen';
import { CollectionScreen, LibrarySectionScreen } from './screens/LibrarySectionScreen';
import { MainShell } from './screens/MainShell';
import { NowPlayingScreen } from './screens/NowPlayingScreen';
import { PlaylistDetailScreen } from './screens/PlaylistDetailScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SyncScreen } from './screens/SyncScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Hold the native splash until the JS bundle has painted its first frame.
 * Without this the app shows a plain background colour for the ~1 s the fonts
 * take to load, which reads as a flicker between the splash and the UI.
 */
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) void SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: '#0A0A0C' }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <PlayerProvider>
            <SelectionProvider>
              <Boot />
            </SelectionProvider>
          </PlayerProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const logo = require('./assets/images/1795849723198_8143s4cs1.png');

function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const logoIn = useSharedValue(0.72);
  const logoOpacity = useSharedValue(0);
  const after = useSharedValue(0);
  const veil = useSharedValue(1);
  const done = useRef(onDone);
  done.current = onDone;
  const finish = useCallback(() => done.current(), []);

  useEffect(() => {
    logoOpacity.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
    logoIn.value = withTiming(1, { duration: 720, easing: Easing.out(Easing.cubic) });
    after.value = withDelay(780, withTiming(1, { duration: 640, easing: Easing.out(Easing.cubic) }));
  }, [after, logoIn, logoOpacity]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      veil.value = withTiming(0, { duration: 480, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        'worklet';
        if (finished) runOnJS(finish)();
      });
    }, 1700);
    return () => clearTimeout(t);
  }, [ready, veil]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoIn.value }],
  }));
  const afterStyle = useAnimatedStyle(() => ({
    opacity: after.value,
    transform: [{ translateY: (1 - after.value) * 16 }],
  }));
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Animated.View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center' }, veilStyle]}>
        <Animated.View style={logoStyle}>
          <Image source={logo} style={{ width: 148, height: 148 }} contentFit="contain" transition={0} />
        </Animated.View>
        <Animated.View style={[{ alignItems: 'center', marginTop: 22 }, afterStyle]}>
          <Text style={{ color: '#fff', fontFamily: font.bold, fontSize: 32, letterSpacing: -0.8 }}>Anomono</Text>
          <View style={{ width: 72, height: 2, borderRadius: 2, backgroundColor: '#fff', marginTop: 14, opacity: 0.85 }} />
          <Text style={{ color: 'rgba(255,255,255,0.62)', marginTop: 12, fontFamily: font.medium, fontSize: 13 }}>Music, in the round</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function AppNavigator() {
  const { theme } = useTheme();
  const navTheme = {
    ...(theme.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.dark ? DarkTheme.colors : DefaultTheme.colors),
      primary: theme.accent,
      background: theme.bg,
      card: theme.bg,
      text: theme.text,
      border: theme.divider,
      notification: theme.accent,
    },
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#050506', alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 480, backgroundColor: theme.bg, overflow: 'hidden' }}>
        <NavigationContainer ref={navigationRef} theme={navTheme}>
          {/*
            ChromeProvider MUST live outside NavigationContainer OR inside a screen: it renders
            overlays (Toast, ScreenOff, Modals) that are not Stack.Screen children. Rendering it as
            a direct child of Stack.Navigator made React Navigation throw
            "A navigator can only contain 'Screen', 'Group' or 'React.Fragment' as its direct children",
            which crashed the app on launch.
          */}
          {/**
            Back-swipe, everywhere.
            
            iOS users expect the edge swipe to go back on *every* screen, and a
            screen that does not respond reads as broken rather than deliberate.
            Three separate things had made it inconsistent:
            
             • `fullScreenGestureEnabled` was never set, so the gesture only worked
               from a narrow strip at the very left edge.
             • The Now Playing screen was a `fullScreenModal`, which has no swipe
               dismissal at all — the one screen users most want to flick away.
             • Nothing handled the gesture inside a tab, so there was no way back
               to the previous tab.
            
            Now: card-style swipes from anywhere across every pushed screen, a
            downward dismiss on the player (it is presented modally, so down is the
            expected direction), and MainShell handles a swipe for tab history.
          */}
          <Stack.Navigator
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg },
              animation: 'slide_from_right',
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
              // Keep the animation tied to the finger so a cancelled swipe springs
              // back instead of snapping.
              animationMatchesGesture: true,
            }}
          >
            <Stack.Screen name="Main" component={MainShell} />
            <Stack.Screen
              name="NowPlaying"
              component={NowPlayingScreen}
              options={{
                // A card rather than a fullScreenModal: `fullScreenModal` disables
                // the dismiss gesture entirely. `slide_from_bottom` plus
                // `presentation: 'modal'` keeps the sheet feel *and* the swipe.
                presentation: 'modal',
                animation: 'slide_from_bottom',
                gestureEnabled: true,
                gestureDirection: 'vertical',
                fullScreenGestureEnabled: true,
                animationMatchesGesture: true,
              }}
            />
            <Stack.Screen name="Playlist" component={PlaylistDetailScreen} />
            <Stack.Screen name="Library" component={LibrarySectionScreen} />
            <Stack.Screen name="Collection" component={CollectionScreen} />
            <Stack.Screen name="Settings" component={SettingsScreen} />
            <Stack.Screen name="Sync" component={SyncScreen} />
            <Stack.Screen name="Search" component={SearchScreen} />
            <Stack.Screen name="Equalizer" component={EqualizerScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
      </View>
    </View>
  );
}

function Boot() {
  const { hydrated } = usePlayer();
  const { ready } = useTheme();
  const [splash, setSplash] = useState(true);
  /**
   * A splash with no way out is a bricked app.
   *
   * The splash only lifts once the player says it has hydrated. Every terminal
   * path in the hydrate effect sets that flag — but if one ever doesn't (a
   * storage read that neither resolves nor throws, a platform where AsyncStorage
   * never settles), the user is left on a logo forever with no way past it and
   * nothing on screen saying so. The deadline below makes that failure survivable:
   * the app opens regardless, and the user gets the "Pick a song" empty state
   * instead of a frozen splash.
   */
  useEffect(() => {
    const t = setTimeout(() => setSplash(false), 6000);
    return () => clearTimeout(t);
  }, []);
  if (!hydrated || !ready || splash) {
    return <Splash ready={hydrated && ready} onDone={() => setSplash(false)} />;
  }
  return (
    <ChromeProvider>
      <AppNavigator />
    </ChromeProvider>
  );
}
