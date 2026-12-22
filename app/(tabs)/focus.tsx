import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Headphones,
  Lock,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Square,
  Trash2,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { MotionView } from '@/components/ui/MotionView';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, RegistrationCorners, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { SectionHeader, ToggleRow } from '@/components/ui/ToggleRow';
import { FlipLockCard } from '@/components/ui/FlipLockCard';
import { CoWorkingPresenceBar } from '@/components/ui/CoWorkingPresenceBar';
import { HolographicFocusField } from '@/components/ui/HolographicFocusField';
import { AdversarialArenaCard } from '@/components/ui/AdversarialArenaCard';
import { SwipeableRow } from '@/components/ui/SwipeableRow';
import { ZenStandbyModal } from '@/components/ui/ZenStandbyModal';
import { BentoSegmentedTabs } from '@/components/ui/BentoSegmentedTabs';
import { SplitFlapClock } from '@/components/ui/SplitFlapClock';
import { predictOptimalSession } from '@/utils/flowIntelligence';
import { FOCUS_SOUND_OPTIONS, soundEngine } from '@/services/soundEngine';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';
import { PeakNative } from '@/modules/peak-blocker/src';
import { doTimeRangesOverlap, formatClock, todayKey } from '@/utils/time';

type FocusSubTab = 'timer' | 'tasks' | 'planner';

export default function FocusTabScreen() {
  const router = useRouter();
  const {
    theme,
    db,
    nowMs,
    timer,
    isTimerLocked,
    soundPreset,
    setSoundPreset,
    updateSettings,
    startFocusSession,
    pauseFocusSession,
    resumeFocusSession,
    completeFocusSession,
    cancelFocusSession,
    addTask,
    toggleTask,
    deleteTask,
    addHabit,
    toggleHabitToday,
    deleteHabit,
    addTimeBlock,
    toggleTimeBlock,
    deleteTimeBlock,
    hapticTap,
  } = usePeak();

  const [subTab, setSubTab] = useState<FocusSubTab>('timer');
  const [mode, setMode] = useState<'pomodoro' | 'custom'>('pomodoro');
  const [focusMin, setFocusMin] = useState('25');
  const [breakMin, setBreakMin] = useState('5');
  const [cycles, setCycles] = useState('4');
  const [sessionLabel, setSessionLabel] = useState('Deep Focus');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [faceDownDetected, setFaceDownDetected] = useState(false);
  const [zenOpen, setZenOpen] = useState(false);
  const [belowFoldReady, setBelowFoldReady] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setBelowFoldReady(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Tasks & Habits & Planner state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskEstMin, setNewTaskEstMin] = useState<number>(25);
  const [newTaskLock, setNewTaskLock] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [newHabitName, setNewHabitName] = useState('');
  const [blockTitle, setBlockTitle] = useState('');
  const [blockStart, setBlockStart] = useState('09:00');
  const [blockEnd, setBlockEnd] = useState('10:30');
  const [activeTrackId, setActiveTrackId] = useState<string | null>(() => soundEngine.getActiveTrackId());
  const [soundVolume, setSoundVolume] = useState<number>(() => soundEngine.getVolume());
  const [loopTrack, setLoopTrack] = useState(true);

  const handleUploadSong = async () => {
    try {
      const DocPicker = await import('expo-document-picker');
      const res = await DocPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const file = res.assets[0];
      const cleanName = (file.name || 'Study Track').replace(/\.[^/.]+$/, '');
      const track = {
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        uri: file.uri,
        addedAt: Date.now(),
      };
      updateSettings({ customTracks: [track, ...(db.settings.customTracks ?? [])] });
      setSoundPreset('off');
      soundEngine.playCustomTrack(track.uri, track.id, loopTrack);
      setActiveTrackId(track.id);
      hapticTap('success');
    } catch {
      Alert.alert('Upload Failed', 'Could not open audio file on this device.');
    }
  };

  // Real Accelerometer for Face-Down Focus (expo-sensors)
  useEffect(() => {
    if (!db.settings.faceDownFocusEnabled || Platform.OS === 'web') {
      return;
    }
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        Sensors.Accelerometer.setUpdateInterval(600);
        sub = Sensors.Accelerometer.addListener(({ z }) => {
          // Phone lying face down on flat surface has z near +1.0 (Android) / varies by axis sign
          setFaceDownDetected(z > 0.78);
        });
      } catch {
        setFaceDownDetected(false);
      }
    })();
    return () => {
      sub?.remove();
    };
  }, [db.settings.faceDownFocusEnabled]);

  const progress = timer.isRunning
    ? 1 - timer.remainingSec / Math.max(1, timer.totalSec)
    : 0;

  const today = todayKey();
  const todayBlocks = React.useMemo(
    () => db.timeBlocks.filter((b) => b.date === today),
    [db.timeBlocks, today]
  );
  const openTasks = React.useMemo(
    () => db.tasks.filter((t) => !t.done),
    [db.tasks]
  );
  const taskProgress = React.useMemo(() => {
    const total = db.tasks.length;
    const doneCount = total - openTasks.length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
    return { doneCount, total, pct };
  }, [db.tasks.length, openTasks.length]);
  const filteredTasks = React.useMemo(
    () =>
      taskFilter === 'all'
        ? db.tasks
        : taskFilter === 'done'
          ? db.tasks.filter((t) => t.done)
          : openTasks,
    [db.tasks, openTasks, taskFilter]
  );
  const lockedOpenTasksCount = React.useMemo(
    () => openTasks.reduce((acc, t) => (t.lockedToSession ? acc + 1 : acc), 0),
    [openTasks]
  );
  const plannerById = React.useMemo(
    () => new Map(db.plannerTasks.map((pt) => [pt.id, pt])),
    [db.plannerTasks]
  );
  const todayBlocksDone = React.useMemo(
    () => todayBlocks.reduce((acc, b) => (b.done ? acc + 1 : acc), 0),
    [todayBlocks]
  );
  const habitsDoneToday = React.useMemo(
    () => db.habits.reduce((acc, h) => (h.completedDates.includes(today) ? acc + 1 : acc), 0),
    [db.habits, today]
  );
  const nowHourBucket = Math.floor(nowMs / 3_600_000);
  const flowPrediction = React.useMemo(
    () => predictOptimalSession(db.sessions, nowHourBucket * 3_600_000),
    [db.sessions, nowHourBucket]
  );

  const handleStart = () => {
    const fMin = Math.max(1, parseInt(focusMin, 10) || 25);
    const bMin = Math.max(1, parseInt(breakMin, 10) || 5);
    const cyc = Math.max(1, parseInt(cycles, 10) || 4);
    startFocusSession({
      label: sessionLabel || 'Deep Focus',
      mode,
      focusMin: fMin,
      breakMin: bMin,
      cyclesTarget: mode === 'pomodoro' ? cyc : 1,
      taskId: selectedTaskId,
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={[styles.scroll, { gap: getDensityTokens(db.settings.cardDensity).listGap }]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md, paddingHorizontal: 2 }}>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>FOCUS SUITE</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {timer.isRunning ? 'SESSION ACTIVE · RECORDING' : 'TIMER · SOUNDS · TASKS · PLANNER'}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setZenOpen(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 7,
              borderRadius: 999,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Moon size={13} color={theme.text} />
            <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: theme.text }}>
              ZEN
            </Text>
          </Pressable>
        </View>

        {/* Spring-Animated Bento Segmented Sub-tabs */}
        <BentoSegmentedTabs
          items={[
            { id: 'timer', label: 'TIMER' },
            { id: 'tasks', label: `TASKS · ${openTasks.length}` },
            { id: 'planner', label: 'PLANNER' },
          ]}
          value={subTab}
          onChange={setSubTab}
        />

        {subTab === 'timer' && (
          <MotionView distance={10} style={{ gap: 12 }}>
            <Card flush style={{ alignItems: 'stretch' }}>
              <View style={styles.timerCard}>
                <DotGridBackdrop spacing={15} opacity={0.85} />
                <RegistrationCorners size={10} inset={10} />
              <View
                style={[
                  styles.dialOuter,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.025)' : 'rgba(9,9,11,0.025)',
                  },
                ]}
              >
                <View style={styles.ringWrap}>
                  <ProgressRing
                    size={248}
                    strokeWidth={8}
                    progress={progress}
                    color={timer.phase === 'break' ? theme.emerald : theme.primary}
                    trackColor={theme.surfaceAlt}
                    showTicks
                    breathing={timer.isRunning && !timer.isPaused}
                  >
                    <IndexLabel
                      index={timer.phase === 'break' ? 'BRK' : 'TMR'}
                      label={timer.isRunning ? (timer.isPaused ? 'PAUSED' : 'LIVE') : 'READY'}
                    />
                    <SplitFlapClock
                      formatted={
                        timer.isRunning
                          ? formatClock(timer.remainingSec)
                          : formatClock((parseInt(focusMin, 10) || 25) * 60)
                      }
                      scrubMinutes={parseInt(focusMin, 10) || 25}
                      canScrub={!timer.isRunning}
                      onScrubMinutes={(nextMin) => setFocusMin(String(nextMin))}
                      onScrubTick={() => hapticTap('light')}
                    />
                    <Text style={[styles.clockSub, { color: theme.textMuted }]}>
                      {timer.isRunning
                        ? `${timer.label} · Ends ${new Date(nowMs + timer.remainingSec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                        : `${db.settings.earnRatioFocusMin}m → +${db.settings.earnRatioRewardMin}m wallet`}
                    </Text>
                  </ProgressRing>
                </View>
              </View>
              <SegmentedMeter value={progress} segments={24} height={5} style={{ marginBottom: 10 }} />
              {mode === 'pomodoro' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 14 }}>
                  {Array.from({ length: Math.min(8, Math.max(1, timer.isRunning ? timer.cyclesTarget : parseInt(cycles, 10) || 4)) }).map((_, idx) => {
                    const done = idx < timer.cyclesCompleted;
                    const current = timer.isRunning && idx === timer.cyclesCompleted;
                    return (
                      <View
                        key={idx}
                        style={{
                          width: current ? 18 : 7,
                          height: 7,
                          borderRadius: 4,
                          backgroundColor: done || current ? theme.text : theme.borderStrong,
                          opacity: done ? 1 : current ? 0.9 : 0.45,
                        }}
                      />
                    );
                  })}
                </View>
              )}

              {/* Flush Ruled Hardware Sound Keys */}
              <View
                style={{
                  flexDirection: 'row',
                  width: '100%',
                  marginBottom: 14,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.border,
                  overflow: 'hidden',
                  gap: 1,
                }}
              >
                {(['off', 'lofi', 'piano', 'pad'] as const).map((preset) => {
                  const active = soundPreset === preset && !activeTrackId;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => {
                        hapticTap('light');
                        setActiveTrackId(null);
                        setSoundPreset(preset);
                      }}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        alignItems: 'center',
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: '900',
                          letterSpacing: 0.8,
                          color: active ? theme.primaryText : theme.textSecondary,
                        }}
                      >
                        {preset === 'off' ? 'MUTE' : preset === 'lofi' ? 'LO-FI' : preset.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {!timer.isRunning ? (
                <View style={{ width: '100%' }}>
                  <View style={styles.modeRow}>
                    <Pressable
                      onPress={() => setMode('pomodoro')}
                      style={[
                        styles.modePill,
                        {
                          backgroundColor: mode === 'pomodoro' ? theme.primary : theme.surfaceAlt,
                          borderColor: mode === 'pomodoro' ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: mode === 'pomodoro' ? theme.primaryText : theme.textSecondary }}>
                        POMODORO
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setMode('custom')}
                      style={[
                        styles.modePill,
                        {
                          backgroundColor: mode === 'custom' ? theme.primary : theme.surfaceAlt,
                          borderColor: mode === 'custom' ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: mode === 'custom' ? theme.primaryText : theme.textSecondary }}>
                        CUSTOM
                      </Text>
                    </Pressable>
                  </View>

                  <TextInput
                    value={sessionLabel}
                    onChangeText={setSessionLabel}
                    placeholder="Session name (e.g. Calculus Prep)"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
                  />

                  <View style={styles.presetRow}>
                    {[
                      { m: 15, tag: 'SPRINT' },
                      { m: 25, tag: 'POMO' },
                      { m: 45, tag: 'DEEP' },
                      { m: 90, tag: 'LONG' },
                    ].map(({ m, tag }) => {
                      const active = focusMin === String(m);
                      return (
                        <Pressable
                          key={m}
                          onPress={() => {
                            hapticTap('light');
                            setFocusMin(String(m));
                          }}
                          style={[
                            styles.presetChip,
                            {
                              flex: 1,
                              alignItems: 'center',
                              backgroundColor: active ? theme.primary : theme.surfaceAlt,
                              borderColor: active ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], color: active ? theme.primaryText : theme.text }}>
                            {m}M
                          </Text>
                          <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1, marginTop: 1, color: active ? theme.primaryText : theme.textMuted, opacity: active ? 0.72 : 1 }}>
                            {tag}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {mode === 'pomodoro' && (
                    <View style={styles.cycleInputs}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.smallLabel, { color: theme.textMuted }]}>Focus (m)</Text>
                        <TextInput
                          value={focusMin}
                          onChangeText={setFocusMin}
                          keyboardType="number-pad"
                          style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.smallLabel, { color: theme.textMuted }]}>Break (m)</Text>
                        <TextInput
                          value={breakMin}
                          onChangeText={setBreakMin}
                          keyboardType="number-pad"
                          style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.smallLabel, { color: theme.textMuted }]}>Cycles</Text>
                        <TextInput
                          value={cycles}
                          onChangeText={setCycles}
                          keyboardType="number-pad"
                          style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                        />
                      </View>
                    </View>
                  )}

                  {openTasks.length > 0 && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={[styles.smallLabel, { color: theme.textMuted }]}>
                        Attach task (optional — ticking unlocks session)
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 4 }}>
                        {openTasks.map((t) => {
                            const sel = selectedTaskId === t.id;
                            return (
                              <Pressable
                                key={t.id}
                                onPress={() => setSelectedTaskId(sel ? null : t.id)}
                                style={[
                                  styles.presetChip,
                                  {
                                    backgroundColor: sel ? theme.emeraldSoft : theme.surfaceAlt,
                                    borderColor: sel ? theme.emerald : theme.border,
                                  },
                                ]}
                              >
                                <Text style={{ fontSize: 12, fontWeight: '600', color: sel ? theme.emerald : theme.textSecondary }}>
                                  {t.title}
                                </Text>
                              </Pressable>
                            );
                          })}
                      </ScrollView>
                    </View>
                  )}

                  <Button
                    title="Start Focus Session"
                    icon={<Play size={16} color={theme.primaryText} />}
                    fullWidth
                    onPress={handleStart}
                    style={{ marginTop: 14 }}
                  />
                </View>
              ) : (
                <View style={styles.activeControls}>
                  <View
                    style={[
                      styles.activeLockPill,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Lock size={14} color={theme.primary} />
                    <Text style={[styles.activeLockTxt, { color: theme.textSecondary }]}>
                      {timer.timetableEndMs ? 'Timetable Locked · Runs Until End' : 'Timer Locked · Runs Until Complete'}
                    </Text>
                  </View>
                  {!isTimerLocked && (
                    <>
                      <Button
                        title={timer.isPaused ? 'Resume' : 'Pause'}
                        variant="secondary"
                        icon={timer.isPaused ? <Play size={16} color={theme.text} /> : <Pause size={16} color={theme.text} />}
                        onPress={timer.isPaused ? resumeFocusSession : pauseFocusSession}
                        style={{ flex: 1 }}
                      />
                      <Button
                        title="Finish"
                        variant="emerald"
                        icon={<Check size={16} color={theme.primaryText} />}
                        onPress={completeFocusSession}
                        style={{ flex: 1 }}
                      />
                      <Pressable
                        onPress={cancelFocusSession}
                        style={[styles.cancelIcon, { backgroundColor: theme.dangerSoft }]}
                      >
                        <Square size={16} color={theme.danger} />
                      </Pressable>
                    </>
                  )}
                </View>
              )}
              </View>
              {/* Integrated 4-Column Hairline Timer Footer */}
              <View
                style={{
                  flexDirection: 'row',
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                }}
              >
                {[
                  { lbl: 'MODE', val: mode === 'pomodoro' ? 'POMO' : 'CUSTOM' },
                  { lbl: 'CYCLE', val: `${timer.cyclesCompleted + 1}/${timer.isRunning ? timer.cyclesTarget : cycles || '4'}` },
                  { lbl: 'TARGET', val: `${focusMin || '25'}M` },
                  { lbl: 'REWARD', val: `+${db.settings.earnRatioRewardMin}M` },
                ].map((item, idx) => (
                  <React.Fragment key={item.lbl}>
                    {idx > 0 && <View style={{ width: 1, backgroundColor: theme.border, marginVertical: 8 }} />}
                    <View style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}>
                      <Text style={{ fontSize: 7.5, fontWeight: '800', letterSpacing: 1.0, color: theme.textMuted }}>
                        {item.lbl}
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'], color: theme.text, marginTop: 2 }}>
                        {item.val}
                      </Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>
            </Card>

            {/* Adaptive Flow Predictor (#4) */}
            {!timer.isRunning && (() => {
              const pred = flowPrediction;
              return (
                <Card style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <IndexLabel index="FLOW" label={`${pred.windowLabel.toUpperCase()} PREDICTOR`} />
                    <Pressable
                      onPress={() => {
                        hapticTap('medium');
                        setFocusMin(String(pred.recommendedMin));
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: theme.primary,
                      }}
                    >
                      <Text style={{ fontSize: 9, fontWeight: '900', letterSpacing: 0.6, color: theme.primaryText }}>
                        SET {pred.recommendedMin}M
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
                    {pred.summary}
                  </Text>
                </Card>
              );
            })()}

            {/* Holographic Focus Field (Reanimated 4 + Sensor Fusion) */}
            {belowFoldReady && <HolographicFocusField />}

            {/* Adversarial Focus Arena (Distractor AI + Online REINFORCE) */}
            {belowFoldReady && <AdversarialArenaCard />}

            {/* Phone Down Flip-Lock Alarm (#1) */}
            <FlipLockCard />

            {/* Live Silent Co-Working Presence Bar */}
            {belowFoldReady && <CoWorkingPresenceBar />}

            {/* Always-On-Top Floating Study Pill Toggle */}
            <Card flush style={{ paddingHorizontal: 14, paddingVertical: 4 }}>
              <ToggleRow
                title="Floating Study Pill (Over Apps)"
                subtitle="Show live timer pill on top of allowed study apps on Android"
                value={db.settings.floatingStudyPillEnabled !== false}
                onToggle={(v) => {
                  updateSettings({ floatingStudyPillEnabled: v });
                  if (!v) PeakNative.hideStudyPill();
                }}
              />
            </Card>

            {/* 2-Column Bento Telemetry: Face-Down Sensor & Sound Studio */}
            <View style={styles.bentoPair}>
              <Card
                inverted={db.settings.faceDownFocusEnabled}
                onPress={() => {
                  hapticTap('light');
                  updateSettings({ faceDownFocusEnabled: !db.settings.faceDownFocusEnabled });
                }}
                style={{ ...styles.bentoTile, flex: 1.25 }}
              >
                <View style={styles.rowBetween}>
                  <IndexLabel
                    index="01"
                    label={
                      db.settings.faceDownFocusEnabled
                        ? faceDownDetected
                          ? 'FACE-DOWN'
                          : 'ARMED'
                        : 'OFF'
                    }
                    inverted={db.settings.faceDownFocusEnabled}
                  />
                  <Smartphone size={14} color={db.settings.faceDownFocusEnabled ? theme.primaryText : theme.textMuted} />
                </View>
                <Text style={[styles.bentoTileTitle, { color: db.settings.faceDownFocusEnabled ? theme.primaryText : theme.text }]}>
                  Flip to Focus
                </Text>
                <Text style={[styles.bentoTileSub, { color: db.settings.faceDownFocusEnabled ? theme.primaryText : theme.textMuted, opacity: db.settings.faceDownFocusEnabled ? 0.68 : 1 }]}>
                  Motion sensor lock
                </Text>
              </Card>

              <Card
                inverted={soundPreset !== 'off'}
                onPress={() => router.push('/sounds')}
                style={styles.bentoTile}
              >
                <View style={styles.rowBetween}>
                  <IndexLabel
                    index="02"
                    label={soundPreset === 'off' ? 'STANDBY' : 'LIVE'}
                    inverted={soundPreset !== 'off'}
                  />
                  <Headphones size={14} color={soundPreset !== 'off' ? theme.primaryText : theme.textMuted} />
                </View>
                <Text style={[styles.bentoTileTitle, { color: soundPreset !== 'off' ? theme.primaryText : theme.text }]}>
                  Sound Studio
                </Text>
                <Text style={[styles.bentoTileSub, { color: soundPreset !== 'off' ? theme.primaryText : theme.textMuted, opacity: soundPreset !== 'off' ? 0.68 : 1 }]}>
                  {soundPreset === 'off' ? 'Tap to open mixer' : `${soundPreset.toUpperCase()} playing`}
                </Text>
              </Card>
            </View>

            {/* Lo-Fi & Relaxed Music + Custom Song Uploads */}
            <SectionHeader title="Lo-Fi & Relaxed Music" actionLabel="+ Upload Song" onAction={handleUploadSong} />
            <Card style={{ gap: 12 }}>
              <View style={styles.soundHeader}>
                <Headphones size={16} color={theme.text} />
                <Text style={[styles.smallLabel, { color: theme.textSecondary, marginBottom: 0 }]}>
                  Pure Lo-Fi & calm instrumental music · 100% offline
                </Text>
              </View>

              <View style={styles.soundGrid}>
                {FOCUS_SOUND_OPTIONS.map((opt) => {
                  const active = soundPreset === opt.id && !activeTrackId;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        hapticTap('light');
                        setActiveTrackId(null);
                        setSoundPreset(opt.id);
                      }}
                      style={[
                        styles.soundChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: active ? theme.primaryText : theme.text }}>
                        {opt.label}
                      </Text>
                      <Text style={{ fontSize: 9.5, color: active ? theme.primaryText : theme.textMuted, opacity: active ? 0.72 : 1, marginTop: 2 }}>
                        {opt.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Volume Control Strip */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
                <Text style={{ fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, color: theme.textMuted, flex: 1 }}>
                  VOLUME
                </Text>
                {[0.2, 0.45, 0.7, 1].map((vol) => {
                  const active = Math.abs(soundVolume - vol) < 0.06;
                  return (
                    <Pressable
                      key={vol}
                      onPress={() => {
                        setSoundVolume(vol);
                        soundEngine.setVolume(vol);
                        hapticTap('light');
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary, fontVariant: ['tabular-nums'] }}>
                        {Math.round(vol * 100)}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* My Study Playlist (User-Uploaded Songs) */}
              <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <IndexLabel index="MY" label="STUDY PLAYLIST" />
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => setLoopTrack((v) => !v)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: loopTrack ? theme.primary : theme.border,
                        backgroundColor: loopTrack ? theme.primary : theme.surfaceAlt,
                      }}
                    >
                      <Text style={{ fontSize: 9, fontWeight: '800', color: loopTrack ? theme.primaryText : theme.textMuted }}>
                        LOOP {loopTrack ? 'ON' : 'OFF'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleUploadSong}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: theme.border,
                        backgroundColor: theme.surfaceAlt,
                      }}
                    >
                      <Text style={{ fontSize: 9, fontWeight: '800', color: theme.text }}>
                        + UPLOAD
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {(db.settings.customTracks ?? []).length === 0 ? (
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    Upload MP3, WAV, or M4A tracks from your phone for a personal offline study playlist.
                  </Text>
                ) : (
                  (db.settings.customTracks ?? []).map((trk) => {
                    const playing = activeTrackId === trk.id;
                    return (
                      <View
                        key={trk.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: playing ? theme.primary : theme.border,
                          backgroundColor: playing ? theme.primary : theme.surfaceAlt,
                        }}
                      >
                        <Pressable
                          onPress={() => {
                            if (playing) {
                              soundEngine.stop();
                              setActiveTrackId(null);
                            } else {
                              setSoundPreset('off');
                              soundEngine.playCustomTrack(trk.uri, trk.id, loopTrack);
                              setActiveTrackId(trk.id);
                            }
                            hapticTap('light');
                          }}
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                        >
                          {playing ? (
                            <Pause size={14} color={theme.primaryText} />
                          ) : (
                            <Play size={14} color={theme.text} />
                          )}
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 12.5, fontWeight: '800', color: playing ? theme.primaryText : theme.text, flex: 1 }}
                          >
                            {trk.name}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            if (playing) {
                              soundEngine.stop();
                              setActiveTrackId(null);
                            }
                            updateSettings({
                              customTracks: (db.settings.customTracks ?? []).filter((t) => t.id !== trk.id),
                            });
                          }}
                          hitSlop={8}
                        >
                          <Trash2 size={14} color={playing ? theme.primaryText : theme.textMuted} />
                        </Pressable>
                      </View>
                    );
                  })
                )}
              </View>
            </Card>
          </MotionView>
        )}

        {subTab === 'tasks' && (
          <>
            <BentoHousing>
              <View style={{ flexDirection: 'row', gap: 1 }}>
                <BentoCell>
                  <IndexLabel index="01" label="OPEN TASKS" />
                  <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                    {openTasks.length}
                  </Text>
                </BentoCell>
                <BentoCell>
                  <IndexLabel index="02" label="LOCKED" />
                  <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                    {lockedOpenTasksCount}
                  </Text>
                </BentoCell>
              </View>
            </BentoHousing>
            <Card style={{ marginTop: 8 }}>
              <View style={styles.inlineAdd}>
                <TextInput
                  value={newTaskTitle}
                  onChangeText={setNewTaskTitle}
                  placeholder="Add task to attach to focus..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!newTaskTitle.trim()) return;
                    addTask(newTaskTitle.trim(), newTaskEstMin, newTaskLock);
                    setNewTaskTitle('');
                  }}
                />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, letterSpacing: 0.6 }}>EST:</Text>
                {[15, 25, 45, 60].map((m) => {
                  const active = newTaskEstMin === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        setNewTaskEstMin(m);
                        hapticTap('light');
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 999,
                        borderWidth: 1,
                        backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.accent : theme.textSecondary }}>
                        {m}m
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                onPress={() => setNewTaskLock(!newTaskLock)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}
              >
                <Lock size={13} color={newTaskLock ? theme.amber : theme.textMuted} />
                <Text style={{ fontSize: 12, fontWeight: '600', color: newTaskLock ? theme.amber : theme.textSecondary }}>
                  Lock to focus session (apps unlock when ticked off)
                </Text>
              </Pressable>
            </Card>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <SectionHeader title="Synced Tasks" />
              <Pressable
                onPress={() => router.push('/planner')}
                hitSlop={8}
                style={{ paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.textMuted, letterSpacing: 0.5 }}>
                  STUDY HUB →
                </Text>
              </Pressable>
            </View>
            {db.tasks.length > 0 && (
              <Card style={{ marginTop: 6, marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: theme.text, fontVariant: ['tabular-nums'] }}>
                    {taskProgress.doneCount}/{taskProgress.total} DONE · {taskProgress.pct}%
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {(['all', 'pending', 'done'] as const).map((f) => {
                      const active = taskFilter === f;
                      return (
                        <Pressable
                          key={f}
                          onPress={() => setTaskFilter(f)}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 999,
                            borderWidth: 1,
                            backgroundColor: active ? theme.primary : theme.surfaceAlt,
                            borderColor: active ? theme.primary : theme.border,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textMuted }}>
                            {f.toUpperCase()}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                <View style={{ height: 4, borderRadius: 999, backgroundColor: theme.surfaceAlt, overflow: 'hidden' }}>
                  <View style={{ width: `${taskProgress.pct}%`, height: '100%', backgroundColor: theme.emerald }} />
                </View>
              </Card>
            )}
            {db.tasks.length === 0 ? (
              <Card style={styles.emptyCard}>
                <RotateCcw size={24} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>No tasks yet</Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Synced live with Study Hub. Attach tasks to focus sessions so completing a task unlocks your apps.
                </Text>
              </Card>
            ) : filteredTasks.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  {taskFilter === 'pending' ? 'All tasks completed' : 'No completed tasks yet'}
                </Text>
                <Button title="Show All" compact variant="secondary" onPress={() => setTaskFilter('all')} />
              </Card>
            ) : (
              filteredTasks.map((task) => {
                const pt = plannerById.get(task.id);
                const metaParts: string[] = [];
                if (pt?.isTopThree) metaParts.push('TOP 3');
                if (pt?.area) metaParts.push(pt.area.toUpperCase());
                if (pt?.priority) metaParts.push(pt.priority.toUpperCase());
                if (pt?.dueDate) metaParts.push(pt.dueDate);
                if (pt?.status && pt.status !== 'todo' && pt.status !== 'done') {
                  metaParts.push(pt.status.toUpperCase());
                }
                const focusMin = pt ? Math.round(pt.focusSecondsSpent / 60) : 0;
                if (focusMin > 0) metaParts.push(`${focusMin}M LOGGED`);
                return (
                  <View key={task.id} style={{ marginBottom: 8 }}>
                    <SwipeableRow
                      onSwipeRight={() => {
                        hapticTap('success');
                        toggleTask(task.id);
                      }}
                      onSwipeLeft={() => {
                        hapticTap('warning');
                        deleteTask(task.id);
                      }}
                      rightLabel={task.done ? 'UNDO' : 'DONE'}
                    >
                      <Card>
                        <View style={styles.taskRow}>
                      <Pressable onPress={() => toggleTask(task.id)}>
                        {task.done ? (
                          <CheckCircle2 size={22} color={theme.emerald} />
                        ) : (
                          <Circle size={22} color={theme.textMuted} />
                        )}
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: '600',
                            color: task.done ? theme.textMuted : theme.text,
                            textDecorationLine: task.done ? 'line-through' : 'none',
                          }}
                        >
                          {task.title}
                        </Text>
                        {metaParts.length > 0 && (
                          <Text
                            style={{
                              fontSize: 9.5,
                              color: theme.textMuted,
                              fontWeight: '700',
                              letterSpacing: 0.4,
                              marginTop: 2,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {metaParts.join(' · ')}
                          </Text>
                        )}
                        {task.lockedToSession && (
                          <Text style={{ fontSize: 10, color: theme.amber, fontWeight: '700', marginTop: 2 }}>
                            SESSION-LOCKED TASK
                          </Text>
                        )}
                      </View>
                      {!task.done && (
                        <Pressable
                          accessibilityLabel={`Start focus on ${task.title}`}
                          onPress={() => {
                            startFocusSession({
                              label: task.title,
                              mode: 'pomodoro',
                              focusMin: Math.max(5, task.estimatedMinutes || 25),
                              breakMin: 5,
                              cyclesTarget: 1,
                              taskId: task.id,
                            });
                            setSubTab('timer');
                          }}
                          style={{ padding: 6 }}
                        >
                          <Play size={14} color={theme.text} />
                        </Pressable>
                      )}
                      <Pressable onPress={() => deleteTask(task.id)} style={{ padding: 6 }}>
                        <Trash2 size={15} color={theme.textMuted} />
                      </Pressable>
                    </View>
                      </Card>
                    </SwipeableRow>
                  </View>
                );
              })
            )}
          </>
        )}

        {subTab === 'planner' && (
          <>
            <BentoHousing>
              <View style={{ flexDirection: 'row', gap: 1 }}>
                <BentoCell>
                  <IndexLabel index="01" label="BLOCKS TODAY" />
                  <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                    {todayBlocksDone}/{todayBlocks.length}
                  </Text>
                </BentoCell>
                <BentoCell>
                  <IndexLabel index="02" label="HABITS TODAY" />
                  <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                    {habitsDoneToday}/{db.habits.length}
                  </Text>
                </BentoCell>
              </View>
            </BentoHousing>
            <SectionHeader title="Time-Block Day Planner" />
            <Card>
              <TextInput
                value={blockTitle}
                onChangeText={setBlockTitle}
                placeholder="Block title (e.g. Deep Coding)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <View style={styles.inlineAdd}>
                <TextInput
                  value={blockStart}
                  onChangeText={setBlockStart}
                  placeholder="09:00"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Text style={{ color: theme.textMuted }}>→</Text>
                <TextInput
                  value={blockEnd}
                  onChangeText={setBlockEnd}
                  placeholder="10:30"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Plan"
                  compact
                  onPress={() => {
                    if (!blockTitle.trim()) return;
                    const sTime = blockStart.trim() || '09:00';
                    const eTime = blockEnd.trim() || '10:00';
                    const commitPlan = () => {
                      addTimeBlock({
                        date: today,
                        startTime: sTime,
                        endTime: eTime,
                        title: blockTitle.trim(),
                        profileId: null,
                        color: theme.primary,
                      });
                      setBlockTitle('');
                    };
                    const plannerHit = todayBlocks.find(
                      (b) => !b.done && doTimeRangesOverlap(sTime, eTime, b.startTime, b.endTime)
                    );
                    const curDow = new Date().getDay();
                    const ttHit = db.timetableBlocks.find(
                      (b) => b.day === curDow && doTimeRangesOverlap(sTime, eTime, b.startTime, b.endTime)
                    );
                    const hit = plannerHit ?? ttHit;
                    if (hit) {
                      Alert.alert(
                        'Time Overlap Detected',
                        `"${blockTitle.trim()}" (${sTime}–${eTime}) overlaps with "${hit.title}" (${hit.startTime}–${hit.endTime}).`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Add Anyway', onPress: commitPlan },
                        ]
                      );
                      return;
                    }
                    commitPlan();
                  }}
                />
              </View>
            </Card>

            {todayBlocks.length === 0 ? (
              <Card style={[styles.emptyCard, { marginTop: 10 }]}>
                <Calendar size={24} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>Today is open</Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Schedule time blocks for study, deep work, and rest.
                </Text>
              </Card>
            ) : (
              <View style={{ marginTop: 10 }}>
                {todayBlocks.map((b) => (
                  <Card key={b.id} style={{ marginBottom: 8 }}>
                    <View style={styles.taskRow}>
                      <Pressable onPress={() => toggleTimeBlock(b.id)}>
                        {b.done ? (
                          <CheckCircle2 size={20} color={theme.emerald} />
                        ) : (
                          <Circle size={20} color={theme.accent} />
                        )}
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{b.title}</Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11 }}>{b.startTime} – {b.endTime}</Text>
                      </View>
                      <Pressable onPress={() => deleteTimeBlock(b.id)}>
                        <Trash2 size={15} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  </Card>
                ))}
              </View>
            )}

            <SectionHeader title="Habit Tracker" />
            <Card>
              <View style={styles.inlineAdd}>
                <TextInput
                  value={newHabitName}
                  onChangeText={setNewHabitName}
                  placeholder="New daily habit..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Add"
                  compact
                  icon={<Plus size={14} color={theme.primaryText} />}
                  onPress={() => {
                    if (!newHabitName.trim()) return;
                    addHabit(newHabitName.trim());
                    setNewHabitName('');
                  }}
                />
              </View>
            </Card>

            <View style={{ marginTop: 10 }}>
              {db.habits.map((h) => {
                const doneToday = h.completedDates.includes(today);
                return (
                  <Card key={h.id} style={{ marginBottom: 8 }}>
                    <View style={styles.taskRow}>
                      <Pressable onPress={() => toggleHabitToday(h.id)}>
                        {doneToday ? (
                          <CheckCircle2 size={22} color={theme.emerald} />
                        ) : (
                          <Circle size={22} color={theme.textMuted} />
                        )}
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{h.name}</Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                          {h.completedDates.length} day{h.completedDates.length === 1 ? '' : 's'} logged
                        </Text>
                      </View>
                      <Pressable onPress={() => deleteHabit(h.id)}>
                        <Trash2 size={15} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  </Card>
                );
              })}
            </View>
          </>
        )}

        <View style={{ height: 116 }} />
      </ScrollView>
      {zenOpen && <ZenStandbyModal visible={zenOpen} onClose={() => setZenOpen(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  subtitle: { fontSize: 10, fontWeight: '700', letterSpacing: 1.0, marginTop: 3 },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    marginBottom: Spacing.md,
  },
  segItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  timerCard: { alignItems: 'center', paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg, overflow: 'hidden' },
  dialOuter: {
    width: 274,
    height: 274,
    borderRadius: 137,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.lg,
  },
  ringWrap: { alignItems: 'center', justifyContent: 'center' },
  clockText: { fontSize: 50, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -2 },
  clockSub: { fontSize: 11, fontWeight: '600', marginTop: 4 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  modePill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  presetRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  presetChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  cycleInputs: { flexDirection: 'row', gap: 8 },
  smallLabel: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  input: {
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  activeControls: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' },
  activeLockPill: {
    flex: 1,
    height: 46,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  activeLockTxt: { fontSize: 13, fontWeight: '700' },
  cancelIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  soundGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bentoPair: { flexDirection: 'row', gap: 10, marginTop: 0 },
  bentoTile: { flex: 1, padding: 14 },
  bentoTileTitle: { fontSize: 14, fontWeight: '800', marginTop: 10, letterSpacing: -0.2 },
  bentoTileSub: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  soundChip: {
    width: '48.4%',
    padding: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  inlineAdd: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emptyCard: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 12, textAlign: 'center', lineHeight: 17 },
});
