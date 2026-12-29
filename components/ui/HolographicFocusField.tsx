import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Activity, Maximize2, Minimize2, Pause, Play, Sparkles, Wind } from 'lucide-react-native';
import { usePeak, usePeakTimer } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { formatClock } from '@/utils/time';

interface ParticleSpec {
  id: number;
  angleRad: number;
  radius: number;
  size: number;
  depth: number;
}

const PARTICLES: ParticleSpec[] = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angleRad: (i / 10) * Math.PI * 2,
  radius: 56 + (i % 3) * 26,
  size: i % 3 === 0 ? 5 : i % 2 === 0 ? 3.5 : 2.5,
  depth: 0.6 + (i % 4) * 0.35,
}));

function HolographicParticle({
  p,
  tiltX,
  tiltY,
  breath,
  entropy,
  color,
  visibleCount,
}: {
  p: ParticleSpec;
  tiltX: SharedValue<number>;
  tiltY: SharedValue<number>;
  breath: SharedValue<number>;
  entropy: SharedValue<number>;
  color: string;
  visibleCount: number;
}) {
  const animStyle = useAnimatedStyle(() => {
    const active = p.id < visibleCount ? 1 : 0.18;
    const scatter = 1 + entropy.value * (0.75 + (p.id % 3) * 0.35);
    const r = p.radius * (0.92 + breath.value * 0.16) * scatter;
    const angle = p.angleRad + entropy.value * (p.id % 2 === 0 ? 0.55 : -0.55);
    const px = Math.cos(angle) * r + tiltX.value * 16 * p.depth;
    const py = Math.sin(angle) * r + tiltY.value * 16 * p.depth;
    return {
      opacity: active * (1 - entropy.value * 0.45),
      transform: [
        { translateX: px },
        { translateY: py },
        { scale: 1 - entropy.value * 0.35 + breath.value * 0.15 },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: p.size,
          height: p.size,
          borderRadius: p.size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

export const HolographicFocusField: React.FC = React.memo(function HolographicFocusField() {
  const timer = usePeakTimer();
  const {
    theme,
    isTimerLocked,
    pauseFocusSession,
    resumeFocusSession,
    hapticTap,
  } = usePeak();

  const [fullScreen, setFullScreen] = useState(false);
  const [breathMode, setBreathMode] = useState<'coherent' | 'box' | 'deep'>('coherent');
  const [hrBpm, setHrBpm] = useState(68);
  const [breathCue, setBreathCue] = useState<'INHALE' | 'EXHALE'>('INHALE');

  // 60fps Reanimated shared values (sensor → worklet uniform pipe)
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const breath = useSharedValue(0);
  const pulse = useSharedValue(0);
  const entropy = useSharedValue(0);

  const progress = timer.isRunning
    ? Math.max(0, Math.min(1, 1 - timer.remainingSec / Math.max(1, timer.totalSec)))
    : 0.25;
  const focusDepthPct = Math.round(
    timer.isRunning ? (timer.isPaused ? progress * 50 : 35 + progress * 65) : 25
  );
  const visibleParticles = Math.max(4, Math.round((focusDepthPct / 100) * PARTICLES.length));
  const isFieldActive = fullScreen || (timer.isRunning && !timer.isPaused);

  // Color temperature shifts with focus depth
  const fieldColor = useMemo(() => {
    if (timer.isPaused) return theme.danger;
    if (timer.phase === 'break') return theme.emerald;
    if (focusDepthPct >= 75) return theme.cyan;
    return theme.primary;
  }, [timer.isPaused, timer.phase, focusDepthPct, theme.danger, theme.emerald, theme.cyan, theme.primary]);

  // 1. Accelerometer / Tilt Sensor Fusion (active sessions / fullscreen only)
  useEffect(() => {
    if (Platform.OS === 'web' || !isFieldActive) {
      tiltX.value = 0;
      tiltY.value = 0;
      return;
    }
    let sub: { remove: () => void } | null = null;
    let mounted = true;
    const attach = () => {
      if (sub || !mounted) return;
      import('expo-sensors')
        .then((m) => {
          if (!mounted || sub || !m.Accelerometer) return;
          m.Accelerometer.setUpdateInterval(120);
          sub = m.Accelerometer.addListener((data) => {
            const clampedX = Math.max(-1, Math.min(1, data.x));
            const clampedY = Math.max(-1, Math.min(1, data.y));
            tiltX.value = withSpring(clampedX, { damping: 20, stiffness: 150 });
            tiltY.value = withSpring(clampedY, { damping: 20, stiffness: 150 });
          });
        })
        .catch(() => {});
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
  }, [isFieldActive, tiltX, tiltY]);

  // 2. Breathing Expansion / Contraction Worklet (active sessions / fullscreen only)
  useEffect(() => {
    if (!isFieldActive) {
      breath.value = 0;
      return;
    }
    const inhaleMs = breathMode === 'box' ? 4000 : breathMode === 'deep' ? 4000 : 5000;
    const exhaleMs = breathMode === 'box' ? 4000 : breathMode === 'deep' ? 7000 : 5000;
    breath.value = 0;
    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: inhaleMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: exhaleMs, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    let active = true;
    let phaseTimer: ReturnType<typeof setTimeout> | null = null;
    const runInhale = () => {
      if (!active) return;
      setBreathCue('INHALE');
      phaseTimer = setTimeout(() => {
        if (!active) return;
        setBreathCue('EXHALE');
        phaseTimer = setTimeout(runInhale, exhaleMs);
      }, inhaleMs);
    };
    runInhale();
    return () => {
      active = false;
      if (phaseTimer) clearTimeout(phaseTimer);
    };
  }, [isFieldActive, breathMode, breath]);

  // 3. Heart-Rate Pulse Glow Worklet (active sessions / fullscreen only)
  useEffect(() => {
    if (!isFieldActive) {
      pulse.value = 0;
      return;
    }
    const beatMs = Math.max(450, Math.round(60_000 / hrBpm));
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: Math.round(beatMs * 0.28), easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: Math.round(beatMs * 0.72), easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      false
    );
  }, [isFieldActive, hrBpm, pulse]);

  // 4. Focus Break → Entropy Collapse / Reassembly
  useEffect(() => {
    const broken = timer.isRunning && timer.isPaused;
    entropy.value = withSpring(broken ? 1 : 0, { damping: 14, stiffness: 110 });
  }, [timer.isRunning, timer.isPaused, entropy]);

  // Full-screen status bar management
  useEffect(() => {
    if (!fullScreen || Platform.OS === 'web') return;
    StatusBar.setHidden(true, 'fade');
    return () => {
      StatusBar.setHidden(false, 'fade');
    };
  }, [fullScreen]);

  const outerRingStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tiltX.value * 14 },
      { translateY: tiltY.value * 14 },
      { scale: 0.94 + breath.value * 0.14 + entropy.value * 0.16 },
    ],
    opacity: 0.35 - entropy.value * 0.2 + pulse.value * 0.12,
  }));

  const midRingStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tiltX.value * 8 },
      { translateY: tiltY.value * 8 },
      { scale: 0.9 + breath.value * 0.18 - entropy.value * 0.08 },
    ],
    opacity: 0.55 - entropy.value * 0.25 + pulse.value * 0.15,
  }));

  const coreStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tiltX.value * 4 },
      { translateY: tiltY.value * 4 },
      { scale: 0.92 + breath.value * 0.12 + pulse.value * 0.08 - entropy.value * 0.12 },
    ],
  }));

  const renderFieldCanvas = (large: boolean) => {
    const scale = large ? 1.32 : 1;
    const boxSize = large ? 300 : 220;
    const hubBg = large ? '#0B0B10' : theme.isDark ? '#0B0B10' : '#FFFFFF';
    const hubClockColor = large ? '#FAFAFA' : theme.text;
    const hubCueColor = large ? 'rgba(255,255,255,0.68)' : theme.textMuted;
    return (
      <View style={[styles.canvasBox, { width: '100%', height: boxSize }]}>
        <View style={{ width: boxSize, height: boxSize, transform: [{ scale }], alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={[
              styles.ringOuter,
              { borderColor: fieldColor },
              outerRingStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.ringMid,
              { borderColor: fieldColor, backgroundColor: `${fieldColor}14` },
              midRingStyle,
            ]}
          />
          {PARTICLES.map((p) => (
            <HolographicParticle
              key={p.id}
              p={p}
              tiltX={tiltX}
              tiltY={tiltY}
              breath={breath}
              entropy={entropy}
              color={fieldColor}
              visibleCount={visibleParticles}
            />
          ))}
          <Animated.View
            style={[
              styles.coreHub,
              {
                backgroundColor: hubBg,
                borderColor: fieldColor,
              },
              coreStyle,
            ]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.coreDepth, { color: fieldColor }]}>
              {timer.isPaused ? 'PAUSED' : `${focusDepthPct}% FOCUS`}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.coreClock, { color: hubClockColor }]}>
              {timer.isRunning ? formatClock(timer.remainingSec) : 'READY'}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.coreCue, { color: hubCueColor }]}>
              {breathCue} · PACER {hrBpm}
            </Text>
          </Animated.View>
        </View>
      </View>
    );
  };

  return (
    <>
      <Card flush style={{ padding: 14, gap: 10 }}>
        <DotGridBackdrop spacing={14} opacity={0.35} />
        <View style={styles.topRow}>
          <View style={styles.left}>
            <Sparkles size={13} color={fieldColor} />
            <IndexLabel index="ZEN" label="BREATHING FOCUS ORB" />
          </View>
          <Pressable
            onPress={() => {
              hapticTap('medium');
              setFullScreen(true);
            }}
            style={[styles.fsBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <Maximize2 size={11} color={theme.text} />
            <Text style={[styles.fsTxt, { color: theme.text }]}>IMMERSIVE</Text>
          </Pressable>
        </View>

        {renderFieldCanvas(false)}

        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setBreathMode((m) => (m === 'coherent' ? 'box' : m === 'box' ? 'deep' : 'coherent'));
            }}
            style={[styles.pillBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <Wind size={11} color={fieldColor} />
            <Text style={[styles.pillTxt, { color: theme.text }]}>
              {breathMode === 'coherent' ? '5s–5s CALM' : breathMode === 'box' ? '4s–4s BOX' : '4-7-8 DEEP'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticTap('light');
              setHrBpm((b) => (b >= 92 ? 60 : b + 8));
            }}
            style={[styles.pillBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <Activity size={11} color={fieldColor} />
            <Text style={[styles.pillTxt, { color: theme.text }]}>{hrBpm} BPM</Text>
          </Pressable>
        </View>
      </Card>

      <Modal
        visible={fullScreen}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setFullScreen(false)}
      >
        <View style={[styles.fsWrap, { backgroundColor: '#040407' }]}>
          <DotGridBackdrop spacing={16} opacity={0.45} />
          <View style={styles.fsTop}>
            <View style={styles.fsLabelRow}>
              <Text style={styles.fsIndexNum}>ZEN</Text>
              <Text style={styles.fsIndexSep}>/</Text>
              <Text style={styles.fsIndexTxt}>BREATHING FOCUS</Text>
            </View>
            <Pressable
              onPress={() => {
                hapticTap('light');
                setFullScreen(false);
              }}
              style={styles.exitBtn}
            >
              <Minimize2 size={14} color="#FFFFFF" />
              <Text style={styles.exitTxt}>EXIT</Text>
            </Pressable>
          </View>

          <View style={styles.fsCenter}>
            {renderFieldCanvas(true)}
            <Text style={styles.fsHint}>
              Tilt phone gently · {breathCue} with the ring
            </Text>
          </View>

          <View style={styles.fsBottom}>
            <View style={styles.fsControlsRow}>
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  setBreathMode((m) => (m === 'coherent' ? 'box' : m === 'box' ? 'deep' : 'coherent'));
                }}
                style={styles.fsControlPill}
              >
                <Wind size={12} color={fieldColor} />
                <Text style={styles.fsControlTxt}>
                  {breathMode === 'coherent' ? '5s–5s CALM' : breathMode === 'box' ? '4s–4s BOX' : '4-7-8 DEEP'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  setHrBpm((b) => (b >= 92 ? 60 : b + 8));
                }}
                style={styles.fsControlPill}
              >
                <Activity size={12} color={fieldColor} />
                <Text style={styles.fsControlTxt}>HR {hrBpm} BPM</Text>
              </Pressable>
            </View>
            {timer.isRunning && !isTimerLocked && (
              <Pressable
                onPress={() => {
                  hapticTap('medium');
                  if (timer.isPaused) resumeFocusSession();
                  else pauseFocusSession();
                }}
                style={[styles.fsActionBtn, { backgroundColor: fieldColor }]}
              >
                {timer.isPaused ? (
                  <Play size={15} color="#09090B" fill="#09090B" />
                ) : (
                  <Pause size={15} color="#09090B" fill="#09090B" />
                )}
                <Text style={styles.fsActionTxt}>
                  {timer.isPaused ? 'RESUME FOCUS' : 'PAUSE FOCUS'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </>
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
  fsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  fsTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  canvasBox: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ringOuter: {
    position: 'absolute',
    width: 192,
    height: 192,
    borderRadius: 96,
    borderWidth: 1.5,
  },
  ringMid: {
    position: 'absolute',
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 1.5,
  },
  coreHub: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  coreDepth: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  coreClock: {
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  coreCue: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
  },
  pillTxt: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  fsWrap: {
    flex: 1,
    paddingTop: 52,
    paddingBottom: 38,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  fsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  fsIndexNum: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: 'rgba(255,255,255,0.52)',
  },
  fsIndexSep: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.3)',
  },
  fsIndexTxt: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.3,
    color: 'rgba(255,255,255,0.78)',
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  exitTxt: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  fsCenter: {
    width: '100%',
    alignItems: 'center',
    gap: 24,
  },
  fsHint: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  fsBottom: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  fsControlsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    maxWidth: 320,
  },
  fsControlPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  fsControlTxt: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  fsActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 14,
  },
  fsActionTxt: {
    color: '#09090B',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
});
