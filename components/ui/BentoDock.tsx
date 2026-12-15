import React, { useEffect, useMemo, useState } from 'react';
import { Animated, LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  CalendarClock,
  Home,
  Search,
  ShieldBan,
  Square,
  Timer,
  Zap,
} from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { QuickSearchModal } from '@/components/ui/QuickSearchModal';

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

const NAV_PAD = 5;

/**
 * Slim 52px Dual-Island Floating Dock with physics-based sliding active pill:
 * - Left Island: 5 icon tabs + spring-animated gliding pill behind active tab
 * - Right Island: Integrated Search + Quick Block command pill
 */
export const BentoDock: React.FC<BentoDockProps> = React.memo(function BentoDock({ state }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, db, timer, nowMs, startQuickBlock, stopQuickBlock, hapticTap } = useFocusLock();
  const [searchOpen, setSearchOpen] = useState(false);
  const [navWidth, setNavWidth] = useState(0);
  const [pillX] = useState(() => new Animated.Value(0));

  const count = Math.max(1, state.routes.length);
  const slotWidth = navWidth > 0 ? (navWidth - NAV_PAD * 2) / count : 0;

  useEffect(() => {
    if (slotWidth <= 0) return;
    Animated.spring(pillX, {
      toValue: state.index * slotWidth,
      stiffness: 340,
      damping: 28,
      mass: 0.7,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [state.index, slotWidth, pillX]);

  const handleNavLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w !== navWidth) setNavWidth(w);
  };

  const pendingVaultCount = useMemo(
    () => db.vaultNotifications.reduce((acc, v) => (v.released ? acc : acc + 1), 0),
    [db.vaultNotifications]
  );

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);
  const shellBg = theme.surface;
  const borderCol = theme.isDark ? '#1D1D22' : '#E4E4E7';
  const activeBg = theme.surfaceAlt;

  return (
    <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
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
          {slotWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingPill,
                {
                  width: slotWidth,
                  backgroundColor: activeBg,
                  transform: [{ translateX: pillX }],
                },
              ]}
            >
              <View style={[styles.pillDot, { backgroundColor: theme.text }]} />
            </Animated.View>
          )}

          {state.routes.map((route, idx) => {
            const meta = TAB_META[route.name] ?? TAB_META.index;
            const { Icon, label, href } = meta;
            const focused = state.index === idx;

            return (
              <Pressable
                key={route.key}
                accessibilityLabel={label}
                onPress={() => {
                  if (!focused) {
                    router.replace(href);
                    hapticTap('light');
                  }
                }}
                style={({ pressed }) => [
                  styles.tabBtn,
                  pressed && !focused && { opacity: 0.6 },
                ]}
              >
                <Icon
                  size={19}
                  color={focused ? theme.text : theme.textMuted}
                  strokeWidth={focused ? 2.3 : 1.75}
                />
                {!focused && route.name === 'block' && pendingVaultCount > 0 && (
                  <View style={[styles.notifDot, { backgroundColor: theme.text }]} />
                )}
                {!focused && route.name === 'focus' && timer.isRunning && (
                  <View style={[styles.notifDot, { backgroundColor: theme.text }]} />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Right Command Island: Search + Quick Block */}
        <View
          style={[
            styles.cmdIsland,
            styles.floatShadow,
            { backgroundColor: shellBg, borderColor: borderCol },
          ]}
        >
          <Pressable
            accessibilityLabel="Search features and quick actions"
            onPress={() => {
              hapticTap('light');
              setSearchOpen(true);
            }}
            style={({ pressed }) => [
              styles.cmdBtn,
              pressed && { backgroundColor: activeBg, transform: [{ scale: 0.92 }] },
            ]}
          >
            <Search size={18} color={theme.text} strokeWidth={2.1} />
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
              router.navigate('/(tabs)/rules');
            }}
            delayLongPress={320}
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

      {searchOpen && <QuickSearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />}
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
    height: 52,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: NAV_PAD,
    overflow: 'hidden',
  },
  slidingPill: {
    position: 'absolute',
    left: NAV_PAD,
    top: 5,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 5,
  },
  pillDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  tabBtn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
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
    height: 52,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 2,
  },
  cmdBtn: {
    width: 40,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmdDivider: {
    width: 1,
    height: 20,
    marginHorizontal: 2,
  },
});
