import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Moon, Sprout, Trees } from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { todayKey } from '@/utils/time';

export const OneiricJournalCard: React.FC = React.memo(function OneiricJournalCard() {
  const { theme, db, updateSettings, hapticTap } = usePeak();
  const stats = useFocusStats();
  const nowMinBucket = useNowMinBucket();

  const today = todayKey(new Date(nowMinBucket * 60_000));
  const seed = db.settings.oneiricSeed;
  const sleepHours = seed?.sleepHours ?? 7.5;
  const deepSleepPct = seed?.deepSleepPct ?? Math.min(95, Math.max(35, Math.round((sleepHours / 8.5) * 85)));

  const [seedDraft, setSeedDraft] = useState(seed?.title || '');
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  // Gyro/Accelerometer 2.5D parallax on native (foreground-only for battery savings)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove: () => void } | null = null;
    let mounted = true;
    const attach = async () => {
      if (sub || !mounted) return;
      try {
        const Sensors = await import('expo-sensors');
        const avail = await Sensors.Accelerometer.isAvailableAsync();
        if (!avail || !mounted || sub) return;
        Sensors.Accelerometer.setUpdateInterval(120);
        sub = Sensors.Accelerometer.addListener(({ x, y }) => {
          setTilt({
            x: Math.max(-12, Math.min(12, Math.round(x * 16))),
            y: Math.max(-8, Math.min(8, Math.round((y + 0.5) * 12))),
          });
        });
      } catch {
        // sensor unavailable
      }
    };
    const detach = () => {
      sub?.remove();
      sub = null;
    };
    if (AppState.currentState === 'active') attach();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') attach();
      else detach();
    });
    return () => {
      mounted = false;
      appSub.remove();
      detach();
    };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
      onPanResponderMove: (_, g) => {
        setTilt({
          x: Math.max(-18, Math.min(18, Math.round(g.dx * 0.18))),
          y: Math.max(-10, Math.min(10, Math.round(g.dy * 0.14))),
        });
      },
      onPanResponderRelease: () => {
        setTilt({ x: 0, y: 0 });
      },
    })
  ).current;

  const focusRatio = Math.min(1, stats.todayFocusMin / Math.max(30, db.settings.dailyGoalMinutes));
  const treeCount = Math.min(7, Math.max(1, Math.floor(stats.todayFocusMin / 20) + 1));
  const stormy = stats.todayDeflected >= 5;

  const mountainPeakY = Math.round(92 - (deepSleepPct / 100) * 52);

  const trees = useMemo(
    () =>
      Array.from({ length: treeCount }, (_, i) => {
        const x = 58 + i * 34;
        const h = 14 + ((i * 7 + stats.todayFocusMin) % 14);
        return { x, h };
      }),
    [treeCount, stats.todayFocusMin]
  );

  const adjustSleep = (delta: number) => {
    hapticTap('light');
    const nextH = Math.max(3, Math.min(12, Math.round((sleepHours + delta) * 2) / 2));
    const nextDeep = Math.min(96, Math.max(25, Math.round((nextH / 8.5) * 85)));
    updateSettings({
      oneiricSeed: {
        title: seedDraft.trim() || 'Deep Focus Seed',
        plantedDate: today,
        sleepHours: nextH,
        deepSleepPct: nextDeep,
      },
    });
  };

  const plantSeed = () => {
    const clean = seedDraft.trim();
    if (!clean) return;
    hapticTap('success');
    updateSettings({
      oneiricSeed: {
        title: clean,
        plantedDate: today,
        sleepHours,
        deepSleepPct,
      },
    });
  };

  const skyTop = theme.isDark ? '#09090D' : '#F4F4F8';
  const skyBot = theme.isDark ? '#14141B' : '#E4E4EC';
  const ridgeFar = theme.isDark ? '#23232E' : '#D4D4DF';
  const islandFill = theme.isDark ? '#18181F' : '#FFFFFF';

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <IndexLabel index="JOURNAL" label="SLEEP & FOCUS JOURNAL" />
        <Text style={[styles.badgeTxt, { color: stormy ? theme.amber : theme.emerald }]}>
          {stormy ? 'WINDY · HIGH URGES' : 'CLEAR · CALM'}
        </Text>
      </View>

      {/* 2.5D Parallax Dreamscape Viewport */}
      <View
        {...panResponder.panHandlers}
        style={[
          styles.canvasWrap,
          { borderColor: theme.border, backgroundColor: skyTop },
        ]}
      >
        <Svg width="100%" height={148} viewBox="0 0 320 148">
          <Defs>
            <LinearGradient id="oneiricSky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={skyTop} />
              <Stop offset="100%" stopColor={skyBot} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="148" fill="url(#oneiricSky)" />

          {/* Layer 1: Celestial Moon & Stars (slowest parallax) */}
          <Circle
            cx={256 + tilt.x * 0.35}
            cy={32 + tilt.y * 0.3}
            r={13}
            fill={theme.primary}
            opacity={0.85}
          />
          {[42, 95, 148, 204, 290].map((sx, idx) => (
            <Circle
              key={sx}
              cx={sx + tilt.x * 0.25}
              cy={20 + (idx % 3) * 14 + tilt.y * 0.2}
              r={1.3}
              fill={theme.textMuted}
              opacity={0.6}
            />
          ))}

          {/* Stress Weather Streaks when distractions are high */}
          {stormy &&
            [60, 120, 180, 240].map((rx) => (
              <Path
                key={rx}
                d={`M ${rx + tilt.x * 0.5} 18 L ${rx - 12 + tilt.x * 0.5} 52`}
                stroke={theme.amber}
                strokeWidth={1.1}
                opacity={0.45}
              />
            ))}

          {/* Layer 2: Distant Sleep-Elevation Mountain Ridge (medium parallax) */}
          <Path
            d={`M -20 132 L ${72 + tilt.x * 0.65} ${mountainPeakY + 18 + tilt.y * 0.5} L ${162 + tilt.x * 0.65} ${mountainPeakY + tilt.y * 0.5} L ${245 + tilt.x * 0.65} ${mountainPeakY + 24 + tilt.y * 0.5} L 340 132 Z`}
            fill={ridgeFar}
          />

          {/* Layer 3: Foreground Focus Island + Vegetation (fastest parallax) */}
          <Path
            d={`M 16 148 Q ${160 + tilt.x} ${102 + tilt.y} 304 148 Z`}
            fill={islandFill}
            stroke={theme.borderStrong}
            strokeWidth={1.2}
          />

          {/* Focus Vegetation Trees */}
          {trees.map((t) => {
            const tx = t.x + tilt.x;
            const ty = 122 + tilt.y * 0.8;
            return (
              <Path
                key={t.x}
                d={`M ${tx} ${ty - t.h} L ${tx - 7} ${ty} L ${tx + 7} ${ty} Z`}
                fill={theme.emerald}
                opacity={0.82}
              />
            );
          })}

          {/* Planted Focus Seed → Glowing Summit Tree */}
          <Circle
            cx={160 + tilt.x}
            cy={110 - focusRatio * 24 + tilt.y}
            r={4 + focusRatio * 8}
            fill={theme.primary}
            opacity={0.9}
          />
        </Svg>
      </View>

      {/* Telemetry Strip: Sleep <-> Focus */}
      <View style={styles.metricsRow}>
        <View style={[styles.metricPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Moon size={12} color={theme.primary} />
          <Text style={[styles.metricTxt, { color: theme.text }]}>
            {sleepHours}h SLEEP · {Math.round(Math.min(100, (sleepHours / 8) * 100))}% GOAL
          </Text>
          <Pressable onPress={() => adjustSleep(-0.5)} hitSlop={6}>
            <Text style={[styles.stepBtn, { color: theme.textMuted }]}>−</Text>
          </Pressable>
          <Pressable onPress={() => adjustSleep(0.5)} hitSlop={6}>
            <Text style={[styles.stepBtn, { color: theme.text }]}>+</Text>
          </Pressable>
        </View>

        <View style={[styles.metricPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Trees size={12} color={theme.emerald} />
          <Text style={[styles.metricTxt, { color: theme.text }]}>
            {Math.round(focusRatio * 100)}% GROWN
          </Text>
        </View>
      </View>

      {/* Plant a Focus Seed */}
      <View style={styles.seedRow}>
        <TextInput
          value={seedDraft}
          onChangeText={setSeedDraft}
          placeholder="Plant tomorrow's #1 Focus Seed..."
          placeholderTextColor={theme.textMuted}
          style={[
            styles.seedInput,
            {
              backgroundColor: theme.surfaceAlt,
              color: theme.text,
              borderColor: theme.border,
            },
          ]}
        />
        <Pressable
          onPress={plantSeed}
          style={[styles.plantBtn, { backgroundColor: theme.primary }]}
        >
          <Sprout size={13} color={theme.primaryText} />
          <Text style={[styles.plantTxt, { color: theme.primaryText }]}>Plant</Text>
        </Pressable>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badgeTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  canvasWrap: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  metricTxt: {
    flex: 1,
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  stepBtn: {
    fontSize: 14,
    fontWeight: '900',
    paddingHorizontal: 4,
  },
  seedRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  seedInput: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 11,
    fontSize: 12,
    fontWeight: '600',
  },
  plantBtn: {
    height: 38,
    borderRadius: 11,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  plantTxt: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
