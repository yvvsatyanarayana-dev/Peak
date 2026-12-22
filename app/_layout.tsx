import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PeakProvider, usePeak } from '@/context/PeakContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SessionCelebrationBanner } from '@/components/ui/SessionCelebrationBanner';
import { PeakDialogHost } from '@/components/ui/PeakDialogHost';
import { BentoDock } from '@/components/ui/BentoDock';
import { LiveMiniTimerBar } from '@/components/ui/LiveMiniTimerBar';
import { installThemedAlertOverride } from '@/utils/peakAlert';

installThemedAlertOverride();

const RootNavigator: React.FC = () => {
  const { hydrated, theme, db, celebration } = usePeak();
  const router = useRouter();
  const segments = useSegments();
  const navState = useRootNavigationState();

  // Auto-launch onboarding on fresh install ONLY after navigation tree is mounted
  useEffect(() => {
    if (!hydrated || !navState?.key) return;
    const inOnboarding = segments[0] === 'onboarding';
    if (!db.settings.onboardingDone && !inOnboarding) {
      const raf = requestAnimationFrame(() => {
        router.replace('/onboarding');
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [hydrated, navState?.key, db.settings.onboardingDone, segments, router]);

  if (!hydrated) {
    return (
      <View style={[styles.splash, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const showFloatingDock =
    !!segments[0] &&
    segments[0] !== '(tabs)' &&
    segments[0] !== 'onboarding' &&
    segments[0] !== 'block-screen' &&
    segments[0] !== 'unlock-challenge';

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.bg },
          animation: 'fade',
          animationDuration: 160,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="block-screen" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="unlock-challenge" options={{ presentation: 'modal' }} />
        <Stack.Screen name="sounds" options={{ presentation: 'modal' }} />
        <Stack.Screen name="pro-hub" options={{ presentation: 'modal' }} />
        <Stack.Screen name="futuristic" options={{ presentation: 'modal' }} />
        <Stack.Screen name="planner" options={{ presentation: 'modal' }} />
        <Stack.Screen name="vault" options={{ presentation: 'modal' }} />
        <Stack.Screen name="guide" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
      </Stack>
      {showFloatingDock && (
        <>
          <LiveMiniTimerBar visible />
          <BentoDock />
        </>
      )}
      {celebration && <SessionCelebrationBanner />}
      <PeakDialogHost />
    </>
  );
};

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <PeakProvider>
          <RootNavigator />
        </PeakProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
