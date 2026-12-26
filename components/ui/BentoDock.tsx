import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  CalendarClock,
  Home,
  Lock,
  Moon,
  Search,
  ShieldBan,
  Sparkles,
  Square,
  Timer,
  Volume2,
  X,
  Zap,
} from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimer } from '@/context/PeakContext';
import { PeakNative } from '@/modules/peak-blocker/src';
import { QuickSearchModal } from '@/components/ui/QuickSearchModal';
import { FocusProofModal } from '@/components/ui/FocusProofModal';
import { parseHHMM } from '@/utils/time';

interface BentoTabRoute {
  key: string;
  name: string;
}

interface BentoDockProps {
  state?: {
    index: number;
    routes: BentoTabRoute[];
  };
}

const DEFAULT_ROUTES: BentoTabRoute[] = [
  { key: 'index', name: 'index' },
  { key: 'block', name: 'block' },
  { key: 'focus', name: 'focus' },
  { key: 'rules', name: 'rules' },
  { key: 'stats', name: 'stats' },
];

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

const NAV_PAD = 5;

/**
 * Slim 54px Dual-Island Machined OLED Dock:
 * - Left Island: 5 icon tabs + high-contrast inverted spring-gliding squircle pill
 * - Right Island: Tactile Search keycap + Quick Block / Lockdown command button
 */
export const BentoDock: React.FC<BentoDockProps> = React.memo(function BentoDock({ state }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const timer = usePeakTimer();
  const { theme, db, soundPreset, setSoundPreset, updateSettings, startFocusSession, startQuickBlock, stopQuickBlock, hapticTap } = usePeak();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMounted, setSearchMounted] = useState(false);
  const [quickWheelOpen, setQuickWheelOpen] = useState(false);
  const [arcOpen, setArcOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [navWidth, setNavWidth] = useState(0);
  const pillX = useSharedValue(0);

  const routes = state?.routes ?? DEFAULT_ROUTES;
  const activeIndex = state?.index ?? -1;
  const count = Math.max(1, routes.length);
  const slotWidth = navWidth > 0 ? (navWidth - NAV_PAD * 2) / count : 0;

  useEffect(() => {
    if (slotWidth <= 0 || activeIndex < 0) return;
    pillX.set(
      withSpring(activeIndex * slotWidth, {
        stiffness: 440,
        damping: 32,
        mass: 0.55,
      })
    );
  }, [activeIndex, slotWidth, pillX]);

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const handleNavLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w !== navWidth) setNavWidth(w);
    },
    [navWidth]
  );

  const pendingVaultCount = useMemo(
    () => db.vaultNotifications.reduce((acc, v) => (v.released ? acc : acc + 1), 0),
    [db.vaultNotifications]
  );

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const nextTimetableBlock = useMemo(() => {
    const now = new Date(nowMinBucket * 60_000);
    const day = now.getDay();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todays = db.timetableBlocks
      .filter((b) => b.day === day)
      .map((b) => ({
        b,
        s: parseHHMM(b.startTime),
        e: parseHHMM(b.endTime),
      }))
      .filter(({ s, e }) => e > s && e > nowMin)
      .sort((a, b) => a.s - b.s);
    return todays[0] ?? null;
  }, [db.timetableBlocks, nowMinBucket]);

  const launchQuickPreset = (label: string, focusMin: number, mode: 'custom' | 'pomodoro', timetableEndMs?: number | null) => {
    startFocusSession({
      label,
      mode,
      focusMin,
      breakMin: 5,
      cyclesTarget: mode === 'pomodoro' ? 4 : 1,
      timetableEndMs: timetableEndMs ?? null,
    });
    setQuickWheelOpen(false);
    hapticTap('success');
    router.navigate('/(tabs)/focus');
  };

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);
  const shellBg = theme.isDark ? '#0B0B0E' : '#FFFFFF';
  const borderCol = theme.isDark ? '#23232B' : '#E4E4E7';
  const topHighlight = theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.9)';
  const activeBg = theme.surfaceAlt;

  return (
    <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
      {arcOpen && (
        <View
          style={[
            styles.arcDeck,
            styles.floatShadow,
            { backgroundColor: shellBg, borderColor: theme.borderStrong },
          ]}
        >
          <View style={styles.quickWheelHead}>
            <Text style={[styles.quickWheelTitle, { color: theme.textMuted }]}>
              COMMAND ARC
            </Text>
            <Pressable onPress={() => setArcOpen(false)} hitSlop={8}>
              <X size={13} color={theme.textMuted} />
            </Pressable>
          </View>
          <View style={styles.arcGrid}>
            {[
              {
                id: 'focus',
                label: timer.isRunning ? `${Math.max(1, Math.ceil(timer.remainingSec / 60))}m Live` : '25m Focus',
                Icon: Timer,
                primary: true,
                onPress: () => {
                  if (timer.isRunning) {
                    setArcOpen(false);
                    router.navigate('/(tabs)/focus');
                    return;
                  }
                  launchQuickPreset('25m Focus', 25, 'pomodoro');
                },
              },
              {
                id: 'lock',
                label: isQuickActive ? 'Stop Shield' : 'Lock 30m',
                Icon: Lock,
                primary: isQuickActive,
                onPress: () => {
                  setArcOpen(false);
                  if (isLockdown) {
                    hapticTap('warning');
                    router.navigate('/(tabs)/rules');
                    return;
                  }
                  if (isQuickActive) stopQuickBlock();
                  else startQuickBlock(30);
                },
              },
              {
                id: 'lofi',
                label: soundPreset !== 'off' ? 'Lo-Fi ON' : 'Lo-Fi Audio',
                Icon: Volume2,
                primary: soundPreset !== 'off',
                onPress: () => {
                  const next = soundPreset === 'off' ? 'lofi' : 'off';
                  setSoundPreset(next);
                  hapticTap('light');
                },
              },
              {
                id: 'dnd',
                label: db.settings.autoDndEnabled ? 'DND ON' : 'Auto DND',
                Icon: Moon,
                primary: !!db.settings.autoDndEnabled,
                onPress: () => {
                  const next = !db.settings.autoDndEnabled;
                  updateSettings({ autoDndEnabled: next });
                  PeakNative.setDndEnabled(next);
                  hapticTap('light');
                },
              },
              {
                id: 'planner',
                label: 'Study Hub',
                Icon: CalendarClock,
                primary: false,
                onPress: () => {
                  setArcOpen(false);
                  hapticTap('light');
                  router.push('/planner');
                },
              },
              {
                id: 'pro',
                label: 'Pro Suite',
                Icon: Sparkles,
                primary: false,
                onPress: () => {
                  setArcOpen(false);
                  hapticTap('light');
                  router.push('/pro-hub');
                },
              },
            ].map((node, i) => {
              const NIcon = node.Icon;
              const offsetY = i === 1 || i === 4 ? -4 : 0;
              return (
                <Pressable
                  key={node.id}
                  onPress={() => {
                    hapticTap('medium');
                    node.onPress();
                  }}
                  style={({ pressed }) => [
                    styles.arcNode,
                    {
                      backgroundColor: node.primary ? theme.primary : theme.surfaceAlt,
                      borderColor: node.primary ? theme.primary : theme.border,
                      transform: [{ translateY: offsetY }, { scale: pressed ? 0.94 : 1 }],
                    },
                  ]}
                >
                  <NIcon
                    size={15}
                    color={node.primary ? theme.primaryText : theme.text}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[
                      styles.arcNodeTxt,
                      { color: node.primary ? theme.primaryText : theme.text },
                    ]}
                    numberOfLines={1}
                  >
                    {node.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {quickWheelOpen && (
        <View
          style={[
            styles.quickWheel,
            styles.floatShadow,
            {
              backgroundColor: shellBg,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          <View style={styles.quickWheelHead}>
            <Text style={[styles.quickWheelTitle, { color: theme.textMuted }]}>
              QUICK FOCUS LAUNCH
            </Text>
            <Pressable onPress={() => setQuickWheelOpen(false)} hitSlop={8}>
              <X size={13} color={theme.textMuted} />
            </Pressable>
          </View>
          <View style={styles.quickWheelRow}>
            {[
              { label: '15m Sprint', min: 15, mode: 'custom' as const },
              { label: '25m Pomo', min: 25, mode: 'pomodoro' as const },
              { label: '50m Deep', min: 50, mode: 'custom' as const },
            ].map((p) => (
              <Pressable
                key={p.label}
                onPress={() => launchQuickPreset(p.label, p.min, p.mode)}
                style={[
                  styles.quickChip,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.quickChipTxt, { color: theme.text }]}>{p.label}</Text>
              </Pressable>
            ))}
            {nextTimetableBlock ? (
              <Pressable
                onPress={() => {
                  const now = new Date();
                  const nowMin = now.getHours() * 60 + now.getMinutes();
                  const remMin = Math.max(5, nextTimetableBlock.e - Math.max(nowMin, nextTimetableBlock.s));
                  const endD = new Date(now.getTime());
                  endD.setHours(Math.floor(nextTimetableBlock.e / 60), nextTimetableBlock.e % 60, 0, 0);
                  launchQuickPreset(nextTimetableBlock.b.title, remMin, 'custom', endD.getTime());
                }}
                style={[styles.quickChip, { backgroundColor: theme.primary, borderColor: theme.primary }]}
              >
                <Text style={[styles.quickChipTxt, { color: theme.primaryText }]} numberOfLines={1}>
                  {nextTimetableBlock.b.title}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => launchQuickPreset('90m Flow', 90, 'custom')}
                style={[styles.quickChip, { backgroundColor: theme.primary, borderColor: theme.primary }]}
              >
                <Text style={[styles.quickChipTxt, { color: theme.primaryText }]}>90m Flow</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
      <View style={styles.row}>
        {/* Left Navigation Island with Gliding Spring Pill (zero SVG for locked 60fps) */}
        <View
          onLayout={handleNavLayout}
          style={[
            styles.navIsland,
            styles.floatShadow,
            { backgroundColor: shellBg, borderColor: borderCol },
          ]}
        >
          <View
            pointerEvents="none"
            style={[styles.topRim, { backgroundColor: topHighlight }]}
          />
          {slotWidth > 0 && activeIndex >= 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingPill,
                {
                  width: slotWidth,
                  backgroundColor: theme.primary,
                },
                pillAnimStyle,
              ]}
            />
          )}

          {routes.map((route, idx) => {
            const meta = TAB_META[route.name] ?? TAB_META.index;
            const { Icon, label, href } = meta;
            const focused = activeIndex === idx;

            return (
              <Pressable
                key={route.key}
                accessibilityLabel={label}
                onPress={() => {
                  if (quickWheelOpen) setQuickWheelOpen(false);
                  if (!focused) {
                    router.navigate(href);
                    hapticTap('light');
                  }
                }}
                onLongPress={() => {
                  if (route.name === 'focus') {
                    hapticTap('medium');
                    setArcOpen(false);
                    setQuickWheelOpen((v) => !v);
                  }
                }}
                delayLongPress={260}
                style={({ pressed }) => [
                  styles.tabBtn,
                  pressed && !focused && { opacity: 0.65, transform: [{ scale: 0.94 }] },
                ]}
              >
                <Icon
                  size={18.5}
                  color={focused ? theme.primaryText : theme.textMuted}
                  strokeWidth={focused ? 2.4 : 1.8}
                />
                {!focused && route.name === 'block' && pendingVaultCount > 0 && (
                  <View style={[styles.notifDot, { backgroundColor: theme.text }]} />
                )}
                {!focused && route.name === 'focus' && timer.isRunning && (
                  <View style={[styles.notifDot, { backgroundColor: theme.emerald }]} />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Right Command Island: Tactile Search Keycap + Quick Block */}
        <View
          style={[
            styles.cmdIsland,
            styles.floatShadow,
            { backgroundColor: shellBg, borderColor: borderCol },
          ]}
        >
          <View
            pointerEvents="none"
            style={[styles.topRim, { backgroundColor: topHighlight }]}
          />
          <Pressable
            accessibilityLabel="Search features and quick actions"
            onPress={() => {
              hapticTap('light');
              if (!searchMounted) setSearchMounted(true);
              setSearchOpen(true);
            }}
            style={({ pressed }) => [
              styles.cmdBtn,
              { backgroundColor: activeBg, borderWidth: 1, borderColor: borderCol },
              pressed && { opacity: 0.78, transform: [{ scale: 0.93 }] },
            ]}
          >
            <Search size={17} color={theme.text} strokeWidth={2.2} />
          </Pressable>

          <View style={[styles.cmdDivider, { backgroundColor: borderCol }]} />

          <Pressable
            accessibilityLabel="Quick Block 30 minutes"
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
              setQuickWheelOpen(false);
              setArcOpen((v) => !v);
            }}
            delayLongPress={240}
            style={({ pressed }) => [
              styles.cmdBtn,
              {
                backgroundColor: isLockdown
                  ? theme.danger
                  : isQuickActive
                  ? theme.primary
                  : pressed
                  ? activeBg
                  : 'transparent',
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            {isQuickActive ? (
              <View style={{ alignItems: 'center', gap: 1 }}>
                <Square size={10} color={theme.primaryText} fill={theme.primaryText} />
                {db.settings.quickBlockUntil && (
                  <Text
                    style={{
                      fontSize: 7.5,
                      fontWeight: '900',
                      color: theme.primaryText,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {Math.max(1, Math.ceil((db.settings.quickBlockUntil - nowMs) / 60000))}m
                  </Text>
                )}
              </View>
            ) : (
              <Zap
                size={18}
                color={isLockdown ? '#FFFFFF' : theme.text}
                strokeWidth={2.1}
              />
            )}
          </Pressable>
        </View>
      </View>

      {searchMounted && <QuickSearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />}
      {proofOpen && <FocusProofModal visible={proofOpen} onClose={() => setProofOpen(false)} />}
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  row: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  floatShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 4,
  },
  navIsland: {
    flex: 1,
    height: 54,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: NAV_PAD,
    overflow: 'hidden',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
  },
  slidingPill: {
    position: 'absolute',
    left: NAV_PAD,
    top: 5,
    height: 44,
    borderRadius: 17,
  },
  tabBtn: {
    flex: 1,
    height: 44,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute',
    top: 9,
    right: '28%',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  cmdIsland: {
    height: 54,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    gap: 4,
    overflow: 'hidden',
  },
  cmdBtn: {
    width: 42,
    height: 44,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmdDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 1,
  },
  quickWheel: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    gap: 8,
  },
  quickWheelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickWheelTitle: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  quickWheelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    flexGrow: 1,
    minWidth: 72,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  arcDeck: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 8,
    gap: 10,
  },
  arcGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  arcNode: {
    width: '31.8%',
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 7,
  },
  arcNodeTxt: {
    fontSize: 10,
    fontWeight: '800',
  },
});
