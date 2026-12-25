import React, { useCallback } from 'react';
import { Tabs } from 'expo-router';
import { usePeakTheme } from '@/context/PeakContext';
import { BentoDock } from '@/components/ui/BentoDock';
import { LiveMiniTimerBar } from '@/components/ui/LiveMiniTimerBar';

export default function TabsLayout() {
  const { theme } = usePeakTheme();

  const renderTabBar = useCallback(
    (props: { state: React.ComponentProps<typeof BentoDock>['state'] }) => {
      const currentRouteName = props.state?.routes[props.state.index]?.name;
      return (
        <>
          <LiveMiniTimerBar visible={currentRouteName !== 'focus'} />
          <BentoDock state={props.state} />
        </>
      );
    },
    []
  );

  return (
    <Tabs
      tabBar={renderTabBar}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.bg },
        freezeOnBlur: true,
        lazy: false,
        animation: 'none',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="block" options={{ title: 'Block' }} />
      <Tabs.Screen name="focus" options={{ title: 'Focus' }} />
      <Tabs.Screen name="rules" options={{ title: 'Rules' }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats' }} />
    </Tabs>
  );
}
