import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Pause, Play, Timer } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { formatClock } from '@/utils/time';

interface LiveMiniTimerBarProps {
  visible: boolean;
}

export const LiveMiniTimerBar: React.FC<LiveMiniTimerBarProps> = React.memo(
  function LiveMiniTimerBar({ visible }) {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { theme, timer, pauseFocusSession, resumeFocusSession, hapticTap } = useFocusLock();

    if (!visible || !timer.isRunning) return null;

    const dockBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);
    const bottomPos = dockBottom + 62;
    const isBreak = timer.phase === 'break';

    return (
      <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottomPos }]}>
        <Pressable
          onPress={() => {
            hapticTap('light');
            router.navigate('/(tabs)/focus');
          }}
          style={[
            styles.bar,
            {
              backgroundColor: theme.isDark ? '#0B0B0E' : '#FFFFFF',
              borderColor: isBreak ? theme.emerald : theme.borderStrong,
            },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: isBreak ? theme.emerald : theme.primary }]} />
          <Timer size={14} color={isBreak ? theme.emerald : theme.text} />
          <Text style={[styles.label, { color: theme.text }]} numberOfLines={1}>
            {timer.label}
          </Text>
          <Text style={[styles.clock, { color: isBreak ? theme.emerald : theme.text }]}>
            {formatClock(timer.remainingSec)}
          </Text>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              hapticTap('light');
              if (timer.isPaused) resumeFocusSession();
              else pauseFocusSession();
            }}
            hitSlop={8}
            style={[styles.ctrlBtn, { backgroundColor: theme.primary }]}
          >
            {timer.isPaused ? (
              <Play size={11} color={theme.primaryText} fill={theme.primaryText} />
            ) : (
              <Pause size={11} color={theme.primaryText} fill={theme.primaryText} />
            )}
          </Pressable>
        </Pressable>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 432,
    height: 40,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  clock: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  ctrlBtn: {
    width: 26,
    height: 26,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
