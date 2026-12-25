import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutAnimation,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Lock,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import { usePeak, usePeakTimer } from '@/context/PeakContext';
import type { SoundPreset } from '@/services/soundEngine';
import { formatClock } from '@/utils/time';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface LiveMiniTimerBarProps {
  visible: boolean;
}

const SOUND_CYCLE: SoundPreset[] = ['off', 'lofi', 'piano', 'pad'];
const SOUND_LABELS: Record<string, string> = {
  off: 'MUTE',
  lofi: 'LO-FI',
  piano: 'PIANO',
  pad: 'PAD',
  acoustic: 'ACOUSTIC',
  ambient: 'AMBIENT',
};

export const LiveMiniTimerBar: React.FC<LiveMiniTimerBarProps> = React.memo(
  function LiveMiniTimerBar({ visible }) {
    const { isTimerLocked } = usePeak();
    if (!visible || !isTimerLocked) return null;
    return <LiveMiniTimerBarContent />;
  }
);

const LiveMiniTimerBarContent: React.FC = React.memo(
  function LiveMiniTimerBarContent() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const timer = usePeakTimer();
    const {
      theme,
      db,
      isTimerLocked,
      soundPreset,
      setSoundPreset,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
      hapticTap,
    } = usePeak();

    const [expanded, setExpanded] = useState(false);

    const toggleExpanded = (next?: boolean) => {
      if (Platform.OS !== 'web') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setExpanded((prev) => (typeof next === 'boolean' ? next : !prev));
      hapticTap('light');
    };

    const panResponder = useRef(
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy < -18) toggleExpanded(true);
          else if (g.dy > 18) toggleExpanded(false);
        },
      })
    ).current;

    const enabledRulesCount = useMemo(
      () => db.blockedItems.reduce((acc, item) => (item.isEnabled ? acc + 1 : acc), 0),
      [db.blockedItems]
    );

    if (!timer.isRunning) return null;

    const dockBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);
    const bottomPos = dockBottom + 62;
    const isBreak = timer.phase === 'break';
    const accent = isBreak ? theme.emerald : theme.primary;
    const progress =
      timer.totalSec > 0 ? Math.max(0, Math.min(1, 1 - timer.remainingSec / timer.totalSec)) : 0;
    const pct = Math.round(progress * 100);

    const cycleSound = () => {
      const idx = SOUND_CYCLE.indexOf(soundPreset);
      const next = SOUND_CYCLE[(idx + 1) % SOUND_CYCLE.length];
      setSoundPreset(next);
      hapticTap('light');
    };

    return (
      <View
        pointerEvents="box-none"
        style={[styles.wrap, { bottom: bottomPos }]}
        {...panResponder.panHandlers}
      >
        {!expanded ? (
          <Pressable
            onPress={() => toggleExpanded(true)}
            style={[
              styles.bar,
              {
                backgroundColor: theme.isDark ? '#0B0B0E' : '#FFFFFF',
                borderColor: isBreak ? theme.emerald : theme.borderStrong,
              },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: accent }]} />
            <Timer size={14} color={isBreak ? theme.emerald : theme.text} />
            <Text style={[styles.label, { color: theme.text }]} numberOfLines={1}>
              {timer.label}
            </Text>
            <View style={[styles.pctChip, { backgroundColor: theme.surfaceAlt }]}>
              <Text style={[styles.pctTxt, { color: theme.textMuted }]}>{pct}%</Text>
            </View>
            <Text style={[styles.clock, { color: isBreak ? theme.emerald : theme.text }]}>
              {formatClock(timer.remainingSec)}
            </Text>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                toggleExpanded(true);
              }}
              hitSlop={8}
              style={[styles.chevBtn, { backgroundColor: theme.surfaceAlt }]}
            >
              <ChevronUp size={13} color={theme.textSecondary} />
            </Pressable>
            {isTimerLocked ? (
              <View style={[styles.ctrlBtn, { backgroundColor: theme.surfaceAlt }]}>
                <Lock size={11} color={theme.primary} />
              </View>
            ) : (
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
            )}
          </Pressable>
        ) : (
          <View
            style={[
              styles.expandedCard,
              {
                backgroundColor: theme.isDark ? '#0B0B0E' : '#FFFFFF',
                borderColor: isBreak ? theme.emerald : theme.borderStrong,
              },
            ]}
          >
            {/* Top Meta Row */}
            <View style={styles.expTopRow}>
              <View style={styles.expMetaLeft}>
                <View style={[styles.dot, { backgroundColor: accent }]} />
                <Text style={[styles.expMetaTxt, { color: theme.textMuted }]}>
                  {isBreak ? '00 / BREAK' : timer.isPaused ? '00 / PAUSED' : '00 / LIVE SESSION'}
                </Text>
              </View>
              <View style={styles.expMetaRight}>
                <View style={[styles.shieldChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
                  <ShieldCheck size={11} color={theme.emerald} />
                  <Text style={[styles.shieldTxt, { color: theme.textSecondary }]}>
                    {enabledRulesCount} RULES
                  </Text>
                </View>
                <Pressable
                  onPress={() => toggleExpanded(false)}
                  hitSlop={8}
                  style={[styles.chevBtn, { backgroundColor: theme.surfaceAlt }]}
                >
                  <ChevronDown size={14} color={theme.textSecondary} />
                </Pressable>
              </View>
            </View>

            {/* Title + Clock */}
            <View style={styles.expMidRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.expTitle, { color: theme.text }]} numberOfLines={1}>
                  {timer.label}
                </Text>
                <Text style={[styles.expSub, { color: theme.textMuted }]}>
                  {timer.mode.toUpperCase()} · {pct}% COMPLETE
                </Text>
              </View>
              <Text style={[styles.expClock, { color: isBreak ? theme.emerald : theme.text }]}>
                {formatClock(timer.remainingSec)}
              </Text>
            </View>

            {/* Sleek Progress Track */}
            <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
              <View style={[styles.trackFill, { width: `${pct}%`, backgroundColor: accent }]} />
            </View>

            {/* Action Pills */}
            <View style={styles.actionRow}>
              {isTimerLocked ? (
                <View
                  style={[
                    styles.actionBtnPrimary,
                    { backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.border },
                  ]}
                >
                  <Lock size={12} color={theme.primary} />
                  <Text
                    numberOfLines={1}
                    style={[styles.actionBtnPrimaryTxt, { color: theme.textSecondary }]}
                  >
                    Locked
                  </Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    if (timer.isPaused) resumeFocusSession();
                    else pauseFocusSession();
                  }}
                  style={[styles.actionBtnPrimary, { backgroundColor: theme.primary }]}
                >
                  {timer.isPaused ? (
                    <Play size={13} color={theme.primaryText} fill={theme.primaryText} />
                  ) : (
                    <Pause size={13} color={theme.primaryText} fill={theme.primaryText} />
                  )}
                  <Text style={[styles.actionBtnPrimaryTxt, { color: theme.primaryText }]}>
                    {timer.isPaused ? 'Resume' : 'Pause'}
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => extendFocusSession(5)}
                style={[styles.actionBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Plus size={13} color={theme.text} />
                <Text style={[styles.actionBtnTxt, { color: theme.text }]}>5m</Text>
              </Pressable>

              <Pressable
                onPress={cycleSound}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: soundPreset !== 'off' ? theme.primarySoft : theme.surfaceAlt,
                    borderColor: soundPreset !== 'off' ? theme.primary : theme.border,
                  },
                ]}
              >
                {soundPreset === 'off' ? (
                  <VolumeX size={13} color={theme.textMuted} />
                ) : (
                  <Volume2 size={13} color={theme.primary} />
                )}
                <Text
                  style={[
                    styles.actionBtnTxt,
                    { color: soundPreset !== 'off' ? theme.primary : theme.textSecondary },
                  ]}
                >
                  {SOUND_LABELS[soundPreset] ?? 'MUTE'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setExpanded(false);
                  hapticTap('light');
                  router.navigate('/(tabs)/focus');
                }}
                style={[styles.actionBtnIcon, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <ArrowUpRight size={15} color={theme.text} />
              </Pressable>
            </View>
          </View>
        )}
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
    height: 42,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
  pctChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pctTxt: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  clock: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  chevBtn: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtn: {
    width: 26,
    height: 26,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedCard: {
    width: '100%',
    maxWidth: 432,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 8,
  },
  expTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  expMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  expMetaTxt: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  expMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shieldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  shieldTxt: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  expMidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  expTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  expSub: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  expClock: {
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  actionBtnPrimary: {
    flex: 1.25,
    height: 34,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 5,
  },
  actionBtnPrimaryTxt: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  actionBtn: {
    flex: 1,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionBtnTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  actionBtnIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
