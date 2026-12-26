import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';
import { ArrowUp, Compass, Mountain, Sparkles, ZoomIn, ZoomOut } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useFocusStats, useNowMinBucket, usePeak, usePeakTimer } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { PeakNative } from '@/modules/peak-blocker/src';
import { formatClock, isTimeWithinWindow, parseHHMM, todayKey } from '@/utils/time';

export const SpatialMountainCard: React.FC = React.memo(function SpatialMountainCard() {
  const router = useRouter();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const timer = usePeakTimer();
  const { theme, db, startFocusSession, hapticTap } = usePeak();
  const stats = useFocusStats();

  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [replayOpen, setReplayOpen] = useState(false);

  // Sync live mountain progress to native Android live wallpaper
  const climbProgress = Math.min(
    1,
    stats.todayFocusMin / Math.max(30, db.settings.dailyGoalMinutes)
  );
  useEffect(() => {
    PeakNative.syncMountainProgress(climbProgress);
  }, [climbProgress]);

  // Gyro / Accelerometer tilt-to-look on native Android/iOS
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
        Sensors.Accelerometer.setUpdateInterval(180);
        sub = Sensors.Accelerometer.addListener(({ x, y }) => {
          const nextYaw = Math.max(-24, Math.min(24, Math.round(x * 26)));
          const nextPitch = Math.max(-12, Math.min(12, Math.round((y + 0.5) * 14)));
          setYaw((prev) => (Math.abs(prev - nextYaw) >= 2 ? nextYaw : prev));
          setPitch((prev) => (Math.abs(prev - nextPitch) >= 2 ? nextPitch : prev));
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
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
      onPanResponderMove: (_, g) => {
        setYaw(Math.max(-32, Math.min(32, Math.round(g.dx * 0.25))));
        setPitch(Math.max(-16, Math.min(16, Math.round(g.dy * 0.2))));
      },
      onPanResponderRelease: (_, g) => {
        // Swipe up -> ascend to next focus block
        if (g.dy < -55 && Math.abs(g.dy) > Math.abs(g.dx)) {
          hapticTap('success');
        }
        setYaw(0);
        setPitch(0);
      },
    })
  ).current;

  const today = todayKey();
  const todaySessions = useMemo(
    () =>
      db.sessions
        .filter((s) => s.completed && todayKey(new Date(s.startTime)) === today)
        .slice(0, 5),
    [db.sessions, today]
  );

  const handleAscend = () => {
    hapticTap('success');
    const dt = new Date(nowMs);
    const day = dt.getDay();
    const nowMin = dt.getHours() * 60 + dt.getMinutes();
    const upcoming = db.timetableBlocks
      .filter((b) => b.day === day && (isTimeWithinWindow(b.startTime, b.endTime, dt) || parseHHMM(b.startTime) > nowMin))
      .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime))[0];
    if (upcoming) {
      const sM = Math.max(nowMin, parseHHMM(upcoming.startTime));
      const eM = parseHHMM(upcoming.endTime);
      const mins = Math.max(15, eM > sM ? eM - sM : 25);
      startFocusSession({ label: upcoming.title, mode: 'custom', focusMin: mins });
    } else {
      startFocusSession({ label: 'Summit Ascent', mode: 'pomodoro', focusMin: 25, breakMin: 5, cyclesTarget: 4 });
    }
    router.navigate('/(tabs)/focus');
  };

  // 3D wireframe mountain coordinates transformed by yaw, pitch, zoom
  const cx = 160;
  const baseY = 148;
  const peakX = cx + yaw * 0.9;
  const peakY = Math.round(32 + pitch * 0.7 - (zoom - 1) * 18);
  const leftX = Math.round(28 - (zoom - 1) * 24 + yaw * 0.35);
  const rightX = Math.round(292 + (zoom - 1) * 24 + yaw * 0.35);
  const ridgeX = cx + yaw * 0.55;
  const ridgeY = Math.round(86 + pitch * 0.5);

  // Base camp elevation from streak (0..30d)
  const baseCampLift = Math.min(28, db.streak.current * 2.5);
  const baseCampY = Math.round(baseY - 14 - baseCampLift);

  // Climber position along ridge toward summit
  const climberX = Math.round(leftX + (peakX - leftX) * (0.22 + climbProgress * 0.74));
  const climberY = Math.round(baseY - (baseY - peakY) * (0.22 + climbProgress * 0.74));

  const landslides = Math.min(4, Math.floor(stats.todayDeflected / 2));
  const skyTop = theme.isDark ? '#060609' : '#F4F4F8';
  const skyBot = theme.isDark ? '#121218' : '#E5E5EE';

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <PulseDot size={5.5} active={timer.isRunning || climbProgress > 0} color={theme.primary} />
          <IndexLabel index="3D" label="FOCUS MOUNTAIN" />
        </View>
        <View style={styles.zoomRow}>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setZoom((z) => Math.max(0.85, Math.round((z - 0.15) * 100) / 100));
            }}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <ZoomOut size={12} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setZoom((z) => Math.min(1.45, Math.round((z + 0.15) * 100) / 100));
            }}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <ZoomIn size={12} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* Interactive 3D Wireframe Mountain Viewport */}
      <View
        {...panResponder.panHandlers}
        style={[styles.canvasWrap, { borderColor: theme.border, backgroundColor: skyTop }]}
      >
        <Svg width="100%" height={164} viewBox="0 0 320 164">
          <Defs>
            <LinearGradient id="mtnSky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={skyTop} />
              <Stop offset="100%" stopColor={skyBot} />
            </LinearGradient>
            <LinearGradient id="mtnFace" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.34" />
              <Stop offset="100%" stopColor={theme.primary} stopOpacity="0.04" />
            </LinearGradient>
          </Defs>
          <Polygon points="0,0 320,0 320,164 0,164" fill="url(#mtnSky)" />

          {/* Perspective Horizon Grid */}
          {[112, 126, 140, 154].map((gy, idx) => (
            <Line
              key={gy}
              x1="0"
              y1={gy + pitch * (idx * 0.12)}
              x2="320"
              y2={gy + pitch * (idx * 0.12)}
              stroke={theme.border}
              strokeWidth={0.8}
              opacity={0.5}
            />
          ))}

          {/* Left Lit Facet */}
          <Polygon
            points={`${leftX},${baseY} ${peakX},${peakY} ${ridgeX},${ridgeY} ${cx - 18},${baseY}`}
            fill="url(#mtnFace)"
            stroke={theme.primary}
            strokeWidth={1.3}
          />

          {/* Right Shadow Facet */}
          <Polygon
            points={`${peakX},${peakY} ${rightX},${baseY} ${cx - 18},${baseY} ${ridgeX},${ridgeY}`}
            fill={theme.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(9,9,11,0.05)'}
            stroke={theme.borderStrong}
            strokeWidth={1.1}
          />

          {/* Altitude Contour Rings */}
          {[0.35, 0.65].map((t) => {
            const cy = Math.round(peakY + (baseY - peakY) * t);
            const lx = Math.round(peakX - (peakX - leftX) * t);
            const rx = Math.round(peakX + (rightX - peakX) * t);
            return (
              <Line
                key={t}
                x1={lx}
                y1={cy}
                x2={rx}
                y2={cy}
                stroke={theme.textMuted}
                strokeDasharray="3 4"
                strokeWidth={0.9}
                opacity={0.55}
              />
            );
          })}

          {/* Distraction Landslides (when apps are blocked today) */}
          {Array.from({ length: landslides }).map((_, i) => {
            const sx = cx + 26 + i * 22 + yaw * 0.4;
            return (
              <Path
                key={i}
                d={`M ${sx} 102 L ${sx + 8} 122 L ${sx + 2} 142`}
                stroke={theme.danger}
                strokeWidth={1.4}
                fill="none"
                opacity={0.75}
              />
            );
          })}

          {/* Base Camp Elevation Marker (Streak) */}
          <Line
            x1={leftX + 18}
            y1={baseCampY}
            x2={leftX + 54}
            y2={baseCampY}
            stroke={theme.emerald}
            strokeWidth={2}
          />

          {/* Live Climber Beacon */}
          <Circle cx={climberX} cy={climberY} r={8} fill={theme.primary} opacity={0.25} />
          <Circle cx={climberX} cy={climberY} r={4.2} fill={theme.primary} />

          {/* Interactive Summit Peak Dot */}
          <Circle
            cx={peakX}
            cy={peakY}
            r={3.5}
            fill={climbProgress >= 1 ? theme.emerald : theme.text}
          />
        </Svg>

        <Pressable
          accessibilityLabel="Toggle summit session replay"
          onPress={() => {
            hapticTap('light');
            setReplayOpen((v) => !v);
          }}
          style={{
            position: 'absolute',
            left: peakX - 16,
            top: peakY - 16,
            width: 32,
            height: 32,
            borderRadius: 16,
          }}
        />

        <View style={styles.hudOverlay}>
          <Text style={[styles.hudTag, { color: theme.textMuted }]}>
            ALT {Math.round(climbProgress * 4800)}M · CAMP {db.streak.current}D
          </Text>
          {landslides > 0 && (
            <Text style={[styles.hudTag, { color: theme.danger }]}>
              {landslides} LANDSLIDE{landslides > 1 ? 'S' : ''}
            </Text>
          )}
        </View>
      </View>

      {/* Action Strip */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={handleAscend}
          style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
        >
          <ArrowUp size={13} color={theme.primaryText} />
          <Text style={[styles.primaryTxt, { color: theme.primaryText }]}>
            Ascend Next Block
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            hapticTap('light');
            setReplayOpen((v) => !v);
          }}
          style={[styles.secBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Compass size={13} color={theme.text} />
          <Text style={[styles.secTxt, { color: theme.text }]}>Replay</Text>
        </Pressable>
        {Platform.OS === 'android' && (
          <Pressable
            onPress={() => {
              hapticTap('light');
              PeakNative.openLiveWallpaperPicker();
            }}
            style={[styles.secBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <Mountain size={13} color={theme.text} />
            <Text style={[styles.secTxt, { color: theme.text }]}>Wall</Text>
          </Pressable>
        )}
      </View>

      {/* Summit Session Replay Drawer */}
      {replayOpen && (
        <View style={[styles.replayBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <View style={styles.replayHead}>
            <Sparkles size={12} color={theme.primary} />
            <Text style={[styles.replayTitle, { color: theme.text }]}>
              TODAY’S ASCENT LOG ({todaySessions.length})
            </Text>
          </View>
          {todaySessions.length === 0 ? (
            <Text style={[styles.replayEmpty, { color: theme.textMuted }]}>
              No completed climbs yet today — tap Ascend to start your first leg.
            </Text>
          ) : (
            todaySessions.map((s) => (
              <View key={s.id} style={styles.replayRow}>
                <Text style={[styles.replayName, { color: theme.text }]} numberOfLines={1}>
                  {s.label}
                </Text>
                <Text style={[styles.replayDur, { color: theme.emerald }]}>
                  +{formatClock(s.elapsedSec)}
                </Text>
              </View>
            ))
          )}
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zoomRow: {
    flexDirection: 'row',
    gap: 6,
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasWrap: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  hudOverlay: {
    position: 'absolute',
    top: 8,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hudTag: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  actionRow: {
    flexDirection: 'row',
    gap: 7,
  },
  primaryBtn: {
    flex: 1.5,
    height: 36,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
  },
  primaryTxt: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  secBtn: {
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
  },
  secTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  replayBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  replayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  replayTitle: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  replayEmpty: {
    fontSize: 11,
    fontWeight: '600',
  },
  replayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  replayName: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
  },
  replayDur: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
});
