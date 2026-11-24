import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DemoClinicalStoreProvider, useDemoClinicalStore } from '../src/state/DemoClinicalStore';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansArabic_400Regular: require('../assets/fonts/IBMPlexSansArabic-Regular.ttf'),
    IBMPlexSansArabic_500Medium: require('../assets/fonts/IBMPlexSansArabic-Medium.ttf'),
    IBMPlexSansArabic_600SemiBold: require('../assets/fonts/IBMPlexSansArabic-SemiBold.ttf'),
    IBMPlexSansArabic_700Bold: require('../assets/fonts/IBMPlexSansArabic-Bold.ttf'),
    IBMPlexMono_500Medium: require('../assets/fonts/IBMPlexMono-Medium.ttf'),
  });

  useEffect(() => {
    if (Platform.OS !== 'web') I18nManager.allowRTL(true);
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    document.title = 'NABRA Clinical Workspace';
    if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/service-worker.js', { scope: '/' }).catch(() => undefined);
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <DemoClinicalStoreProvider>
        <AppNavigator />
      </DemoClinicalStoreProvider>
    </SafeAreaProvider>
  );
}

function AppNavigator() {
  const { preferences } = useDemoClinicalStore();
  return <><StatusBar style={preferences.appearance === 'dark' ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false, animation: 'fade' }}><Stack.Screen name="index" /></Stack></>;
}
