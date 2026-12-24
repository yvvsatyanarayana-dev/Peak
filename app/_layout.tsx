import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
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
  const { hydrated, theme, db, celebration, isTimerLocked, startFocusSession, extendFocusSession } = usePeak();
  const router = useRouter();
  const segments = useSegments();
  const navState = useRootNavigationState();

  // Auto-launch onboarding on fresh install ONLY after navigation tree is mounted
  useEffect(() => {
    if (!hydrated || !navState?.key) return;
    if (!db.settings.onboardingDone && segments[0] !== 'onboarding') {
      router.replace('/onboarding');
    }
  }, [hydrated, navState?.key, db.settings.onboardingDone, segments, router]);

  // Deep-link to the matching Peak screen when the user taps an Android/iOS notification
  useEffect(() => {
    if (
      Platform.OS === 'web' ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      !hydrated ||
      !navState?.key
    ) {
      return;
    }
    let sub: { remove: () => void } | null = null;
    const handleResponse = (response: {
      actionIdentifier?: string;
      notification: { request: { content: { data?: Record<string, unknown> } } };
    }) => {
      const actionId = response.actionIdentifier;
      const data = response.notification.request.content.data as { route?: string } | undefined;
      if (actionId === 'start_focus_25') {
        if (!isTimerLocked) {
          startFocusSession({
            label: 'Quick Focus',
            mode: 'pomodoro',
            focusMin: 25,
            breakMin: 5,
            cyclesTarget: 4,
          });
        }
        router.navigate('/(tabs)/focus');
        return;
      }
      if (actionId === 'extend_focus_5') {
        if (isTimerLocked) extendFocusSession(5);
        router.navigate('/(tabs)/focus');
        return;
      }
      if (actionId === 'open_timetable') {
        router.navigate('/planner');
        return;
      }
      if (actionId === 'open_focus') {
        router.navigate('/(tabs)/focus');
        return;
      }
      const route = data?.route;
      if (route && typeof route === 'string') {
        router.navigate(route as never);
      }
    };
    import('expo-notifications')
      .then((Notifications) => {
        Notifications.getLastNotificationResponseAsync()
          .then((last) => {
            if (last) handleResponse(last as never);
          })
          .catch(() => {});
        sub = Notifications.addNotificationResponseReceivedListener(handleResponse as never);
      })
      .catch(() => {});
    return () => {
      sub?.remove();
    };
  }, [hydrated, navState?.key, router, isTimerLocked, startFocusSession, extendFocusSession]);

  if (!hydrated) {
    return (
      <View style={[styles.splash, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const awaitingOnboarding = !db.settings.onboardingDone && segments[0] !== 'onboarding';

  const showFloatingDock =
    !awaitingOnboarding &&
    !!segments[0] &&
    segments[0] !== '(tabs)' &&
    segments[0] !== 'onboarding' &&
    segments[0] !== 'block-screen' &&
    segments[0] !== 'unlock-challenge';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.bg },
          animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
          animationDuration: 180,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'none', gestureEnabled: false }} />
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
      {awaitingOnboarding && (
        <View style={[StyleSheet.absoluteFill, styles.splash, { backgroundColor: theme.bg, zIndex: 999 }]}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      )}
    </View>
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
