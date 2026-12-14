import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Svg, { Circle, Line } from 'react-native-svg';
import {
  BarChart3,
  CalendarClock,
  Home,
  ShieldBan,
  Square,
  Timer,
  Zap,
} from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';

interface BentoTabRoute {
  key: string;
  name: string;
}

interface BentoDockProps {
  state: {
    index: number;
    routes: BentoTabRoute[];
  };
}

const TAB_META: Record<
  string,
  {
    label: string;
    href: '/' | '/(tabs)/block' | '/(tabs)/focus' | '/(tabs)/rules' | '/(tabs)/stats';
    Icon: typeof Home;
  }
> = {
  index: { label: 'Home', href: '/', Icon: Home },
  block: { label: 'Block', href: '/(tabs)/block', Icon: ShieldBan },
  focus: { label: 'Focus', href: '/(tabs)/focus', Icon: Timer },
  rules: { label: 'Rules', href: '/(tabs)/rules', Icon: CalendarClock },
  stats: { label: 'Stats', href: '/(tabs)/stats', Icon: BarChart3 },
};

const POD_SIZE = 56;
const RING_R = 24.5;
const RING_CIRC = 2 * Math.PI * RING_R;
const RING_TICKS = Array.from({ length: 12 }, (_, t) => {
  const rad = (t * 30 * Math.PI) / 180;
  const cx = POD_SIZE / 2;
  const cy = POD_SIZE / 2;
  return {
    key: t,
    x1: cx + Math.cos(rad) * 19.5,
    y1: cy + Math.sin(rad) * 19.5,
    x2: cx + Math.cos(rad) * 21.3,
    y2: cy + Math.sin(rad) * 21.3,
  };
});

export const BentoDock: React.FC<BentoDockProps> = React.memo(function BentoDock({ state }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, db, timer, nowMs, startQuickBlock, stopQuickBlock, hapticTap } = useFocusLock();
  const pendingVaultCount = useMemo(
    () => db.vaultNotifications.reduce((acc, v) => (v.released ? acc : acc + 1), 0),
    [db.vaultNotifications]
  );

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const ringProgress = timer.isRunning
    ? Math.max(0.05, 1 - timer.remainingSec / Math.max(1, timer.totalSec))
    : isQuickActive && db.settings.quickBlockUntil
    ? Math.max(0.05, Math.min(1, (db.settings.quickBlockUntil - nowMs) / (30 * 60 * 1000)))
    : 0;

  const podSize = POD_SIZE;
  const ringR = RING_R;
  const ringCirc = RING_CIRC;
  const ringOffset = ringCirc * (1 - ringProgress);

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);
  const [orbScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    orbScale.setValue(0.92);
    Animated.spring(orbScale, {
      toValue: 1,
      speed: 26,
      bounciness: 5,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [isQuickActive, timer.isRunning, orbScale]);

  const quickRemainingLabel =
    isQuickActive && db.settings.quickBlockUntil
      ? (() => {
          const sec = Math.max(0, Math.ceil((db.settings.quickBlockUntil - nowMs) / 1000));
          return sec >= 60 ? `${Math.ceil(sec / 60)}M` : `${sec}S`;
        })()
      : null;

  return (
    <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
      <View style={styles.splitRow}>
        {/* Left Navigation Capsule */}
        <View
          style={[
            styles.navCapsule,
            {
              backgroundColor: theme.isDark ? '#0B0B0E' : '#FFFFFF',
              borderColor: theme.isDark ? '#27272C' : '#E4E4E7',
              borderTopColor: theme.isDark ? '#3A3A44' : '#DCDCE2',
            },
          ]}
        >
          {state.routes.map((route, idx) => {
            const meta = TAB_META[route.name] ?? {
              label: route.name,
              href: '/',
              Icon: Home,
            };
            const { Icon, label, href } = meta;
            const focused = state.index === idx;

            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  if (!focused) {
                    router.replace(href);
                    hapticTap('light');
                  }
                }}
                style={({ pressed }) => [
                  styles.tabItem,
                  focused && [
                    styles.tabItemActive,
                    { backgroundColor: theme.primary },
                  ],
                  pressed && !focused && { opacity: 0.7 },
                ]}
              >
                <Icon
                  size={17}
                  color={focused ? theme.primaryText : theme.textMuted}
                  strokeWidth={focused ? 2.4 : 1.8}
                />
                {focused && (
                  <Text style={[styles.tabLabel, { color: theme.primaryText }]} numberOfLines={1}>
                    {route.name === 'focus' && timer.isRunning
                      ? `${Math.max(1, Math.ceil(timer.remainingSec / 60))}M`
                      : label.toUpperCase()}
                  </Text>
                )}
                {!focused && route.name === 'block' && pendingVaultCount > 0 && (
                  <View style={[styles.countBadge, { backgroundColor: theme.primary }]}>
                    <Text style={[styles.countTxt, { color: theme.primaryText }]}>
                      {pendingVaultCount > 9 ? '9+' : pendingVaultCount}
                    </Text>
                  </View>
                )}
                {!focused && route.name === 'focus' && timer.isRunning && (
                  <View style={[styles.liveDot, { backgroundColor: theme.text }]} />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Right Detached Telemetry Action Orb (Tap: 30m Quick Block · Long-press: Lockdown) */}
        <Animated.View style={{ transform: [{ scale: orbScale }] }}>
        <Pressable
          onPress={() => {
            if (isLockdown) {
              hapticTap('warning');
              router.navigate('/(tabs)/rules');
              return;
            }
            if (isQuickActive) stopQuickBlock();
            else startQuickBlock(30);
          }}
          onLongPress={() => {
            hapticTap('medium');
            router.navigate('/(tabs)/rules');
          }}
          delayLongPress={320}
          style={({ pressed }) => [
            styles.actionOrb,
            {
              backgroundColor: isLockdown
                ? theme.danger
                : isQuickActive
                ? theme.primary
                : theme.isDark
                ? '#16161B'
                : '#09090B',
              borderWidth: timer.isRunning || isQuickActive ? 0 : 1,
              borderColor: isLockdown
                ? theme.danger
                : isQuickActive
                ? theme.primary
                : theme.isDark
                ? '#2E2E36'
                : '#09090B',
              borderTopColor: isLockdown
                ? theme.danger
                : isQuickActive
                ? theme.primary
                : theme.isDark
                ? '#454550'
                : '#27272A',
              transform: [{ scale: pressed ? 0.92 : 1 }],
            },
          ]}
        >
          {(timer.isRunning || isQuickActive) && (
            <Svg
              width={podSize}
              height={podSize}
              viewBox={`0 0 ${podSize} ${podSize}`}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                transform: [{ rotate: '-90deg' }],
              }}
            >
              {RING_TICKS.map((tk) => (
                  <Line
                    key={tk.key}
                    x1={tk.x1}
                    y1={tk.y1}
                    x2={tk.x2}
                    y2={tk.y2}
                    stroke={
                      isQuickActive && !isLockdown
                        ? theme.isDark
                          ? 'rgba(0,0,0,0.22)'
                          : 'rgba(255,255,255,0.28)'
                        : 'rgba(255,255,255,0.24)'
                    }
                    strokeWidth={1}
                    strokeLinecap="round"
                  />
              ))}
              <Circle
                cx={podSize / 2}
                cy={podSize / 2}
                r={ringR}
                stroke={
                  isQuickActive && !isLockdown
                    ? theme.isDark
                      ? 'rgba(0,0,0,0.16)'
                      : 'rgba(255,255,255,0.22)'
                    : 'rgba(255,255,255,0.18)'
                }
                strokeWidth={2.5}
                fill="none"
              />
              <Circle
                cx={podSize / 2}
                cy={podSize / 2}
                r={ringR}
                stroke={
                  isLockdown
                    ? '#FFFFFF'
                    : isQuickActive
                    ? theme.primaryText
                    : '#FFFFFF'
                }
                strokeWidth={2.5}
                fill="none"
                strokeDasharray={`${ringCirc}`}
                strokeDashoffset={`${ringOffset}`}
                strokeLinecap="round"
              />
            </Svg>
          )}
          {isQuickActive && !isLockdown ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', gap: 1 }}>
              <Square size={9} color={theme.primaryText} fill={theme.primaryText} />
              {quickRemainingLabel ? (
                <Text
                  style={{
                    fontSize: 8.5,
                    fontWeight: '900',
                    color: theme.primaryText,
                    fontVariant: ['tabular-nums'],
                    letterSpacing: 0.2,
                  }}
                >
                  {quickRemainingLabel}
                </Text>
              ) : null}
            </View>
          ) : (
            <Zap
              size={18}
              color="#FFFFFF"
              strokeWidth={2.2}
            />
          )}
        </Pressable>
        </Animated.View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  splitRow: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navCapsule: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tabItemActive: {
    flex: 1.95,
    paddingHorizontal: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tabLabel: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  countBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  countTxt: {
    fontSize: 8,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  liveDot: {
    position: 'absolute',
    top: 9,
    right: 8,
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
  },
  actionOrb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
