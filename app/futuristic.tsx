import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Fingerprint,
  Lock,
  Moon,
  Mountain,
  Play,
  Rocket,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimer, useFocusStats } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { QuickCaptureModal } from '@/components/ui/QuickCaptureModal';
import { SectionHeader } from '@/components/ui/ToggleRow';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import {
  DotGridBackdrop,
  GlassAmbientBackdrop,
  IndexLabel,
  PulseDot,
  SegmentedMeter,
} from '@/components/ui/HudPrimitives';
import {
  DayOrbitRing,
  EnergyBarChart,
  LivingMountainSvg,
} from '@/components/ui/FuturisticVisuals';
import { PeakNative } from '@/modules/peak-blocker/src';
import { Radius, Spacing } from '@/constants/theme';
import {
  decodeStudySyncPacket,
  encodeStudySyncPacket,
  StudySyncPacket,
} from '@/utils/p2pStudySync';
import { formatClock, todayKey } from '@/utils/time';

type LabTab = 'sensors' | 'mind' | 'climb' | 'ritual';

const LANDMARKS = [
  { name: 'Eiffel Tower', meters: 330 },
  { name: 'Burj Khalifa', meters: 828 },
  { name: 'Mount Everest', meters: 8849 },
];

const HoldToUnlockCard = React.memo(function HoldToUnlockCard({
  holdTargetSec,
  onSelectTargetSec,
}: {
  holdTargetSec: number;
  onSelectTargetSec: (sec: number) => void;
}) {
  const { theme, hapticTap } = usePeak();
  const [holding, setHolding] = useState(false);
  const [holdElapsed, setHoldElapsed] = useState(0);
  const holdRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!holding) {
      if (holdRef.current) clearInterval(holdRef.current);
      return;
    }
    holdRef.current = setInterval(() => {
      setHoldElapsed((prev) => {
        const next = Number((prev + 0.1).toFixed(1));
        if (next >= holdTargetSec) {
          setHolding(false);
          hapticTap('success');
          Alert.alert('Hold Complete', `Held for ${holdTargetSec}s — mindful pause complete.`);
          return 0;
        }
        return next;
      });
    }, 100);
    return () => {
      if (holdRef.current) clearInterval(holdRef.current);
    };
  }, [holding, holdTargetSec, hapticTap]);

  return (
    <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
      <DotGridBackdrop spacing={14} opacity={0.7} />
      <IndexLabel index="09" label={`PRESS & HOLD ${holdTargetSec}S`} />
      <Pressable
        onPressIn={() => setHolding(true)}
        onPressOut={() => {
          setHolding(false);
          setHoldElapsed(0);
        }}
        style={[
          styles.holdPad,
          {
            backgroundColor: holding ? theme.primary : theme.surfaceAlt,
            borderColor: holding ? theme.primary : theme.borderStrong,
          },
        ]}
      >
        <Fingerprint size={34} color={holding ? theme.primaryText : theme.text} />
        <Text style={{ fontSize: 11, fontWeight: '900', letterSpacing: 1.0, marginTop: 6, color: holding ? theme.primaryText : theme.text }}>
          {holding ? `${(holdTargetSec - holdElapsed).toFixed(1)}S` : 'HOLD HERE'}
        </Text>
      </Pressable>
      <SegmentedMeter value={holdElapsed / holdTargetSec} segments={20} height={5} style={{ marginTop: 14 }} />
      <View style={{ flexDirection: 'row', gap: 6, width: '100%', marginTop: 12 }}>
        {[15, 30, 60, 120].map((sec) => {
          const active = holdTargetSec === sec;
          return (
            <Pressable
              key={sec}
              onPress={() => {
                hapticTap('light');
                onSelectTargetSec(sec);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surfaceAlt,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                {sec}S
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
});

const DeskModeModal = React.memo(function DeskModeModal({
  visible,
  currentTaskTitle,
  onClose,
}: {
  visible: boolean;
  currentTaskTitle: string | null;
  onClose: () => void;
}) {
  if (!visible) return null;
  return <DeskModeModalContent currentTaskTitle={currentTaskTitle} onClose={onClose} />;
});

const DeskModeModalContent = React.memo(function DeskModeModalContent({
  currentTaskTitle,
  onClose,
}: {
  currentTaskTitle: string | null;
  onClose: () => void;
}) {
  const timer = usePeakTimer();
  const { theme, startFocusSession } = usePeak();
  return (
    <Modal visible animationType="fade" transparent={false}>
      <SafeAreaView style={[styles.deskScreen, { backgroundColor: theme.bg }]}>
        <DotGridBackdrop spacing={18} opacity={0.6} />
        <Pressable onPress={onClose} style={styles.deskClose}>
          <X size={24} color={theme.textSecondary} />
        </Pressable>
        <IndexLabel index="DESK" label={timer.isRunning ? 'FOCUS LIVE' : 'STANDBY'} />
        <Text style={[styles.deskClock, { color: theme.text }]}>
          {timer.isRunning ? formatClock(timer.remainingSec) : '25:00'}
        </Text>
        <Text style={{ color: theme.textSecondary, fontSize: 15, fontWeight: '700', marginTop: 8 }}>
          {currentTaskTitle ?? 'Ready for deep focus'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 32, width: '100%', maxWidth: 300 }}>
          {!timer.isRunning ? (
            <Button
              title="Start 25m Focus"
              fullWidth
              onPress={() => startFocusSession({ label: currentTaskTitle ?? 'Desk Focus', mode: 'pomodoro', focusMin: 25, breakMin: 5, cyclesTarget: 4 })}
            />
          ) : (
            <View
              style={{
                flex: 1,
                height: 46,
                borderRadius: Radius.lg,
                borderWidth: 1,
                borderColor: theme.border,
                backgroundColor: theme.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.textSecondary, fontSize: 13, fontWeight: '700' }}>
                Timer Locked · Runs Until Complete
              </Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
});

const ShareStudyRoomButton = React.memo(function ShareStudyRoomButton({
  roomLabel,
  syncFocusMin,
}: {
  roomLabel: string;
  syncFocusMin: number;
}) {
  const timer = usePeakTimer();
  const { db, updateSettings, hapticTap } = usePeak();
  return (
    <Button
      title="Share Sync Invite (Offline)"
      variant="secondary"
      compact
      fullWidth
      style={{ marginTop: 8 }}
      onPress={async () => {
        const code =
          db.settings.focusRoomCode ||
          `PK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        const label = roomLabel.trim() || db.settings.focusRoomLabel || 'Study Room';
        if (!db.settings.focusRoomCode) {
          updateSettings({ focusRoomCode: code, focusRoomLabel: label });
        }
        const packet = encodeStudySyncPacket({
          roomCode: code,
          roomLabel: label,
          sender: db.settings.examTitle || db.settings.focusRoomLabel || 'Friend',
          focusMinutes: timer.isRunning
            ? Math.max(5, Math.round(timer.totalSec / 60))
            : syncFocusMin,
          streakDays: db.streak.current,
          isRunning: timer.isRunning,
        });
        try {
          await Share.share({
            message: `Join my Peak offline study room "${label}" (${code}):\n${packet}`,
          });
          hapticTap('success');
        } catch {
          Alert.alert('Study Code Ready', packet);
        }
      }}
    />
  );
});

export default function FuturisticLabScreen() {
  const router = useRouter();
  const {
    theme,
    db,
    env,
    updateSettings,
    addFlashcard,
    reviewFlashcard,
    deleteFlashcard,
    addTimeCapsule,
    unlockTimeCapsule,
    deleteTimeCapsule,
    addSummitGoal,
    toggleSummitCamp,
    deleteSummitGoal,
    addLaunchpad,
    runLaunchpad,
    deleteLaunchpad,
    addNfcStation,
    deleteNfcStation,
    rateSessionEnergy,
    saveShutdownRitual,
    autoScheduleTimeBlocks,
    incrementScrollEvents,
    startTwoMinuteFocus,
    startFocusSession,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  const [tab, setTab] = useState<LabTab>('sensors');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [deskOpen, setDeskOpen] = useState(false);

  // Book Key scanner
  const [scanningBook, setScanningBook] = useState(false);
  const [CameraComp, setCameraComp] = useState<React.ComponentType<{
    style?: object;
    barcodeScannerSettings?: { barcodeTypes: string[] };
    onBarcodeScanned?: (event: { data: string }) => void;
  }> | null>(null);

  // Flashcards
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [flippedCardId, setFlippedCardId] = useState<string | null>(null);

  // Time Capsule
  const [capTitle, setCapTitle] = useState('');
  const [capMsg, setCapMsg] = useState('');
  const [capHours, setCapHours] = useState('5');

  // Summit Goals
  const [sumTitle, setSumTitle] = useState('');
  const [sumCamps, setSumCamps] = useState('Outline, Draft, Review, Publish');

  // Launchpad & NFC Stations
  const [lpTitle, setLpTitle] = useState('');
  const [lpMin, setLpMin] = useState('45');
  const [lpUrl, setLpUrl] = useState('');
  const [nfcName, setNfcName] = useState('');
  const [nfcZone, setNfcZone] = useState<'desk' | 'gym' | 'bedside'>('desk');

  // Shutdown Ritual
  const [top1, setTop1] = useState('');
  const [top2, setTop2] = useState('');
  const [top3, setTop3] = useState('');

  // Focus Room & BLE Nearby + Offline P2P Sync
  const [roomLabel, setRoomLabel] = useState(db.settings.focusRoomLabel ?? '');
  const [bleActive, setBleActive] = useState(false);
  const [blePeers, setBlePeers] = useState<{ code: string; lastSeenMs: number }[]>([]);
  const [syncInput, setSyncInput] = useState('');
  const [syncedPeers, setSyncedPeers] = useState<StudySyncPacket[]>([]);
  const [syncFocusMin, setSyncFocusMin] = useState(45);

  useEffect(() => {
    if (!bleActive) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const poll = () => setBlePeers(PeakNative.getNearbyFocusPeers());
    const start = () => {
      if (id) return;
      poll();
      id = setInterval(poll, 3000);
    };
    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') start();
      else stop();
    });
    return () => {
      stop();
      sub.remove();
      PeakNative.stopBleFocusRoom();
    };
  }, [bleActive]);

  // Hold to Unlock live interaction
  const holdTargetSec = db.settings.holdToUnlockSec || 60;
  // Removed root 10Hz holdElapsed state; now isolated in HoldToUnlockCard

  const handleScanBookBarcode = async () => {
    try {
      const Cam = await import('expo-camera');
      const perms = await Cam.Camera.requestCameraPermissionsAsync();
      if (perms.status !== 'granted') {
        Alert.alert('Camera Needed', 'Allow camera permission to scan a textbook barcode.');
        return;
      }
      setCameraComp(() => Cam.CameraView as never);
      setScanningBook(true);
    } catch {
      Alert.alert('Camera Unavailable', 'Barcode scanning requires a device with a camera.');
    }
  };

  const handleBookScanned = ({ data }: { data: string }) => {
    setScanningBook(false);
    const code = data.trim();
    if (!db.settings.bookKeyBarcode) {
      updateSettings({ bookKeyBarcode: code });
      hapticTap('success');
      Alert.alert('Textbook Bound', `Saved barcode ${code}. Scan again to start a 45m study session.`);
      return;
    }
    if (code === db.settings.bookKeyBarcode) {
      startFocusSession({ label: 'Textbook Study', mode: 'pomodoro', focusMin: 45, breakMin: 5, cyclesTarget: 2 });
      hapticTap('success');
      router.push('/(tabs)/focus');
    } else {
      Alert.alert('Different Barcode', `Expected ${db.settings.bookKeyBarcode}, scanned ${code}.`);
    }
  };

  // Real 24h Day Orbit arrays from today's SQLite sessions & block events
  const nowMinBucket = useNowMinBucket();
  const nowDtFromBucket = new Date(nowMinBucket * 60_000);
  const today = todayKey(nowDtFromBucket);
  const currentHour = nowDtFromBucket.getHours();
  const { focusHours, blockHours } = useMemo(() => {
    const f = Array(24).fill(false);
    const b = Array(24).fill(false);
    for (const s of db.sessions) {
      const dt = new Date(s.startTime);
      if (todayKey(dt) === today) {
        f[dt.getHours()] = true;
      }
    }
    for (const e of db.blockEvents) {
      const dt = new Date(e.timestamp);
      if (todayKey(dt) === today) {
        b[dt.getHours()] = true;
      }
    }
    return { focusHours: f, blockHours: b };
  }, [db.sessions, db.blockEvents, today]);

  const dueCards = useMemo(
    () => db.flashcards.filter((c) => c.nextReviewDate <= today),
    [db.flashcards, today]
  );
  const totalFocusHours = stats.totalFocusMin / 60;
  const mountainProgress = Math.min(1, totalFocusHours / 10);
  const currentLandmark =
    LANDMARKS.find((l) => stats.scrollAltitudeMeters < l.meters) ?? LANDMARKS[LANDMARKS.length - 1];
  const currentTask = useMemo(() => db.tasks.find((t) => !t.done) ?? null, [db.tasks]);

  // Time Estimate Trainer summary from completed tasks with estimates
  const completedWithEst = useMemo(
    () => db.tasks.filter((t) => t.done && t.estimatedMinutes > 0),
    [db.tasks]
  );
  const avgEstMin =
    completedWithEst.length > 0
      ? Math.round(completedWithEst.reduce((a, t) => a + t.estimatedMinutes, 0) / completedWithEst.length)
      : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image
              source={require('../assets/images/icon.png')}
              style={{ width: 32, height: 32, borderRadius: 9 }}
            />
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <PulseDot size={5} color={theme.text} />
                <IndexLabel index="LABS" label="FOCUS TOOLS" />
              </View>
              <Text style={[styles.title, { color: theme.text }]}>PEAK LABS</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => {
                hapticTap('light');
                setCaptureOpen(true);
              }}
              style={{
                paddingHorizontal: 10,
                height: 40,
                borderRadius: 14,
                backgroundColor: theme.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText, letterSpacing: 0.6 }}>
                + CAPTURE
              </Text>
            </Pressable>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
              style={[styles.closeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <X size={18} color={theme.text} />
            </Pressable>
          </View>
        </View>

        <BentoPageHero
          index="LABS"
          eyebrow="FOCUS TOOLS"
          pillText={`${[
            db.settings.walkGuardEnabled,
            db.settings.bedGuardEnabled,
            db.settings.sunriseGateEnabled,
            db.settings.gestureStartEnabled,
          ].filter(Boolean).length}/4 GUARDS`}
          headline={`${Math.round(totalFocusHours * 885)}M`}
          subtitle="Mountain elevation climbed with focus"
          progress={mountainProgress}
          stats={[
            { label: 'CARDS', value: String(dueCards.length) },
            { label: 'SCROLL', value: `${Math.round(stats.scrollAltitudeMeters)}M` },
            { label: 'CAPSULES', value: String(db.timeCapsules.filter((c) => !c.unlockedAt).length) },
            { label: 'SUMMITS', value: String(db.summitGoals.length) },
          ]}
        />
        <View style={{ height: 10 }} />

        {/* Flush Ruled Sub-Tabs */}
        <View style={[styles.ruledSeg, { borderColor: theme.border, backgroundColor: theme.border }]}>
          {[
            { id: 'sensors' as const, label: 'SENSORS' },
            { id: 'mind' as const, label: `MIND · ${dueCards.length}` },
            { id: 'climb' as const, label: 'CLIMB' },
            { id: 'ritual' as const, label: 'RITUAL' },
          ].map((s) => {
            const active = tab === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => {
                  hapticTap('light');
                  setTab(s.id);
                }}
                style={[
                  styles.segItem,
                  { backgroundColor: active ? theme.primary : theme.surface },
                ]}
              >
                <Text style={[styles.segTxt, { color: active ? theme.primaryText : theme.textSecondary }]}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* TAB 1 — SENSORS & HARDWARE */}
        {tab === 'sensors' && (
          <>
            {/* Danger Hour Shield Live Banner */}
            <Card
              inverted={!!stats.dangerHourWarning}
              style={{ marginTop: 10, paddingVertical: 14 }}
            >
              <DotGridBackdrop inverted={!!stats.dangerHourWarning} spacing={14} opacity={0.7} />
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <IndexLabel
                    index="11"
                    label={stats.dangerHourWarning ? 'HIGH RISK HOUR' : 'PEAK RISK HOUR'}
                    inverted={!!stats.dangerHourWarning}
                  />
                  <Text
                    style={{
                      color: stats.dangerHourWarning ? theme.primaryText : theme.text,
                      fontSize: 15,
                      fontWeight: '900',
                      marginTop: 4,
                    }}
                  >
                    {stats.dangerHourWarning
                      ? `Slip risk around ${stats.dangerHourWarning.hour % 12 || 12} ${stats.dangerHourWarning.hour >= 12 ? 'PM' : 'AM'} (${stats.dangerHourWarning.count}x)`
                      : stats.peakTriggerHour !== null
                      ? `Peak slip hour: ${stats.peakTriggerHour % 12 || 12} ${stats.peakTriggerHour >= 12 ? 'PM' : 'AM'}`
                      : 'Learning your schedule'}
                  </Text>
                </View>
                <ShieldAlert
                  size={20}
                  color={stats.dangerHourWarning ? theme.primaryText : theme.textMuted}
                />
              </View>
            </Card>

            {/* 2×2 Ruled Sensor Guards Housing */}
            <SectionHeader title="Phone Sensors" />
            <Card flush style={{ marginBottom: 8, flexDirection: 'row', alignItems: 'stretch' }}>
              <View style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 14 }}>
                <IndexLabel index="01" label="MOTION" />
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '900', marginTop: 2 }}>
                  {db.settings.walkGuardEnabled ? (env.isWalking ? 'WALKING' : 'STILL') : 'OFF'}
                </Text>
              </View>
              <View style={{ width: 1, backgroundColor: theme.border, marginVertical: 10 }} />
              <View style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 14 }}>
                <IndexLabel index="02" label="LIGHT" />
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '900', marginTop: 2, fontVariant: ['tabular-nums'] }}>
                  {env.ambientLux !== null ? `${env.ambientLux} LUX` : db.settings.bedGuardEnabled || db.settings.sunriseGateEnabled ? 'READING...' : 'OFF'}
                </Text>
              </View>
            </Card>
            <BentoHousing style={{ marginTop: 8 }}>
              {[
                [
                  {
                    idx: '01',
                    title: 'Walk Guard',
                    sub: 'Block scroll while walking',
                    active: db.settings.walkGuardEnabled,
                    toggle: () => updateSettings({ walkGuardEnabled: !db.settings.walkGuardEnabled }),
                  },
                  {
                    idx: '02',
                    title: 'Bed Guard',
                    sub: 'Lock lying in the dark',
                    active: db.settings.bedGuardEnabled,
                    toggle: () => updateSettings({ bedGuardEnabled: !db.settings.bedGuardEnabled }),
                  },
                ],
                [
                  {
                    idx: '03',
                    title: 'Sunrise Gate',
                    sub: 'Wait for bright daylight',
                    active: db.settings.sunriseGateEnabled,
                    toggle: () => updateSettings({ sunriseGateEnabled: !db.settings.sunriseGateEnabled }),
                  },
                  {
                    idx: '12',
                    title: 'Gesture Start',
                    sub: 'Flip twice to focus',
                    active: db.settings.gestureStartEnabled,
                    toggle: () => updateSettings({ gestureStartEnabled: !db.settings.gestureStartEnabled }),
                  },
                ],
              ].map((pair, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {pair.map((tile) => (
                    <BentoCell
                      key={tile.idx}
                      inverted={tile.active}
                      onPress={() => {
                        hapticTap('light');
                        tile.toggle();
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <IndexLabel index={tile.idx} label={tile.active ? 'ON' : 'OFF'} inverted={tile.active} />
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: tile.active ? theme.primaryText : theme.borderStrong,
                          }}
                        />
                      </View>
                      <Text style={[styles.cellTitle, { color: tile.active ? theme.primaryText : theme.text }]}>
                        {tile.title}
                      </Text>
                      <Text
                        style={[
                          styles.cellSub,
                          { color: tile.active ? theme.primaryText : theme.textMuted, opacity: tile.active ? 0.68 : 1 },
                        ]}
                      >
                        {tile.sub}
                      </Text>
                    </BentoCell>
                  ))}
                </View>
              ))}
            </BentoHousing>

            {/* Scroll Altitude */}
            <SectionHeader title="Scroll Altitude" />
            <Card>
              <DotGridBackdrop spacing={14} opacity={0.5} />
              <View style={styles.rowBetween}>
                <View>
                  <IndexLabel index="05" label="DISTANCE SCROLLED" />
                  <Text style={{ color: theme.text, fontSize: 32, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                    {stats.scrollAltitudeMeters}M
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                    {Math.round((stats.scrollAltitudeMeters / currentLandmark.meters) * 100)}% of {currentLandmark.name} ({currentLandmark.meters}m)
                  </Text>
                </View>
                <Button
                  title="Log 10 Swipes"
                  compact
                  variant="secondary"
                  onPress={() => {
                    incrementScrollEvents(10);
                    hapticTap('light');
                  }}
                />
              </View>
              <SegmentedMeter
                value={Math.min(1, stats.scrollAltitudeMeters / currentLandmark.meters)}
                segments={18}
                height={5}
                style={{ marginTop: 12 }}
              />
            </Card>

            {/* Book Key + Desk Mode */}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Card style={{ flex: 1, padding: 14, justifyContent: 'space-between' }}>
                <View style={styles.rowBetween}>
                  <IndexLabel index="08" label="BOOK KEY" />
                  <BookOpen size={14} color={theme.text} />
                </View>
                <Text style={[styles.cellTitle, { color: theme.text, marginTop: 10 }]}>
                  {db.settings.bookKeyBarcode ? 'Bound' : 'Unbound'}
                </Text>
                <Text style={[styles.cellSub, { color: theme.textMuted }]}>
                  {db.settings.bookKeyBarcode ?? 'Scan textbook barcode'}
                </Text>
                <Button
                  title={db.settings.bookKeyBarcode ? 'Scan to Study' : 'Bind Book'}
                  compact
                  fullWidth
                  style={{ marginTop: 10 }}
                  onPress={handleScanBookBarcode}
                />
              </Card>

              <Card
                inverted={db.settings.deskModeEnabled}
                style={{ flex: 1, padding: 14, justifyContent: 'space-between' }}
              >
                <View style={styles.rowBetween}>
                  <IndexLabel index="16" label="DESK" inverted={db.settings.deskModeEnabled} />
                  <Clock size={14} color={db.settings.deskModeEnabled ? theme.primaryText : theme.text} />
                </View>
                <Text style={[styles.cellTitle, { color: db.settings.deskModeEnabled ? theme.primaryText : theme.text, marginTop: 10 }]}>
                  Desk Mode
                </Text>
                <Text
                  style={[
                    styles.cellSub,
                    { color: db.settings.deskModeEnabled ? theme.primaryText : theme.textMuted, opacity: db.settings.deskModeEnabled ? 0.68 : 1 },
                  ]}
                >
                  Big bedside/desk timer
                </Text>
                <Button
                  title="Open Desk"
                  compact
                  variant={db.settings.deskModeEnabled ? 'secondary' : 'primary'}
                  fullWidth
                  style={{ marginTop: 10 }}
                  onPress={() => setDeskOpen(true)}
                />
              </Card>
            </View>

            {scanningBook && CameraComp && (
              <Card flush style={{ height: 220, marginTop: 8, backgroundColor: '#000' }}>
                <CameraComp
                  style={StyleSheet.absoluteFill}
                  barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'qr'] }}
                  onBarcodeScanned={handleBookScanned}
                />
                <Button
                  title="Cancel Scan"
                  compact
                  variant="danger"
                  onPress={() => setScanningBook(false)}
                  style={{ position: 'absolute', bottom: 12, alignSelf: 'center' }}
                />
              </Card>
            )}

            {/* NFC Stations */}
            <SectionHeader title="NFC Stations (Desk / Gym / Bedside)" />
            <Card>
              <View style={styles.inlineRow}>
                <TextInput
                  value={nfcName}
                  onChangeText={setNfcName}
                  placeholder="Station name (e.g. Study Desk)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!nfcName.trim()) return;
                    const scannedTag = PeakNative.readLastNfcTag();
                    addNfcStation({
                      name: nfcName.trim(),
                      zone: nfcZone,
                      tagId: scannedTag || `PEAK-${nfcZone.toUpperCase()}-${Date.now().toString(36).slice(-4)}`,
                      profileId: db.settings.activeProfileId,
                      focusMin: nfcZone === 'desk' ? 45 : 25,
                    });
                    setNfcName('');
                    if (scannedTag) {
                      Alert.alert('NFC Station Bound', `Bound real tag UID ${scannedTag} to ${nfcName.trim()}.`);
                    }
                  }}
                />
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                {(['desk', 'gym', 'bedside'] as const).map((z) => (
                  <Pressable
                    key={z}
                    onPress={() => setNfcZone(z)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: nfcZone === z ? theme.primary : theme.surfaceAlt,
                        borderColor: nfcZone === z ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: nfcZone === z ? theme.primaryText : theme.textSecondary }}>
                      {z.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {db.nfcStations.map((st) => (
                <View key={st.id} style={[styles.itemRow, { borderTopColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{st.name}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                      {st.zone.toUpperCase()} · {st.tagId} · {st.focusMin}m
                    </Text>
                  </View>
                  <Pressable onPress={() => deleteNfcStation(st.id)}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
              <Button
                title="Read Last NFC Tag"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={() => {
                  const tag = PeakNative.readLastNfcTag();
                  if (!tag) {
                    Alert.alert('No NFC Tag Yet', 'Tap an NFC tag against your phone while Peak is open.');
                    return;
                  }
                  const matched = db.nfcStations.find((s) => s.tagId === tag);
                  if (matched) {
                    if (matched.profileId) updateSettings({ activeProfileId: matched.profileId });
                    startFocusSession({ label: matched.name, mode: 'custom', focusMin: matched.focusMin });
                    router.push('/(tabs)/focus');
                  } else {
                    Alert.alert('Tag Read', `Hardware Tag ID: ${tag}`);
                  }
                }}
              />
            </Card>
          </>
        )}

        {/* TAB 2 — MIND (HOLD, FLASHCARDS, TIME CAPSULE) */}
        {tab === 'mind' && (
          <>
            {/* Hold to Unlock (60s) */}
            <SectionHeader title="Hold to Unlock" />
            <HoldToUnlockCard
              holdTargetSec={holdTargetSec}
              onSelectTargetSec={(sec) => updateSettings({ holdToUnlockSec: sec })}
            />

            {/* Flashcards & Spaced Revision */}
            <SectionHeader title={`Flashcards & Spaced Revision (${dueCards.length} Due)`} />
            <Card>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {[
                  { lbl: 'TOTAL', val: db.flashcards.length },
                  { lbl: 'DUE NOW', val: dueCards.length },
                  { lbl: 'MASTERED 7D+', val: db.flashcards.filter((c) => c.intervalDays >= 7).length },
                ].map((m) => (
                  <View
                    key={m.lbl}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceAlt,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 0.7, color: theme.textMuted }}>{m.lbl}</Text>
                    <Text style={{ fontSize: 14, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'], marginTop: 2 }}>{m.val}</Text>
                  </View>
                ))}
              </View>
              <TextInput
                value={fcFront}
                onChangeText={setFcFront}
                placeholder="Question / front..."
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={fcBack}
                  onChangeText={setFcBack}
                  placeholder="Answer / back..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!fcFront.trim() || !fcBack.trim()) return;
                    addFlashcard(fcFront, fcBack);
                    setFcFront('');
                    setFcBack('');
                  }}
                />
              </View>
              {dueCards.slice(0, 3).map((fc) => {
                const flipped = flippedCardId === fc.id;
                return (
                  <View key={fc.id} style={[styles.fcBox, { borderColor: theme.borderStrong, backgroundColor: theme.surfaceAlt }]}>
                    <Pressable onPress={() => setFlippedCardId(flipped ? null : fc.id)}>
                      <IndexLabel index={`${fc.intervalDays}D`} label={flipped ? 'ANSWER' : 'TAP TO FLIP'} />
                      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700', marginTop: 6 }}>
                        {flipped ? fc.back : fc.front}
                      </Text>
                    </Pressable>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <Button title="Again (1d)" variant="secondary" compact style={{ flex: 1 }} onPress={() => reviewFlashcard(fc.id, false)} />
                      <Button title="Got It" compact style={{ flex: 1 }} onPress={() => reviewFlashcard(fc.id, true)} />
                      <Pressable onPress={() => deleteFlashcard(fc.id)} style={{ justifyContent: 'center', paddingHorizontal: 6 }}>
                        <Trash2 size={14} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </Card>

            {/* Time Capsule */}
            <SectionHeader title="Time Capsule" />
            <Card>
              <TextInput
                value={capTitle}
                onChangeText={setCapTitle}
                placeholder="Capsule title (e.g. After Finals)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <TextInput
                value={capMsg}
                onChangeText={setCapMsg}
                placeholder="Message to your future self..."
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={capHours}
                  onChangeText={setCapHours}
                  keyboardType="number-pad"
                  placeholder="Hrs"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 76 }]}
                />
                <Button
                  title="Seal Capsule"
                  compact
                  style={{ flex: 1 }}
                  icon={<Lock size={13} color={theme.primaryText} />}
                  onPress={() => {
                    if (!capTitle.trim() || !capMsg.trim()) return;
                    addTimeCapsule(capTitle, capMsg, parseInt(capHours, 10) || 5);
                    setCapTitle('');
                    setCapMsg('');
                  }}
                />
              </View>
              {db.timeCapsules.map((c) => {
                const ready = totalFocusHours >= c.targetFocusHours;
                const pct = Math.min(1, totalFocusHours / Math.max(1, c.targetFocusHours));
                return (
                  <View key={c.id} style={[styles.itemRow, { borderTopColor: theme.border, flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{c.title}</Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                          {c.unlockedAt
                            ? `“${c.message}”`
                            : `Locked · ${totalFocusHours.toFixed(1)}h / ${c.targetFocusHours}h focus`}
                        </Text>
                      </View>
                      {!c.unlockedAt && ready && (
                        <Button title="Open" compact onPress={() => unlockTimeCapsule(c.id)} />
                      )}
                      <Pressable onPress={() => deleteTimeCapsule(c.id)} style={{ padding: 4 }}>
                        <Trash2 size={14} color={theme.textMuted} />
                      </Pressable>
                    </View>
                    {!c.unlockedAt && <SegmentedMeter value={pct} segments={12} height={4} />}
                  </View>
                );
              })}
            </Card>
          </>
        )}

        {/* TAB 3 — CLIMB (MOUNTAIN, SUMMIT GOALS, DAY ORBIT, ENERGY, ESTIMATES) */}
        {tab === 'climb' && (
          <>
            <SectionHeader title="Living Mountain" />
            <Card>
              <IndexLabel index="04" label="ALTITUDE PROGRESS" />
              <LivingMountainSvg
                progress={mountainProgress}
                elevationLabel={`${Math.round(totalFocusHours * 885)}M`}
                camps={4}
              />
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                {[
                  { name: 'BASE', hrs: 0 },
                  { name: 'RIDGE', hrs: 2.5 },
                  { name: 'ICE WALL', hrs: 5 },
                  { name: 'SUMMIT', hrs: 10 },
                ].map((stage) => {
                  const reached = totalFocusHours >= stage.hrs;
                  return (
                    <View
                      key={stage.name}
                      style={{
                        flex: 1,
                        paddingVertical: 6,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: reached ? theme.primary : theme.border,
                        backgroundColor: reached ? theme.primary : theme.surfaceAlt,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 7.5, fontWeight: '900', letterSpacing: 0.6, color: reached ? theme.primaryText : theme.textMuted }}>
                        {stage.name}
                      </Text>
                      <Text style={{ fontSize: 9, fontWeight: '800', color: reached ? theme.primaryText : theme.textSecondary, marginTop: 1 }}>
                        {stage.hrs}H
                      </Text>
                    </View>
                  );
                })}
              </View>
              <Button
                title="Set as Live Wallpaper"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={() => {
                  PeakNative.syncMountainProgress(mountainProgress);
                  const ok = PeakNative.openLiveWallpaperPicker();
                  if (!ok) {
                    Alert.alert('Android Wallpaper Picker', 'Open Peak on your Android device build to apply the Living Mountain live wallpaper.');
                  }
                }}
              />
            </Card>

            <SectionHeader title="Day Orbit (24 Hours)" />
            <Card style={{ alignItems: 'center' }}>
              <DayOrbitRing focusHours={focusHours} blockHours={blockHours} curHour={currentHour} />
            </Card>

            {/* Energy Map */}
            <SectionHeader title="Energy Map" />
            <Card>
              <View style={styles.rowBetween}>
                <IndexLabel index="18" label="BEST HOUR" />
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800' }}>
                  {stats.bestEnergyHour !== null
                    ? `${stats.bestEnergyHour % 12 || 12} ${stats.bestEnergyHour >= 12 ? 'PM' : 'AM'}`
                    : 'UNRATED'}
                </Text>
              </View>
              <EnergyBarChart data={stats.energyByHour} />
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                {[1, 2, 3, 4, 5].map((r) => (
                  <Pressable
                    key={r}
                    onPress={() => rateSessionEnergy(r, db.sessions[0]?.id ?? null)}
                    style={[styles.rateKey, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                  >
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800' }}>{r}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>

            {/* Time Estimate Trainer */}
            <Card style={{ marginTop: 8 }}>
              <View style={styles.rowBetween}>
                <View>
                  <IndexLabel index="19" label="ESTIMATE TRAINER" />
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', marginTop: 4 }}>
                    {completedWithEst.length > 0
                      ? `Avg Planned: ${avgEstMin}m across ${completedWithEst.length} tasks`
                      : 'Complete tasks to calibrate estimates'}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Summit Goals */}
            <SectionHeader title="Summit Goals" />
            <Card>
              <TextInput
                value={sumTitle}
                onChangeText={setSumTitle}
                placeholder="Big goal (e.g. Launch App v1)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={sumCamps}
                  onChangeText={setSumCamps}
                  placeholder="Camps (comma-separated)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Climb"
                  compact
                  icon={<Mountain size={13} color={theme.primaryText} />}
                  onPress={() => {
                    if (!sumTitle.trim()) return;
                    addSummitGoal(sumTitle, sumCamps.split(','));
                    setSumTitle('');
                  }}
                />
              </View>
              {db.summitGoals.map((g) => {
                const doneCount = g.camps.filter((c) => c.done).length;
                return (
                  <View key={g.id} style={[styles.fcBox, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}>
                    <View style={styles.rowBetween}>
                      <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>{g.title}</Text>
                      <Pressable onPress={() => deleteSummitGoal(g.id)}>
                        <Trash2 size={14} color={theme.textMuted} />
                      </Pressable>
                    </View>
                    <SegmentedMeter value={doneCount / Math.max(1, g.camps.length)} segments={Math.max(3, g.camps.length)} height={4} style={{ marginVertical: 8 }} />
                    {g.camps.map((c) => (
                      <Pressable
                        key={c.id}
                        onPress={() => toggleSummitCamp(g.id, c.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
                      >
                        {c.done ? <CheckCircle2 size={16} color={theme.text} /> : <Circle size={16} color={theme.textMuted} />}
                        <Text style={{ color: c.done ? theme.textMuted : theme.text, fontSize: 12, textDecorationLine: c.done ? 'line-through' : 'none' }}>
                          {c.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                );
              })}
            </Card>
          </>
        )}

        {/* TAB 4 — RITUAL & FLOW */}
        {tab === 'ritual' && (
          <>
            {/* Two-Minute Start & Live Lock-Screen Timer */}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Card
                inverted
                onPress={() => {
                  startTwoMinuteFocus();
                  router.push('/(tabs)/focus');
                }}
                style={{ flex: 1.25, padding: 14, justifyContent: 'space-between', minHeight: 104 }}
              >
                <DotGridBackdrop inverted spacing={12} />
                <View style={styles.rowBetween}>
                  <IndexLabel index="21" label="INSTANT" inverted />
                  <Play size={14} color={theme.primaryText} />
                </View>
                <Text style={{ color: theme.primaryText, fontSize: 16, fontWeight: '900' }}>
                  2-Min Start
                </Text>
                <Text style={{ color: theme.primaryText, opacity: 0.65, fontSize: 10 }}>
                  Start faster
                </Text>
              </Card>

              <Card
                inverted={db.settings.liveLockTimerEnabled}
                onPress={() => {
                  hapticTap('light');
                  updateSettings({ liveLockTimerEnabled: !db.settings.liveLockTimerEnabled });
                }}
                style={{ flex: 1, padding: 14, justifyContent: 'space-between', minHeight: 104 }}
              >
                <IndexLabel
                  index="23"
                  label={db.settings.liveLockTimerEnabled ? 'ON' : 'OFF'}
                  inverted={db.settings.liveLockTimerEnabled}
                />
                <Text style={{ color: db.settings.liveLockTimerEnabled ? theme.primaryText : theme.text, fontSize: 14, fontWeight: '900' }}>
                  Lock Timer
                </Text>
                <Text style={{ color: db.settings.liveLockTimerEnabled ? theme.primaryText : theme.textMuted, opacity: db.settings.liveLockTimerEnabled ? 0.65 : 1, fontSize: 10 }}>
                  Ongoing alert
                </Text>
              </Card>
            </View>

            {/* Auto Time Blocks */}
            <SectionHeader title="Auto Time Blocks" />
            <Card>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <IndexLabel index="17" label="SMART PLANNER" />
                  <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 4 }}>
                    Automatically place open tasks into today’s free slots by priority.
                  </Text>
                </View>
                <Button
                  title="Auto-Fill"
                  compact
                  onPress={() => {
                    const n = autoScheduleTimeBlocks();
                    Alert.alert('Planner Updated', n > 0 ? `Scheduled ${n} task block(s) for today.` : 'No unscheduled tasks found.');
                  }}
                />
              </View>
            </Card>

            {/* One-Tap Launchpad */}
            <SectionHeader title="One-Tap Launchpad" />
            <Card>
              <View style={styles.inlineRow}>
                <TextInput
                  value={lpTitle}
                  onChangeText={setLpTitle}
                  placeholder="Launchpad (e.g. Deep Coding)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <TextInput
                  value={lpMin}
                  onChangeText={setLpMin}
                  keyboardType="number-pad"
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 56 }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!lpTitle.trim()) return;
                    addLaunchpad({
                      title: lpTitle.trim(),
                      profileId: db.settings.activeProfileId,
                      taskId: currentTask?.id ?? null,
                      focusMin: Math.max(2, parseInt(lpMin, 10) || 45),
                      targetUrl: lpUrl.trim() || null,
                    });
                    setLpTitle('');
                    setLpUrl('');
                  }}
                />
              </View>
              <TextInput
                value={lpUrl}
                onChangeText={setLpUrl}
                placeholder="Optional URL to open (https://...)"
                autoCapitalize="none"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 }]}
              />
              {db.launchpads.map((lp) => (
                <View key={lp.id} style={[styles.itemRow, { borderTopColor: theme.border }]}>
                  <Rocket size={15} color={theme.text} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{lp.title}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 10 }}>{lp.focusMin}m focus session</Text>
                  </View>
                  <Button
                    title="Launch"
                    compact
                    onPress={() => {
                      runLaunchpad(lp.id);
                      router.push('/(tabs)/focus');
                    }}
                  />
                  <Pressable onPress={() => deleteLaunchpad(lp.id)} style={{ padding: 4 }}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>

            {/* Silent Study Radar Room (Offline BLE Sync) */}
            <SectionHeader title="Silent Study Radar Room" />
            <Card inverted={bleActive}>
              {bleActive && <DotGridBackdrop inverted spacing={14} opacity={0.45} />}
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Users size={15} color={bleActive ? theme.primaryText : theme.text} />
                  <IndexLabel index="06" label={bleActive ? 'ROOM LIVE' : 'NEARBY ROOM'} inverted={bleActive} />
                </View>
                <Text style={{ color: bleActive ? theme.primaryText : theme.text, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] }}>
                  {db.settings.focusRoomCode ?? 'NO ROOM'}
                </Text>
              </View>

              {/* Live Radar Count Display */}
              <View style={{ alignItems: 'center', paddingVertical: 14 }}>
                <View
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: 42,
                    borderWidth: 1.5,
                    borderColor: bleActive ? 'rgba(0,0,0,0.22)' : theme.borderStrong,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <View
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 29,
                      borderWidth: 1,
                      borderColor: bleActive ? 'rgba(0,0,0,0.35)' : theme.border,
                      backgroundColor: bleActive ? 'rgba(0,0,0,0.08)' : theme.surfaceAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 22, fontWeight: '900', color: bleActive ? theme.primaryText : theme.text, fontVariant: ['tabular-nums'] }}>
                      {bleActive ? blePeers.length + 1 : 0}
                    </Text>
                  </View>
                </View>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: bleActive ? theme.primaryText : theme.textMuted, marginTop: 8 }}>
                  {bleActive
                    ? blePeers.length === 0
                      ? '1 locked in (You) · scanning nearby...'
                      : `${blePeers.length + 1} people locked in nearby`
                    : 'Detect Peak friends in the same room via offline Bluetooth'}
                </Text>
              </View>

              <View style={[styles.inlineRow, { marginTop: 4 }]}>
                <TextInput
                  value={roomLabel}
                  onChangeText={setRoomLabel}
                  placeholder="Room label (e.g. Library Table 4)"
                  placeholderTextColor={bleActive ? 'rgba(0,0,0,0.45)' : theme.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: bleActive ? 'rgba(0,0,0,0.08)' : theme.surfaceAlt,
                      color: bleActive ? theme.primaryText : theme.text,
                      borderColor: bleActive ? 'rgba(0,0,0,0.18)' : theme.border,
                      flex: 1,
                    },
                  ]}
                />
                <Button
                  title="Create"
                  compact
                  onPress={() => {
                    const code = `PK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
                    updateSettings({ focusRoomCode: code, focusRoomLabel: roomLabel.trim() || 'Study Room' });
                    hapticTap('success');
                  }}
                />
              </View>
              <Button
                title={bleActive ? 'Stop Radar Room' : 'Activate Radar Room'}
                variant={bleActive ? 'danger' : 'secondary'}
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={async () => {
                  if (bleActive) {
                    PeakNative.stopBleFocusRoom();
                    setBleActive(false);
                    setBlePeers([]);
                    return;
                  }
                  if (Platform.OS === 'web') {
                    Alert.alert('Android Required', 'Offline Bluetooth Radar Rooms run on the installed Peak Android app.');
                    return;
                  }
                  if (Platform.OS === 'android' && Number(Platform.Version) >= 31) {
                    try {
                      const perms = await PermissionsAndroid.requestMultiple([
                        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
                        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
                        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
                      ]);
                      const granted = Object.values(perms).every(
                        (v) => v === PermissionsAndroid.RESULTS.GRANTED
                      );
                      if (!granted) {
                        Alert.alert(
                          'Nearby Devices Permission Needed',
                          'Allow Nearby Devices / Bluetooth permission in Android Settings so Radar Room can find friends offline.'
                        );
                        return;
                      }
                    } catch {
                      Alert.alert('Permission Error', 'Could not request Bluetooth permissions on this device.');
                      return;
                    }
                  }
                  const code = db.settings.focusRoomCode || `PK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
                  if (!db.settings.focusRoomCode) updateSettings({ focusRoomCode: code });
                  const ok = PeakNative.startBleFocusRoom(code);
                  if (!ok) {
                    Alert.alert('Bluetooth Off', 'Turn on Bluetooth in Android Quick Settings to activate Radar Room.');
                    return;
                  }
                  setBleActive(true);
                  hapticTap('success');
                }}
              />
              {bleActive && blePeers.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, justifyContent: 'center' }}>
                  {blePeers.map((p) => (
                    <View
                      key={p.code}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: 'rgba(0,0,0,0.12)',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText }}>
                        ● {p.code}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Offline P2P Study Sync (Room + Timer + Streak Packet) */}
              <View
                style={{
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: bleActive ? 'rgba(0,0,0,0.18)' : theme.border,
                  marginVertical: 12,
                }}
              />
              <View style={styles.rowBetween}>
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: '800',
                    letterSpacing: 0.9,
                    color: bleActive ? theme.primaryText : theme.textMuted,
                  }}
                >
                  SHARE STUDY ROOM CODE
                </Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {[25, 45, 90].map((m) => {
                    const active = syncFocusMin === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setSyncFocusMin(m)}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: active
                            ? bleActive
                              ? theme.primaryText
                              : theme.text
                            : bleActive
                              ? 'rgba(0,0,0,0.10)'
                              : theme.surfaceAlt,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color: active
                              ? bleActive
                                ? theme.primary
                                : theme.bg
                              : bleActive
                                ? theme.primaryText
                                : theme.textMuted,
                          }}
                        >
                          {m}m
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <ShareStudyRoomButton roomLabel={roomLabel} syncFocusMin={syncFocusMin} />
              <View style={[styles.inlineRow, { marginTop: 8 }]}>
                <TextInput
                  value={syncInput}
                  onChangeText={setSyncInput}
                  placeholder="Paste PEAK-SYNC:... code"
                  placeholderTextColor={bleActive ? 'rgba(0,0,0,0.45)' : theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: bleActive ? 'rgba(0,0,0,0.08)' : theme.surfaceAlt,
                      color: bleActive ? theme.primaryText : theme.text,
                      borderColor: bleActive ? 'rgba(0,0,0,0.18)' : theme.border,
                      flex: 1,
                    },
                  ]}
                />
                <Button
                  title="Join"
                  compact
                  onPress={() => {
                    const match = syncInput.match(/PEAK-SYNC:[A-Za-z0-9+/=]+/);
                    const decoded = decodeStudySyncPacket(match ? match[0] : syncInput);
                    if (!decoded) {
                      Alert.alert(
                        'Invalid Sync Code',
                        'Paste a valid PEAK-SYNC:... invite from a friend.'
                      );
                      return;
                    }
                    updateSettings({
                      focusRoomCode: decoded.roomCode,
                      focusRoomLabel: decoded.roomLabel,
                    });
                    setRoomLabel(decoded.roomLabel);
                    setSyncFocusMin(decoded.focusMinutes);
                    setSyncedPeers((prev) => [
                      decoded,
                      ...prev.filter(
                        (p) => !(p.roomCode === decoded.roomCode && p.sender === decoded.sender)
                      ),
                    ]);
                    setSyncInput('');
                    hapticTap('success');
                    Alert.alert(
                      `Synced with ${decoded.sender}`,
                      `Room: ${decoded.roomLabel} (${decoded.roomCode})\nSession: ${decoded.focusMinutes}m · Streak: ${decoded.streakDays}d`,
                      [
                        { text: 'Stay Here', style: 'cancel' },
                        {
                          text: `Start ${decoded.focusMinutes}m`,
                          onPress: () => {
                            startFocusSession({
                              label: `${decoded.roomLabel} (with ${decoded.sender})`,
                              mode: 'custom',
                              focusMin: decoded.focusMinutes,
                            });
                            router.push('/(tabs)/focus');
                          },
                        },
                      ]
                    );
                  }}
                />
              </View>
              {syncedPeers.length > 0 && (
                <View style={{ marginTop: 10, gap: 6 }}>
                  {syncedPeers.map((peer) => (
                    <View
                      key={`${peer.roomCode}-${peer.sender}`}
                      style={[
                        styles.rowBetween,
                        {
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 10,
                          backgroundColor: bleActive ? 'rgba(0,0,0,0.10)' : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <View>
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '800',
                            color: bleActive ? theme.primaryText : theme.text,
                          }}
                        >
                          {peer.sender} · {peer.roomCode}
                        </Text>
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '600',
                            color: bleActive ? 'rgba(0,0,0,0.65)' : theme.textMuted,
                          }}
                        >
                          {peer.focusMinutes}m session · {peer.streakDays}d streak{peer.isRunning ? ' · LIVE' : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          startFocusSession({
                            label: `${peer.roomLabel} (with ${peer.sender})`,
                            mode: 'custom',
                            focusMin: peer.focusMinutes,
                          });
                          router.push('/(tabs)/focus');
                        }}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: bleActive ? theme.primaryText : theme.text,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color: bleActive ? theme.primary : theme.bg,
                          }}
                        >
                          MATCH
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </Card>

            {/* Shutdown Ritual */}
            <SectionHeader title="Shutdown Ritual" />
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Moon size={15} color={theme.text} />
                <IndexLabel index="24" label="END OF DAY" />
              </View>
              <TextInput value={top1} onChangeText={setTop1} placeholder="Tomorrow #1 priority..." placeholderTextColor={theme.textMuted} style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 6 }]} />
              <TextInput value={top2} onChangeText={setTop2} placeholder="Tomorrow #2 priority..." placeholderTextColor={theme.textMuted} style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 6 }]} />
              <TextInput value={top3} onChangeText={setTop3} placeholder="Tomorrow #3 priority..." placeholderTextColor={theme.textMuted} style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]} />
              <Button
                title="Complete Shutdown Ritual"
                fullWidth
                compact
                icon={<Sparkles size={14} color={theme.primaryText} />}
                onPress={() => {
                  const n = saveShutdownRitual([top1, top2, top3]);
                  setTop1('');
                  setTop2('');
                  setTop3('');
                  Alert.alert('Day Closed', `Scheduled ${n} top priorities for tomorrow morning.`);
                }}
              />
              {db.shutdownRecords.length > 0 && (
                <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <IndexLabel index="LAST" label={db.shutdownRecords[0].date} />
                  <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 4 }}>
                    Rolled {db.shutdownRecords[0].movedCount} open task(s) · Top 3: {db.shutdownRecords[0].topThree.join(', ') || 'None set'}
                  </Text>
                </View>
              )}
            </Card>
          </>
        )}

        <View style={{ height: 48 }} />
      </ScrollView>

      {/* Desk Mode Full-Screen Minimal Timer */}
      <DeskModeModal
        visible={deskOpen}
        currentTaskTitle={currentTask ? currentTask.title : null}
        onClose={() => setDeskOpen(false)}
      />
      <QuickCaptureModal visible={captureOpen} onClose={() => setCaptureOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 2 },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2, marginTop: 2 },
  closeBtn: { width: 40, height: 40, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  ruledSeg: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, overflow: 'hidden', gap: 1 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  segTxt: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7 },
  ruledHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  ruledCell: { flex: 1, padding: 14 },
  cellTitle: { fontSize: 13, fontWeight: '800', marginTop: 10 },
  cellSub: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { height: 42, borderRadius: Radius.sm, borderWidth: 1, paddingHorizontal: 12, fontSize: 13 },
  chip: { flex: 1, paddingVertical: 7, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1 },
  holdPad: { width: 132, height: 132, borderRadius: 66, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  fcBox: { borderRadius: 12, borderWidth: 1, padding: 12, marginTop: 10 },
  rateKey: { flex: 1, height: 34, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  deskScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  deskClose: { position: 'absolute', top: 52, right: 24, padding: 8 },
  deskClock: { fontSize: 82, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: -3, marginTop: 12 },
});
