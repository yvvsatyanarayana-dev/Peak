import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FocusLockProvider, useFocusLock } from '@/context/FocusLockContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';

const RootNavigator: React.FC = () => {
  const { hydrated, theme, db } = useFocusLock();
  const router = useRouter();
  const segments = useSegments();

  // Auto-launch advanced onboarding on first install (until onboardingDone is true)
  useEffect(() => {
    if (!hydrated) return;
    const inOnboarding = segments[0] === 'onboarding';
    if (!db.settings.onboardingDone && !inOnboarding) {
      router.replace('/onboarding');
    }
  }, [hydrated, db.settings.onboardingDone, segments, router]);

  if (!hydrated) {
    return (
      <View style={[styles.splash, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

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
        <Stack.Screen name="planner" options={{ presentation: 'modal' }} />
        <Stack.Screen name="guide" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
};

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <FocusLockProvider>
          <RootNavigator />
        </FocusLockProvider>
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
