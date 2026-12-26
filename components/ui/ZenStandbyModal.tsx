import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Check, Headphones, Lock, Pause, Play, RotateCw, X } from 'lucide-react-native';
import { useFocusStats, useNowMs, usePeak, usePeakTimer } from '@/context/PeakContext';
import { PeakNative } from '@/modules/peak-blocker/src';
import { formatClock, formatClockTime, formatRemainingMs, isTimeWithinWindow, parseHHMM, todayKey } from '@/utils/time';

interface ZenStandbyModalProps {
  visible: boolean;
  onClose: () => void;
}

const SOUND_CYCLE = ['off', 'lofi', 'piano', 'ambient'] as const;
const TICKS_60 = Array.from({ length: 60 }, (_, i) => i);

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const clampedEnd = Math.min(359.9, Math.max(startAngle + 0.5, endAngle));
  const start = polar(cx, cy, r, clampedEnd);
  const end = polar(cx, cy, r, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

export const ZenStandbyModal: React.FC<ZenStandbyModalProps> = React.memo(
  function ZenStandbyModal({ visible, onClose }) {
    if (!visible) return null;
    return <ZenStandbyModalContent visible={visible} onClose={onClose} />;
  }
);

const ZenStandbyModalContent: React.FC<ZenStandbyModalProps> = React.memo(
  function ZenStandbyModalContent({ visible, onClose }) {
    const nowMs = useNowMs();
    const timer = usePeakTimer();
    const {
      theme,
      db,
      isTimerLocked,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
      toggleTask,
      toggleTimetableBlockDone,
      soundPreset,
      setSoundPreset,
      hapticTap,
    } = usePeak();
    const stats = useFocusStats();
    const { width: winW, height: winH } = useWindowDimensions();

    const nowMinBucket = Math.floor(nowMs / 60_000);
    const [shiftOffset, setShiftOffset] = useState({ x: 0, y: 0 });
    const [lockNotice, setLockNotice] = useState(false);
    const [dialFace, setDialFace] = useState<'orbital' | 'flip'>('orbital');
    const [manualLandscape, setManualLandscape] = useState(false);
    const [dismissedCheckInKey, setDismissedCheckInKey] = useState<string | null>(null);
    const lastChimedCheckInRef = useRef<string | null>(null);
    const [liveSec, setLiveSec] = useState(() => new Date().getSeconds());
    const [secSnap] = useState(() => new Animated.Value(1));

    useEffect(() => {
      if (!visible || dialFace !== 'flip') return;
      secSnap.setValue(0.88);
      Animated.timing(secSnap, {
        toValue: 1,
        duration: 120,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }, [visible, dialFace, liveSec, secSnap]);

    const isLandscape = winW > winH || manualLandscape;
    const dialSize = isLandscape ? Math.min(winH - 72, 248) : Math.min(winW - 56, 286);
    const cx = dialSize / 2;
    const cy = dialSize / 2;
    const outerR = dialSize * 0.455;
    const midR = dialSize * 0.375;
    const innerR = dialSize * 0.295;

    useEffect(() => {
      if (!visible) return;
      const idx = nowMinBucket % 4;
      const offsets = [
        { x: 0, y: 0 },
        { x: 2, y: 2 },
        { x: -2, y: 2 },
        { x: -2, y: -2 },
      ];
      setShiftOffset(offsets[idx]);
    }, [visible, nowMinBucket]);

    useEffect(() => {
      if (!visible) return;
      setLiveSec(new Date().getSeconds());
      const id = setInterval(() => setLiveSec(new Date().getSeconds()), 1000);
      return () => clearInterval(id);
    }, [visible]);

    // Unlock Android sensor rotation & keep screen awake while Zen Mode is active
    useEffect(() => {
      if (!visible || Platform.OS === 'web') return;
      StatusBar.setHidden(true, 'fade');
      PeakNative.setZenOrientation('sensor');
      let active = true;
      import('expo-keep-awake')
        .then((m) => {
          if (active) m.activateKeepAwakeAsync('zen_standby').catch(() => {});
        })
        .catch(() => {});
      return () => {
        active = false;
        StatusBar.setHidden(false, 'fade');
        PeakNative.setZenOrientation('portrait');
        setManualLandscape(false);
        import('expo-keep-awake')
          .then((m) => m.deactivateKeepAwake('zen_standby'))
          .catch(() => {});
      };
    }, [visible]);

    const timeFormat = db.settings.timeFormat === '24h' ? '24h' : '12h';
    const clockInfo = useMemo(() => {
      if (!visible) {
        return {
          hStr: '12',
          mStr: '00',
          hmStr: '12:00',
          ampm: timeFormat === '24h' ? '24H' : 'AM',
          minutes: 0,
          hours12: 12,
          dateStr: '',
          activeBlock: undefined,
        };
      }
      const dt = new Date(nowMinBucket * 60_000);
      const rawH = dt.getHours();
      const minutes = dt.getMinutes();
      const hours12 = rawH % 12 === 0 ? 12 : rawH % 12;
      const displayHour = timeFormat === '24h' ? rawH : hours12;
      const hStr = String(displayHour).padStart(2, '0');
      const mStr = String(minutes).padStart(2, '0');
      const hmStr = `${timeFormat === '24h' ? hStr : hours12}:${mStr}`;
      const ampm = timeFormat === '24h' ? '24H' : rawH >= 12 ? 'PM' : 'AM';
      const dateStr = dt.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      const dow = dt.getDay();
      const activeBlock = db.timetableBlocks.find(
        (b) => b.day === dow && isTimeWithinWindow(b.startTime, b.endTime, dt)
      );
      return { hStr, mStr, hmStr, ampm, minutes, hours12, dateStr, activeBlock };
    }, [visible, nowMinBucket, db.timetableBlocks, timeFormat]);

    const isQuickBlockActive =
      !!db.settings.quickBlockActive &&
      !!db.settings.quickBlockUntil &&
      db.settings.quickBlockUntil > nowMs;

    const timerSource =
      timer.source ?? (timer.taskId ? 'task' : timer.timetableEndMs ? 'timetable' : 'manual');

    // Strict Zen lock applies ONLY to Task timers and Timetable timers/blocks —
    // never to Planner blocks, Custom Pomodoro, or normal standalone timers.
    const isTaskTimerLock = timer.isRunning && timerSource === 'task';
    const isTimetableTimerLock = timer.isRunning && timerSource === 'timetable';
    const isTimetableBlockLock =
      !!clockInfo.activeBlock &&
      !clockInfo.activeBlock.completedDates?.includes(todayKey()) &&
      (isQuickBlockActive || !!clockInfo.activeBlock.autoBlock || !!clockInfo.activeBlock.autoPomodoro);
    const isZenLocked = isTaskTimerLock || isTimetableTimerLock || isTimetableBlockLock;

    const checkInTarget = useMemo(() => {
      if (!visible) return null;
      if (timer.isRunning && timer.phase === 'focus' && timer.remainingSec > 0 && timer.remainingSec <= 60) {
        const key = timer.sessionId ?? (timer.taskId ? `task:${timer.taskId}` : `session:${timer.label}`);
        const kind: 'task' | 'timetable' | 'session' = timer.taskId
          ? 'task'
          : timer.timetableEndMs
          ? 'timetable'
          : 'session';
        return {
          key,
          title: timer.label,
          kind,
          remainingSec: timer.remainingSec,
        };
      }
      if (clockInfo.activeBlock && !clockInfo.activeBlock.completedDates?.includes(todayKey())) {
        const startMin = parseHHMM(clockInfo.activeBlock.startTime);
        const endMin = parseHHMM(clockInfo.activeBlock.endTime);
        const dtNow = new Date(nowMinBucket * 60_000 + liveSec * 1000);
        const nowSecOfDay = dtNow.getHours() * 3600 + dtNow.getMinutes() * 60 + dtNow.getSeconds();
        let endSecOfDay = endMin * 60;
        if (endMin <= startMin && nowSecOfDay >= startMin * 60) {
          endSecOfDay += 86_400;
        }
        const remSec = endSecOfDay - nowSecOfDay;
        if (remSec > 0 && remSec <= 60) {
          return {
            key: `tt:${clockInfo.activeBlock.id}:${clockInfo.activeBlock.endTime}`,
            title: clockInfo.activeBlock.title,
            kind: 'timetable' as const,
            remainingSec: remSec,
          };
        }
      }
      return null;
    }, [visible, timer.isRunning, timer.phase, timer.remainingSec, timer.sessionId, timer.taskId, timer.label, timer.timetableEndMs, clockInfo.activeBlock, nowMinBucket, liveSec]);

    const showCheckIn = !!checkInTarget && dismissedCheckInKey !== checkInTarget.key;

    useEffect(() => {
      if (!showCheckIn || !checkInTarget) return;
      if (lastChimedCheckInRef.current !== checkInTarget.key) {
        lastChimedCheckInRef.current = checkInTarget.key;
        hapticTap('warning');
      }
    }, [showCheckIn, checkInTarget, hapticTap]);

    useEffect(() => {
      if (!visible || !isZenLocked) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        hapticTap('warning');
        setLockNotice(true);
        return true;
      });
      return () => sub.remove();
    }, [visible, isZenLocked, hapticTap]);

    useEffect(() => {
      if (!lockNotice) return;
      const id = setTimeout(() => setLockNotice(false), 2200);
      return () => clearTimeout(id);
    }, [lockNotice]);

    const staticBezel = useMemo(
      () =>
        TICKS_60.map((tick) => {
          const isMajor = tick % 5 === 0;
          const p1 = polar(cx, cy, outerR, tick * 6);
          const p2 = polar(cx, cy, outerR - (isMajor ? 10 : 5), tick * 6);
          return (
            <Line
              key={tick}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isMajor ? theme.textSecondary : theme.borderStrong}
              strokeWidth={isMajor ? 1.6 : 1}
              strokeOpacity={isMajor ? 0.65 : 0.32}
            />
          );
        }),
      [cx, cy, outerR, theme.textSecondary, theme.borderStrong]
    );

    if (!visible) return null;

    const timerProgress =
      timer.isRunning && timer.totalSec > 0
        ? Math.max(0, Math.min(1, 1 - timer.remainingSec / timer.totalSec))
        : 0;

    // Precision Horology Angles (clean perimeter indicators, zero overlap with center digits)
    const secAngle = liveSec * 6;
    const goalMin = Math.max(1, db.settings.dailyGoalMinutes || 120);
    const goalProgress = Math.max(0, Math.min(1, stats.todayFocusMin / goalMin));
    const activeAngle = timer.isRunning
      ? timerProgress * 360
      : isQuickBlockActive
      ? 360
      : goalProgress * 360;

    const secOrb = polar(cx, cy, outerR - 5, secAngle);
    const secTickIn = polar(cx, cy, outerR - 13, secAngle);
    const activeOrb = polar(cx, cy, midR, activeAngle);

    const endsAtLabel = timer.isRunning
      ? formatClockTime(nowMs + timer.remainingSec * 1000, timeFormat)
      : isQuickBlockActive && db.settings.quickBlockUntil
      ? formatClockTime(db.settings.quickBlockUntil, timeFormat)
      : null;

    const sessionTitle = timer.isRunning
      ? timer.label
      : clockInfo.activeBlock
      ? clockInfo.activeBlock.title
      : isQuickBlockActive
      ? 'Quick Block'
      : `${stats.todayFocusMin}m focused today · ${db.streak.current}d streak`;

    const timerClockStr = timer.isRunning
      ? formatClock(timer.remainingSec)
      : isQuickBlockActive
      ? formatRemainingMs(db.settings.quickBlockUntil, nowMs)
      : '';

    const timerParts = timerClockStr ? timerClockStr.split(':') : [];
    const hasTimerHours = timerParts.length === 3;
    const flipLeft =
      timerParts.length >= 2 ? timerParts[0] : clockInfo.hStr;
    const flipRight =
      timerParts.length >= 2 ? timerParts[1] : clockInfo.mStr;
    const flipMiniSec = hasTimerHours
      ? timerParts[2]
      : !timer.isRunning && !isQuickBlockActive
      ? String(liveSec).padStart(2, '0')
      : null;

    const handleBlockedAttempt = () => {
      hapticTap('warning');
      setLockNotice(true);
    };

    const cycleSound = () => {
      hapticTap('light');
      const curIdx = SOUND_CYCLE.indexOf(soundPreset as (typeof SOUND_CYCLE)[number]);
      const next = SOUND_CYCLE[(curIdx + 1) % SOUND_CYCLE.length];
      setSoundPreset(next);
    };

    const toggleRotation = () => {
      hapticTap('light');
      const next = !isLandscape;
      setManualLandscape(next);
      PeakNative.setZenOrientation(next ? 'landscape' : 'portrait');
    };

    const handleConfirmComplete = () => {
      if (!checkInTarget) return;
      if (timer.taskId) {
        const linkedTask = db.tasks.find((t) => t.id === timer.taskId);
        if (linkedTask && !linkedTask.done) {
          toggleTask(timer.taskId);
        }
      }
      const today = todayKey();
      if (clockInfo.activeBlock && !clockInfo.activeBlock.completedDates?.includes(today)) {
        toggleTimetableBlockDone(clockInfo.activeBlock.id, today);
      }
      hapticTap('success');
      setDismissedCheckInKey(checkInTarget.key);
    };

    const checkInCard = showCheckIn && checkInTarget ? (
      <View style={[styles.checkInCard, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
        <Text style={[styles.checkInEyebrow, { color: theme.accent }]}>
          {checkInTarget.remainingSec}S LEFT · {checkInTarget.title.toUpperCase()}
        </Text>
        <Text style={[styles.checkInQ, { color: theme.text }]}>
          Did you complete this {checkInTarget.kind === 'timetable' ? 'block' : 'task'}?
        </Text>
        <View style={styles.checkInActions}>
          <Pressable
            onPress={handleConfirmComplete}
            style={[styles.checkInBtn, { backgroundColor: theme.primary, borderColor: theme.primary }]}
          >
            <Check size={12} color={theme.primaryText} />
            <Text style={[styles.checkInBtnTxt, { color: theme.primaryText }]}>Yes, Done</Text>
          </Pressable>
          {timer.isRunning && !timer.timetableEndMs && (
            <Pressable
              onPress={() => {
                hapticTap('light');
                extendFocusSession(5);
                setDismissedCheckInKey(checkInTarget.key);
              }}
              style={[styles.checkInBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong }]}
            >
              <Text style={[styles.checkInBtnTxt, { color: theme.text }]}>+5m</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => {
              hapticTap('light');
              setDismissedCheckInKey(checkInTarget.key);
            }}
            style={[styles.checkInBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          >
            <Text style={[styles.checkInBtnTxt, { color: theme.textSecondary }]}>Not Yet</Text>
          </Pressable>
        </View>
      </View>
    ) : null;

    const clockElement =
      dialFace === 'orbital' ? (
        <View style={[styles.dialWrap, { width: dialSize, height: dialSize }]}>
          <Svg width={dialSize} height={dialSize}>
            {/* Outer 60-Tick Precision Bezel */}
            {staticBezel}

            {/* Middle Progress Orbit Track (Session Progress or Daily Goal) */}
            <Circle
              cx={cx}
              cy={cy}
              r={midR}
              stroke={theme.surfaceAlt}
              strokeWidth={3}
              fill="none"
            />
            {activeAngle > 1 && (
              <Path
                d={describeArc(cx, cy, midR, 0, activeAngle)}
                stroke={theme.accent}
                strokeWidth={3.5}
                strokeLinecap="round"
                fill="none"
              />
            )}

            {/* Inner Dial Face & Subtle Chapter Ring */}
            <Circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill={theme.surface}
              stroke={theme.border}
              strokeWidth={1}
            />
            <Circle
              cx={cx}
              cy={cy}
              r={innerR - 6}
              fill="none"
              stroke={theme.border}
              strokeWidth={0.75}
              strokeOpacity={0.45}
            />

            {/* Perimeter Seconds Pointer & Progress Marker */}
            <Line
              x1={secTickIn.x}
              y1={secTickIn.y}
              x2={secOrb.x}
              y2={secOrb.y}
              stroke={theme.accent}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <Circle
              cx={secOrb.x}
              cy={secOrb.y}
              r={3.5}
              fill={theme.text}
              stroke={theme.bg}
              strokeWidth={1.5}
            />
            {activeAngle > 1 && (
              <Circle cx={activeOrb.x} cy={activeOrb.y} r={4} fill={theme.accent} />
            )}
          </Svg>

          {/* Hybrid Digital Readout */}
          <View style={styles.hubOverlay} pointerEvents="none">
            {timer.isRunning || isQuickBlockActive ? (
              <>
                <Text
                  style={[styles.hubCountdown, { color: theme.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {timerClockStr}
                </Text>
                <Text style={[styles.hubMeta, { color: theme.accent }]}>
                  {endsAtLabel ? `ENDS ${endsAtLabel.toUpperCase()}` : 'ACTIVE'}
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.hubHourMin, { color: theme.text }]}>
                  {clockInfo.hmStr}
                </Text>
                <Text style={[styles.hubMeta, { color: theme.accent }]}>
                  {clockInfo.ampm} · :{String(liveSec).padStart(2, '0')}
                </Text>
              </>
            )}
          </View>
        </View>
      ) : (
        /* Mechanical Split-Flap Horology Clock */
        <View style={styles.flipStage}>
          <View style={styles.flipRow}>
            <View
              style={[
                styles.flapTile,
                isLandscape && styles.flapTileWide,
                { backgroundColor: theme.surface, borderColor: theme.borderStrong },
              ]}
            >
              <View
                style={[
                  styles.flapUpperTint,
                  { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' },
                ]}
              />
              {!timer.isRunning && !isQuickBlockActive && (
                <Text style={[styles.flapCornerTag, { color: theme.accent }]}>{clockInfo.ampm}</Text>
              )}
              <Text style={[styles.flapDigits, isLandscape && styles.flapDigitsWide, { color: theme.text }]}>
                {flipLeft}
              </Text>
              <View style={[styles.flapHinge, { backgroundColor: theme.bg }]} />
              <View style={[styles.flapPin, styles.flapPinL, { backgroundColor: theme.borderStrong }]} />
              <View style={[styles.flapPin, styles.flapPinR, { backgroundColor: theme.borderStrong }]} />
            </View>

            <View style={styles.colonCol}>
              <View style={[styles.colonDot, { backgroundColor: theme.accent }]} />
              <View style={[styles.colonDot, { backgroundColor: theme.accent }]} />
            </View>

            <View
              style={[
                styles.flapTile,
                isLandscape && styles.flapTileWide,
                { backgroundColor: theme.surface, borderColor: theme.borderStrong },
              ]}
            >
              <View
                style={[
                  styles.flapUpperTint,
                  { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' },
                ]}
              />
              <Text style={[styles.flapDigits, isLandscape && styles.flapDigitsWide, { color: theme.text }]}>
                {flipRight}
              </Text>
              <View style={[styles.flapHinge, { backgroundColor: theme.bg }]} />
              <View style={[styles.flapPin, styles.flapPinL, { backgroundColor: theme.borderStrong }]} />
              <View style={[styles.flapPin, styles.flapPinR, { backgroundColor: theme.borderStrong }]} />
            </View>

            {flipMiniSec !== null && (
              <Animated.View
                style={[
                  styles.flapMiniTile,
                  isLandscape && styles.flapMiniWide,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.borderStrong,
                    transform: [{ scaleY: secSnap }],
                  },
                ]}
              >
                <Text style={[styles.flapMiniDigits, { color: theme.accent }]}>
                  {flipMiniSec}
                </Text>
                <View style={[styles.flapHinge, { backgroundColor: theme.bg }]} />
              </Animated.View>
            )}
          </View>

          {(timer.isRunning || isQuickBlockActive) && endsAtLabel && (
            <Text style={[styles.flipSub, { color: theme.accent }]}>
              ENDS {endsAtLabel.toUpperCase()}
            </Text>
          )}
        </View>
      );

    const controlsRow = (
      <View style={[styles.controls, isLandscape && styles.controlsLandscape]}>
        {timer.isRunning && !isTimerLocked && !isZenLocked && (
          <Pressable
            onPress={() => {
              hapticTap('light');
              if (timer.isPaused) resumeFocusSession();
              else pauseFocusSession();
            }}
            style={[styles.pillBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            {timer.isPaused ? (
              <Play size={14} color={theme.text} />
            ) : (
              <Pause size={14} color={theme.text} />
            )}
            <Text style={[styles.pillTxt, { color: theme.text }]}>
              {timer.isPaused ? 'RESUME' : 'PAUSE'}
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={cycleSound}
          style={[
            styles.pillBtn,
            {
              borderColor: soundPreset !== 'off' ? theme.accent : theme.border,
              backgroundColor: theme.surface,
            },
          ]}
        >
          <Headphones size={14} color={soundPreset !== 'off' ? theme.accent : theme.textSecondary} />
          <Text style={[styles.pillTxt, { color: soundPreset !== 'off' ? theme.accent : theme.textSecondary }]}>
            {soundPreset === 'off' ? 'SOUND OFF' : soundPreset.toUpperCase()}
          </Text>
        </Pressable>

        {isZenLocked ? (
          <Pressable
            onPress={handleBlockedAttempt}
            style={[styles.pillBtn, { borderColor: theme.borderStrong, backgroundColor: theme.surfaceAlt }]}
          >
            <Lock size={13} color={theme.accent} />
            <Text style={[styles.pillTxt, { color: theme.accent }]}>LOCKED</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              hapticTap('light');
              onClose();
            }}
            style={[styles.pillBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <X size={14} color={theme.textSecondary} />
            <Text style={[styles.pillTxt, { color: theme.textSecondary }]}>EXIT</Text>
          </Pressable>
        )}
      </View>
    );

    return (
      <Modal
        visible={visible}
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => {
          if (isZenLocked) {
            handleBlockedAttempt();
          } else {
            onClose();
          }
        }}
      >
        <StatusBar hidden={visible} />
        <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
          {/* Minimal Header */}
          <View style={styles.topBar}>
            <View style={styles.rowGap}>
              {isZenLocked && <Lock size={12} color={theme.accent} />}
              <Text style={[styles.topTitle, { color: isZenLocked ? theme.accent : theme.textMuted }]}>
                {isZenLocked
                  ? isTaskTimerLock
                    ? 'TASK LOCKED'
                    : 'TIMETABLE LOCKED'
                  : 'ZEN'}
              </Text>
            </View>
            <View style={styles.rowGap}>
              <Pressable
                onPress={toggleRotation}
                hitSlop={8}
                style={[styles.faceBtn, { borderColor: isLandscape ? theme.accent : theme.border }]}
                accessibilityLabel="Rotate screen"
              >
                <RotateCw size={12} color={isLandscape ? theme.accent : theme.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  setDialFace((f) => (f === 'orbital' ? 'flip' : 'orbital'));
                }}
                hitSlop={8}
                style={[styles.faceBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.faceTxt, { color: theme.textSecondary }]}>
                  {dialFace === 'orbital' ? 'SPLIT-FLAP' : 'DIAL'}
                </Text>
              </Pressable>
            </View>
          </View>

          {isLandscape ? (
            /* Wide Desk Stand Landscape Layout */
            <View
              style={[
                styles.landscapeBody,
                { transform: [{ translateX: shiftOffset.x }, { translateY: shiftOffset.y }] },
              ]}
            >
              <View style={styles.landscapeClockCol}>{clockElement}</View>
              <View style={styles.landscapeSideCol}>
                <View style={styles.landscapeCaption}>
                  <Text style={[styles.dateLine, { color: theme.textMuted }]}>
                    {clockInfo.dateStr.toUpperCase()}
                  </Text>
                  <Text style={[styles.sessionLine, { color: theme.text, textAlign: 'left' }]} numberOfLines={2}>
                    {sessionTitle}
                  </Text>
                </View>
                {lockNotice && (
                  <Text style={[styles.noticeTxt, { color: theme.accent }]}>
                    Locked until {isTaskTimerLock ? 'task' : 'timetable'} finishes
                  </Text>
                )}
                {checkInCard}
                {controlsRow}
              </View>
            </View>
          ) : (
            /* Portrait Layout */
            <>
              <View
                style={[
                  styles.centerStage,
                  { transform: [{ translateX: shiftOffset.x }, { translateY: shiftOffset.y }] },
                ]}
              >
                {clockElement}
                <View style={styles.captionWrap}>
                  <Text style={[styles.sessionLine, { color: theme.text }]} numberOfLines={1}>
                    {sessionTitle}
                  </Text>
                  <Text style={[styles.dateLine, { color: theme.textMuted }]}>
                    {clockInfo.dateStr.toUpperCase()}
                  </Text>
                </View>
                {lockNotice && (
                  <Text style={[styles.noticeTxt, { color: theme.accent }]}>
                    Locked until {isTaskTimerLock ? 'task' : 'timetable'} finishes
                  </Text>
                )}
                {checkInCard}
              </View>
              {controlsRow}
            </>
          )}
        </SafeAreaView>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topTitle: { fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  faceBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceTxt: { fontSize: 9.5, fontWeight: '800', letterSpacing: 1.0 },
  centerStage: {
    alignItems: 'center',
    width: '100%',
    gap: 18,
  },
  landscapeBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
  },
  landscapeClockCol: {
    flex: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  landscapeSideCol: {
    flex: 0.85,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 16,
  },
  landscapeCaption: {
    gap: 4,
  },
  dialWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubOverlay: {
    position: 'absolute',
    width: '56%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  hubHourMin: {
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -1.6,
    fontVariant: ['tabular-nums'],
  },
  hubCountdown: {
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
  },
  hubMeta: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.3,
    fontVariant: ['tabular-nums'],
  },
  flipStage: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  flipRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
  },
  flapTile: {
    width: 112,
    height: 126,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  flapTileWide: {
    width: 134,
    height: 148,
  },
  flapUpperTint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
  },
  flapCornerTag: {
    position: 'absolute',
    top: 8,
    left: 10,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  flapDigits: {
    fontSize: 64,
    fontWeight: '900',
    letterSpacing: -2.4,
    fontVariant: ['tabular-nums'],
  },
  flapDigitsWide: {
    fontSize: 76,
  },
  flapMiniTile: {
    width: 48,
    height: 54,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  flapMiniWide: {
    width: 56,
    height: 62,
  },
  flapMiniDigits: {
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  flapHinge: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 2,
    marginTop: -1,
    opacity: 0.85,
  },
  flapPin: {
    position: 'absolute',
    top: '50%',
    width: 4,
    height: 10,
    marginTop: -5,
    borderRadius: 1,
  },
  flapPinL: { left: 0 },
  flapPinR: { right: 0 },
  colonCol: { gap: 10, alignItems: 'center', alignSelf: 'center' },
  colonDot: { width: 6, height: 6, borderRadius: 3 },
  flipSub: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
  captionWrap: { alignItems: 'center', gap: 4 },
  sessionLine: { fontSize: 14, fontWeight: '700', letterSpacing: -0.2 },
  dateLine: { fontSize: 10, fontWeight: '700', letterSpacing: 1.6 },
  noticeTxt: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  controlsLandscape: {
    justifyContent: 'flex-start',
    flexWrap: 'wrap',
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillTxt: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  checkInCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 6,
    alignItems: 'center',
  },
  checkInEyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
    fontVariant: ['tabular-nums'],
  },
  checkInQ: {
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  checkInActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  checkInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
  },
  checkInBtnTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
