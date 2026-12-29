import React, { useMemo } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BatteryCharging,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Moon,
  Play,
  QrCode,
  Settings,
  SlidersHorizontal,
  Square,
  Wind,
  X,
} from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, useNowMs, usePeak, usePeakTimer, usePeakTimerStatus } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { QuickCaptureModal } from '@/components/ui/QuickCaptureModal';
import { PeakHeroCard } from '@/components/ui/PeakHeroCard';
import { WeeklyStreakStrip } from '@/components/ui/WeeklyStreakStrip';
import { SwipeSheet } from '@/components/ui/SwipeSheet';
import { ControlCenterModal } from '@/components/ui/ControlCenterModal';
import { BoxBreathingModal } from '@/components/ui/BoxBreathingModal';
import { ZenStandbyModal } from '@/components/ui/ZenStandbyModal';
import { MotionView } from '@/components/ui/MotionView';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { ActivityFeed } from '@/components/ui/ActivityFeed';
import { FocusDuelTicket } from '@/components/ui/FocusDuelTicket';
import { MicroSparkline } from '@/components/ui/MicroSparkline';
import { LiveRuleMatrix } from '@/components/ui/LiveRuleMatrix';
import { TimeLeftCard } from '@/components/ui/TimeLeftCard';
import { BentoSwimlaneRibbon } from '@/components/ui/BentoSwimlaneRibbon';
import { ChameleonEmblem } from '@/components/ui/ChameleonEmblem';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';
import { daysUntilDate, format12h, formatClock, formatClockTime, formatMinutesCompact, formatRemainingMs, parseHHMM, todayKey } from '@/utils/time';

const DEFAULT_HOME_SECTIONS = [
  'summary',
  'wallet',
  'trend',
  'actions',
  'time',
  'matrix',
  'hubs',
  'feed',
] as const;

const HOME_SECTION_LABELS: Record<string, string> = {
  summary: '01–03 · Focus, Streak & Saved',
  wallet: '04–06 · Wallet, Blocked & Power',
  trend: '07–08 · 7D Trend & Next Task',
  actions: 'Primary Command Bar',
  time: 'Day Clock & Routine Countdown',
  matrix: 'Live Shield Controls',
  hubs: 'Pro Suite, Labs & Planner',
  feed: 'Activity Feed & Focus Duel',
};

const HomeHeaderPulseDot = React.memo(function HomeHeaderPulseDot({
  hasActiveTimetable,
  isQuickActive,
  isLockdown,
}: {
  hasActiveTimetable: boolean;
  isQuickActive: boolean;
  isLockdown: boolean;
}) {
  const timer = usePeakTimerStatus();
  const { theme } = usePeak();
  const activeHero = isQuickActive || timer.isRunning || hasActiveTimetable;
  return (
    <PulseDot
      size={6}
      active={activeHero || isLockdown}
      color={
        isLockdown
          ? theme.danger
          : activeHero
          ? theme.text
          : theme.textMuted
      }
    />
  );
});

const HomeHeroSection = React.memo(function HomeHeroSection({
  activeTimetableInfo,
  enabledCount,
  onPressGoal,
}: {
  activeTimetableInfo: { block: { title: string }; endMs: number } | null;
  enabledCount: number;
  onPressGoal: () => void;
}) {
  const nowMs = useNowMs();
  const timer = usePeakTimer();
  const { db } = usePeak();
  const stats = useFocusStats();

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const activeHero = isQuickActive || timer.isRunning || !!activeTimetableInfo;
  const goalProgress = Math.min(1, stats.todayFocusSec / Math.max(60, db.settings.dailyGoalMinutes * 60));
  const timerProgress = timer.isRunning
    ? 1 - timer.remainingSec / Math.max(1, timer.totalSec)
    : goalProgress;

  return (
    <PeakHeroCard
      activeHero={activeHero}
      isLockdown={isLockdown}
      statusLabel={
        isLockdown
          ? 'LOCKDOWN'
          : timer.isRunning
          ? timer.phase === 'focus'
            ? 'DEEP FOCUS'
            : 'BREAK'
          : isQuickActive
          ? 'QUICK BLOCK'
          : activeTimetableInfo
          ? 'TIMETABLE'
          : 'SHIELD'
      }
      clockText={
        isLockdown
          ? formatRemainingMs(db.settings.lockdownUntil, nowMs)
          : timer.isRunning
          ? formatClock(timer.remainingSec)
          : isQuickActive
          ? formatRemainingMs(db.settings.quickBlockUntil, nowMs)
          : activeTimetableInfo
          ? formatRemainingMs(activeTimetableInfo.endMs, nowMs)
          : formatMinutesCompact(stats.todayFocusMin)
      }
      subText={
        isLockdown
          ? 'Rules locked until expiry'
          : timer.isRunning
          ? timer.label
          : activeTimetableInfo
          ? activeTimetableInfo.block.title
          : `${stats.todayDeflected} blocked today`
      }
      progress={timerProgress}
      goalMinutes={db.settings.dailyGoalMinutes}
      enabledRules={enabledCount}
      streakDays={db.streak.current}
      level={stats.level}
      onPressGoal={onPressGoal}
    />
  );
});

const NextUpBlockAction = React.memo(function NextUpBlockAction({
  blockTitle,
  btnMin,
  isPlanner,
  liveEndMs,
  onNavigateFocus,
}: {
  blockTitle: string;
  btnMin: number;
  isPlanner: boolean;
  liveEndMs: number | null;
  onNavigateFocus: () => void;
}) {
  const timer = usePeakTimer();
  const { theme, startFocusSession, hapticTap } = usePeak();
  const isThisRunning = timer.isRunning && timer.label === blockTitle;
  return (
    <Pressable
      onPress={() => {
        if (isThisRunning) {
          hapticTap('light');
          onNavigateFocus();
          return;
        }
        hapticTap('medium');
        startFocusSession({
          label: blockTitle,
          mode: 'custom',
          focusMin: btnMin,
          breakMin: 5,
          cyclesTarget: 1,
          timetableEndMs: liveEndMs,
          source: isPlanner ? 'planner' : 'timetable',
        });
        onNavigateFocus();
      }}
      style={{
        height: 30,
        borderRadius: 8,
        backgroundColor: isThisRunning ? theme.surfaceAlt : theme.primary,
        borderWidth: isThisRunning ? 1 : 0,
        borderColor: theme.borderStrong,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      }}
    >
      {!isThisRunning && <Play size={10} color={theme.primaryText} />}
      <Text
        style={{
          fontSize: 10,
          fontWeight: '900',
          letterSpacing: 0.6,
          color: isThisRunning ? theme.text : theme.primaryText,
        }}
      >
        {isThisRunning ? `ACTIVE · ${formatClock(timer.remainingSec)}` : `START ${btnMin}M`}
      </Text>
    </Pressable>
  );
});

const InstantFocusKeysRow = React.memo(function InstantFocusKeysRow({
  onStartSession,
  onNavigateFocus,
}: {
  onStartSession: (opts: { label: string; mode: 'pomodoro' | 'custom'; focusMin: number; breakMin: number; cyclesTarget: number }) => void;
  onNavigateFocus: () => void;
}) {
  const timer = usePeakTimerStatus();
  const { theme } = usePeak();
  if (timer.isRunning) return null;
  return (
    <View style={[styles.bentoRow, { marginTop: 8 }]}>
      {[
        { min: 25, num: '25', label: 'POMO', primary: true },
        { min: 45, num: '45', label: 'DEEP', primary: false },
        { min: 90, num: '90', label: 'FOCUS', primary: false },
      ].map((p) => (
        <Card
          key={p.min}
          flush
          inverted={p.primary}
          onPress={() => {
            onStartSession({
              label: `${p.min}M ${p.label}`,
              mode: p.min === 25 ? 'pomodoro' : 'custom',
              focusMin: p.min,
              breakMin: 5,
              cyclesTarget: p.min === 25 ? 4 : 1,
            });
            onNavigateFocus();
          }}
          style={{ flex: p.primary ? 1.32 : 1, paddingVertical: 14, paddingHorizontal: 14 }}
        >
          <View style={styles.rowBetween}>
            <Text
              style={{
                fontSize: 28,
                fontWeight: '900',
                letterSpacing: -1.4,
                fontVariant: ['tabular-nums'],
                color: p.primary ? theme.primaryText : theme.text,
              }}
            >
              {p.num}
            </Text>
            <Play size={11} color={p.primary ? theme.primaryText : theme.textMuted} />
          </View>
          <Text
            style={{
              fontSize: 9,
              fontWeight: '800',
              letterSpacing: 1.2,
              color: p.primary ? theme.primaryText : theme.textMuted,
              opacity: p.primary ? 0.72 : 1,
              marginTop: 2,
            }}
          >
            MIN · {p.label}
          </Text>
        </Card>
      ))}
    </View>
  );
});

const StartFocusActionTitle = React.memo(function StartFocusActionTitle({ color }: { color: string }) {
  const timer = usePeakTimerStatus();
  return (
    <Text style={[styles.actionTitle, { color }]}>
      {timer.isRunning ? 'Open Timer' : 'Start Focus'}
    </Text>
  );
});

const HomeControlCenterModal = React.memo(function HomeControlCenterModal(
  props: Omit<React.ComponentProps<typeof ControlCenterModal>, 'activeHero'> & {
    isQuickActive: boolean;
    hasActiveTimetable: boolean;
  }
) {
  const timer = usePeakTimerStatus();
  const { isQuickActive, hasActiveTimetable, ...rest } = props;
  return (
    <ControlCenterModal
      {...rest}
      activeHero={isQuickActive || timer.isRunning || hasActiveTimetable}
    />
  );
});

export default function HomeScreen() {
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [layoutModalOpen, setLayoutModalOpen] = React.useState(false);
  const layoutScrollTopRef = React.useRef(true);
  const [intentDraft, setIntentDraft] = React.useState('');
  const [editingIntent, setEditingIntent] = React.useState(false);
  const router = useRouter();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const {
    theme,
    db,
    isFocusPhaseRunning,
    env,
    stopQuickBlock,
    startFocusSession,
    updateSettings,
    toggleTask,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const walletProgress = Math.min(
    1,
    db.settings.walletBalanceSec / Math.max(60, db.settings.dailyWalletCapMin * 60)
  );
  const todayDateStr = todayKey(new Date(nowMinBucket * 60_000));
  const examCountdown = useMemo(() => {
    if (!db.settings.examDate) return null;
    const daysLeft = todayDateStr ? daysUntilDate(db.settings.examDate) : null;
    if (daysLeft === null || daysLeft < 0) return null;
    const ramp = daysLeft <= 7 ? 60 : daysLeft <= 14 ? 30 : daysLeft <= 30 ? 15 : 0;
    return { daysLeft, ramp };
  }, [db.settings.examDate, todayDateStr]);
  const enabledCount = useMemo(
    () => db.blockedItems.filter((i) => i.isEnabled && !i.isWhitelisted).length,
    [db.blockedItems]
  );
  const headerClockLabel = useMemo(
    () => formatClockTime(nowMinBucket * 60_000, db.settings.timeFormat === '24h' ? '24h' : '12h'),
    [nowMinBucket, db.settings.timeFormat]
  );
  const activeTimetableInfo = useMemo(() => {
    const now = new Date(nowMinBucket * 60_000);
    const dow = now.getDay();
    const curMin = now.getHours() * 60 + now.getMinutes();
    const found = db.timetableBlocks.find((b) => {
      if (!b.autoBlock || b.day !== dow) return false;
      const s = parseHHMM(b.startTime);
      const e = parseHHMM(b.endTime);
      return s <= e ? curMin >= s && curMin < e : curMin >= s || curMin < e;
    });
    if (!found) return null;
    const eMin = parseHHMM(found.endTime);
    const remMin = Math.max(1, (eMin - curMin + 1440) % 1440);
    return {
      block: found,
      endMs: nowMinBucket * 60_000 + remMin * 60_000,
    };
  }, [db.timetableBlocks, nowMinBucket]);
  const nextUpBentoInfo = useMemo(() => {
    const now = new Date(nowMinBucket * 60_000);
    const curDay = now.getDay();
    const curDateKey = todayKey(now);
    const curHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    type UnifiedSlot = {
      id: string;
      title: string;
      startTime: string;
      endTime: string;
      subtitle: string;
      autoBlock: boolean;
      autoPomodoro: boolean;
      isPlanner: boolean;
    };
    const ttSlots: UnifiedSlot[] = db.timetableBlocks
      .filter((b) => b.day === curDay && b.endTime > curHHMM)
      .map((b) => ({
        id: b.id,
        title: b.title,
        startTime: b.startTime,
        endTime: b.endTime,
        subtitle: b.location || b.category.toUpperCase(),
        autoBlock: !!b.autoBlock,
        autoPomodoro: !!b.autoPomodoro,
        isPlanner: false,
      }));
    const plannerSlots: UnifiedSlot[] = db.timeBlocks
      .filter((b) => b.date === curDateKey && !b.done && b.endTime > curHHMM)
      .map((b) => ({
        id: b.id,
        title: b.title,
        startTime: b.startTime,
        endTime: b.endTime,
        subtitle: 'PLANNER',
        autoBlock: true,
        autoPomodoro: false,
        isPlanner: true,
      }));
    const allUpcoming = [...ttSlots, ...plannerSlots].sort((a, b) =>
      a.startTime.localeCompare(b.startTime)
    );
    const liveMatches = allUpcoming
      .filter((b) => b.startTime <= curHHMM && b.endTime > curHHMM)
      .sort((a, b) => {
        const aScore = (a.autoBlock || a.autoPomodoro ? 2 : 0) + (a.isPlanner ? 1 : 0);
        const bScore = (b.autoBlock || b.autoPomodoro ? 2 : 0) + (b.isPlanner ? 1 : 0);
        return bScore - aScore;
      });
    const liveBlock = liveMatches[0] ?? null;
    const nextBlock = liveBlock ?? allUpcoming[0] ?? null;
    const extraOverlapCount = liveMatches.length > 1 ? liveMatches.length - 1 : 0;
    const ttBlocks = db.timetableBlocks;
    let upNextTt: (typeof ttBlocks)[number] | null = null;
    if (nextBlock && !!liveBlock && !liveBlock.autoBlock && !liveBlock.autoPomodoro) {
      const minStart = parseHHMM(nextBlock.endTime);
      let bestStart = Infinity;
      for (const b of ttBlocks) {
        if (b.day !== curDay) continue;
        const st = parseHHMM(b.startTime);
        if (st >= minStart && st < bestStart) {
          bestStart = st;
          upNextTt = b;
        }
      }
    }
    return { liveBlock, nextBlock, extraOverlapCount, nowMin, upNextTt };
  }, [db.timetableBlocks, db.timeBlocks, nowMinBucket]);
  const nextTask = useMemo(() => db.tasks.find((t) => !t.done) ?? null, [db.tasks]);
  const isMinimalHome = !!db.settings.minimalHomeMode;
  const density = getDensityTokens(db.settings.cardDensity);
  const densityPadH = density.screenPadH;
  const densityGap = density.listGap;
  const [headerTrayOpen, setHeaderTrayOpen] = React.useState(false);
  const [breathOpen, setBreathOpen] = React.useState(false);
  const [zenOpen, setZenOpen] = React.useState(false);
  const [belowFoldReady, setBelowFoldReady] = React.useState(false);
  const handleOpenStats = React.useCallback(() => router.push('/(tabs)/stats'), [router]);

  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setBelowFoldReady(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const orderedHomeSections = useMemo(() => {
    const saved = db.settings.homeTileOrder ?? [];
    const valid = saved.filter((id) => (DEFAULT_HOME_SECTIONS as readonly string[]).includes(id));
    const missing = DEFAULT_HOME_SECTIONS.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  }, [db.settings.homeTileOrder]);

  const hiddenHomeSet = useMemo(
    () => new Set(db.settings.hiddenHomeTiles ?? []),
    [db.settings.hiddenHomeTiles]
  );

  const moveHomeSection = (id: string, dir: -1 | 1) => {
    const list = [...orderedHomeSections];
    const idx = list.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    hapticTap('light');
    updateSettings({ homeTileOrder: list });
  };

  const toggleHomeSectionVisible = (id: string) => {
    const next = new Set(hiddenHomeSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    hapticTap('light');
    updateSettings({ hiddenHomeTiles: Array.from(next) });
  };

  const homeTileSizes = useMemo(() => db.settings.homeTileSizes ?? {}, [db.settings.homeTileSizes]);

  const toggleHomeTileSize = (id: string) => {
    const cur = homeTileSizes[id] ?? '2x1';
    const nextSize: '1x1' | '2x1' = cur === '1x1' ? '2x1' : '1x1';
    hapticTap('light');
    updateSettings({
      homeTileSizes: {
        ...homeTileSizes,
        [id]: nextSize,
      },
    });
  };

  const groupHomeRows = React.useCallback((ids: string[]) => {
    const rows: string[][] = [];
    let pendingHalf: string | null = null;
    for (const id of ids) {
      const sz = homeTileSizes[id] ?? '2x1';
      if (sz === '1x1') {
        if (pendingHalf) {
          rows.push([pendingHalf, id]);
          pendingHalf = null;
        } else {
          pendingHalf = id;
        }
      } else {
        if (pendingHalf) {
          rows.push([pendingHalf]);
          pendingHalf = null;
        }
        rows.push([id]);
      }
    }
    if (pendingHalf) rows.push([pendingHalf]);
    return rows;
  }, [homeTileSizes]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: densityPadH, gap: densityGap },
        ]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {/* Minimal Editorial Top Header */}
        <View style={styles.topBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 8 }}>
            <ChameleonEmblem size={38} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.wordmark, { color: theme.text }]}>PEAK</Text>
              <View style={styles.statusRow}>
                <HomeHeaderPulseDot
                  hasActiveTimetable={!!activeTimetableInfo}
                  isQuickActive={isQuickActive}
                  isLockdown={isLockdown}
                />
                <Text style={[styles.metaLabel, { color: theme.textMuted }]} numberOfLines={1}>
                  {headerClockLabel} · {env.nativeBridgeAvailable ? 'LIVE' : 'OFFLINE'}
                </Text>
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Zen Mode"
              onPress={() => {
                hapticTap('light');
                setZenOpen(true);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                height: 36,
                paddingHorizontal: 10,
                borderRadius: 11,
                borderWidth: 1,
                backgroundColor: pressed ? theme.surfacePressed : theme.surface,
                borderColor: theme.borderStrong,
              })}
            >
              <Moon size={13} color={theme.accent} />
              <Text style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2, color: theme.text }}>
                Zen
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Control Center"
              onPress={() => {
                hapticTap('light');
                setHeaderTrayOpen(true);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                height: 36,
                paddingHorizontal: 11,
                borderRadius: 11,
                borderWidth: 1,
                backgroundColor: pressed ? theme.surfacePressed : theme.surface,
                borderColor: theme.borderStrong,
              })}
            >
              <SlidersHorizontal size={14} color={theme.text} />
              <Text style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2, color: theme.text }}>
                Controls
              </Text>
              {(isMinimalHome || stats.pendingVaultCount > 0) && (
                <View
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 2.5,
                    backgroundColor: stats.pendingVaultCount > 0 ? theme.primary : theme.emerald,
                  }}
                />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Settings"
              onPress={() => {
                hapticTap('light');
                router.push('/settings');
              }}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 11,
                borderWidth: 1,
                backgroundColor: pressed ? theme.surfacePressed : theme.surface,
                borderColor: theme.border,
                alignItems: 'center',
                justifyContent: 'center',
              })}
            >
              <Settings size={15} color={theme.textSecondary} />
            </Pressable>
          </View>
        </View>

        {headerTrayOpen && (
          <HomeControlCenterModal
            onClose={() => setHeaderTrayOpen(false)}
            isQuickActive={isQuickActive}
            hasActiveTimetable={!!activeTimetableInfo}
            isLockdown={isLockdown}
            isMinimalHome={isMinimalHome}
            pendingVaultCount={stats.pendingVaultCount}
            onOpenVault={() => {
              hapticTap('light');
              setHeaderTrayOpen(false);
              setTimeout(() => {
                router.navigate({ pathname: '/(tabs)/block', params: { tab: 'vault' } });
              }, 90);
            }}
            onOpenGuide={() => {
              hapticTap('light');
              setHeaderTrayOpen(false);
              setTimeout(() => {
                router.push('/guide' as never);
              }, 90);
            }}
            onOpenSettings={() => {
              hapticTap('light');
              setHeaderTrayOpen(false);
              setTimeout(() => {
                router.push('/settings');
              }, 90);
            }}
          />
        )}

        {/* Onboarding Setup Strip */}
        {!db.settings.onboardingDone && (
          <Card
            onPress={() => router.push('/onboarding')}
            style={{ marginBottom: 8, paddingVertical: 14 }}
            borderColor={theme.borderStrong}
          >
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.micro, { color: theme.textMuted }]}>SETUP REQUIRED</Text>
                <Text style={[styles.stripTitle, { color: theme.text }]}>
                  Configure daily goal & Android permissions
                </Text>
              </View>
              <ArrowUpRight size={18} color={theme.text} />
            </View>
          </Card>
        )}

        {/* BENTO ROW 1: Signature Peak Architectural Hero Instrument */}
        <HomeHeroSection
          activeTimetableInfo={activeTimetableInfo}
          enabledCount={enabledCount}
          onPressGoal={handleOpenStats}
        />

        {/* Interactive 7-Day Streak Pill Strip */}
        <WeeklyStreakStrip
          weeklyDays={stats.weeklyDays}
          goalMin={db.settings.dailyGoalMinutes}
          streakDays={db.streak.current}
          tasks={db.tasks}
        />

        {/* BENTO ROW 2: Asymmetric Ruled Bento Pair — Next Up Live Slot (1.32) + Top 1 Win (1.00) */}
        <BentoHousing style={{ marginTop: 8 }}>
          <View style={{ flexDirection: 'row', gap: 1, alignItems: 'stretch' }}>
          {/* Left: Live Next Up (Active/Upcoming Timetable + Planner Blocks or Next Task) */}
          {(() => {
            const { liveBlock, nextBlock, extraOverlapCount, nowMin, upNextTt } = nextUpBentoInfo;
            return (
              <BentoCell
                style={{
                  flex: 1.32,
                  padding: 12,
                  justifyContent: 'space-between',
                }}
              >
                <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                  <IndexLabel
                    index="00"
                    label={
                      isQuickActive
                        ? 'QUICK BLOCK'
                        : liveBlock
                          ? !liveBlock.autoBlock && !liveBlock.autoPomodoro
                            ? 'NOW · BREAK'
                            : liveBlock.isPlanner
                              ? 'NOW · PLAN'
                              : 'NOW · CLASS'
                          : 'NEXT UP'
                    }
                  />
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                    {nextBlock
                      ? `${format12h(nextBlock.startTime)}–${format12h(nextBlock.endTime)}`
                      : nextTask
                        ? `${nextTask.estimatedMinutes || 25}M`
                        : 'FREE'}
                  </Text>
                </View>
                {isQuickActive ? (
                  <Pressable
                    onPress={() => (isLockdown ? router.push('/block-screen') : stopQuickBlock())}
                    style={[
                      styles.stopStrip,
                      {
                        minHeight: 68,
                        backgroundColor: isLockdown ? theme.dangerSoft : theme.primary,
                        borderColor: isLockdown ? theme.danger : theme.primary,
                      },
                    ]}
                  >
                    {isLockdown ? (
                      <Lock size={14} color={theme.danger} />
                    ) : (
                      <Square size={12} color={theme.primaryText} />
                    )}
                    <Text style={[styles.stopTxt, { color: isLockdown ? theme.danger : theme.primaryText }]}>
                      {isLockdown ? 'LOCKED · VIEW' : 'STOP BLOCK'}
                    </Text>
                  </Pressable>
                ) : nextBlock ? (() => {
                  const sMin = parseHHMM(nextBlock.startTime);
                  const eMin = parseHHMM(nextBlock.endTime);
                  const remBlockMin = liveBlock
                    ? Math.max(1, (eMin - nowMin + 1440) % 1440 || 1)
                    : Math.max(5, (eMin - sMin + 1440) % 1440 || 25);
                  const btnMin = remBlockMin;
                  const isBreakNow = !!liveBlock && !liveBlock.autoBlock && !liveBlock.autoPomodoro;
                  return (
                    <View style={{ gap: 8 }}>
                      <View>
                        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '900', color: theme.text }}>
                          {nextBlock.title}
                        </Text>
                        <Text numberOfLines={1} style={{ fontSize: 10.5, color: theme.textMuted, marginTop: 2 }}>
                          {extraOverlapCount > 0
                            ? `${nextBlock.subtitle} · +${extraOverlapCount} ALSO NOW`
                            : nextBlock.subtitle}
                        </Text>
                      </View>
                      {isBreakNow ? (
                          <View style={{ gap: 6 }}>
                            {upNextTt && (
                              <Text
                                numberOfLines={1}
                                style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted }}
                              >
                                UP NEXT · {upNextTt.title} ({format12h(upNextTt.startTime)})
                              </Text>
                            )}
                            <Pressable
                              onPress={() => {
                                hapticTap('light');
                                setBreathOpen(true);
                              }}
                              style={{
                                height: 32,
                                borderRadius: 10,
                                backgroundColor: theme.emeraldSoft,
                                borderWidth: 1,
                                borderColor: theme.emerald,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 5,
                              }}
                            >
                              <Wind size={12} color={theme.emerald} />
                              <Text
                                style={{
                                  fontSize: 10,
                                  fontWeight: '900',
                                  letterSpacing: 0.6,
                                  color: theme.emerald,
                                }}
                              >
                                BREATHE · {remBlockMin}M LEFT
                              </Text>
                            </Pressable>
                          </View>
                      ) : (
                      <NextUpBlockAction
                        blockTitle={nextBlock.title}
                        btnMin={btnMin}
                        isPlanner={!!nextBlock.isPlanner}
                        liveEndMs={
                          liveBlock && !nextBlock.isPlanner
                            ? (nowMinBucket + remBlockMin) * 60_000
                            : null
                        }
                        onNavigateFocus={() => router.push('/(tabs)/focus')}
                      />
                      )}
                    </View>
                  );
                })() : nextTask ? (
                  <View style={{ gap: 8 }}>
                    <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: '800', color: theme.text, lineHeight: 18 }}>
                      {nextTask.title}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Pressable
                        onPress={() => {
                          hapticTap('success');
                          toggleTask(nextTask.id);
                        }}
                        style={{
                          flex: 1,
                          height: 30,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceAlt,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>DONE</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          hapticTap('medium');
                          startFocusSession({
                            label: nextTask.title.slice(0, 18).toUpperCase(),
                            mode: 'pomodoro',
                            focusMin: Math.max(5, nextTask.estimatedMinutes || 25),
                            breakMin: 5,
                            cyclesTarget: 1,
                            taskId: nextTask.id,
                            source: 'task',
                          });
                          router.push('/(tabs)/focus');
                        }}
                        style={{
                          flex: 1.2,
                          height: 30,
                          borderRadius: 8,
                          backgroundColor: theme.primary,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                        }}
                      >
                        <Play size={10} color={theme.primaryText} />
                        <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText }}>FOCUS</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: theme.textSecondary, lineHeight: 18 }}>
                      No class or task queued right now.
                    </Text>
                    <Pressable
                      onPress={() => {
                        hapticTap('light');
                        router.push('/(tabs)/focus');
                      }}
                      style={{
                        height: 30,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: theme.borderStrong,
                        backgroundColor: theme.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.5, color: theme.text }}>
                        + QUEUE TASK
                      </Text>
                    </Pressable>
                  </View>
                )}
              </BentoCell>
            );
          })()}

          {/* Right: Top 1 Win Today */}
          {(() => {
            const today = todayKey();
            const hasTodayIntent =
              db.settings.dailyIntentDate === today && !!db.settings.dailyIntentText?.trim();
            const showInput = !hasTodayIntent || editingIntent;
            return (
              <BentoCell
                style={{
                  flex: 1,
                  padding: 12,
                  justifyContent: 'space-between',
                }}
              >
                <View style={styles.rowBetween}>
                  <IndexLabel index="01" label="WIN" />
                  {hasTodayIntent && !editingIntent && (
                    <Pressable
                      onPress={() => {
                        setIntentDraft(db.settings.dailyIntentText ?? '');
                        setEditingIntent(true);
                      }}
                      hitSlop={6}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.textMuted }}>
                        EDIT
                      </Text>
                    </Pressable>
                  )}
                </View>
                {showInput ? (
                  <View style={{ gap: 6, marginTop: 8 }}>
                    <TextInput
                      value={intentDraft}
                      onChangeText={setIntentDraft}
                      placeholder="Today's #1 win..."
                      placeholderTextColor={theme.textMuted}
                      style={{
                        height: 34,
                        borderRadius: 9,
                        borderWidth: 1,
                        borderColor: theme.border,
                        backgroundColor: theme.surfaceAlt,
                        color: theme.text,
                        paddingHorizontal: 9,
                        fontSize: 11.5,
                      }}
                    />
                    <Pressable
                      onPress={() => {
                        const clean = intentDraft.trim();
                        if (!clean) return;
                        updateSettings({ dailyIntentText: clean, dailyIntentDate: today });
                        setIntentDraft('');
                        setEditingIntent(false);
                        hapticTap('success');
                      }}
                      style={{
                        height: 30,
                        borderRadius: 8,
                        backgroundColor: theme.primary,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: theme.primaryText }}>
                        PIN WIN
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={{ marginTop: 8 }}>
                    <Text
                      numberOfLines={3}
                      style={{ color: theme.text, fontSize: 13.5, fontWeight: '800', lineHeight: 18 }}
                    >
                      {db.settings.dailyIntentText}
                    </Text>
                  </View>
                )}
              </BentoCell>
            );
          })()}
          </View>
        </BentoHousing>

        {/* BENTO ROW 2B: Ruled Focus Profile Switcher (100% from SQLite db.profiles) */}
        <BentoHousing
          style={{
            marginTop: 8,
            flexDirection: 'row',
          }}
        >
          {db.profiles.slice(0, 4).map((p) => {
            const active = db.settings.activeProfileId === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => {
                  if (
                    isLockdown ||
                    isQuickActive ||
                    isFocusPhaseRunning ||
                    db.settings.biometricLockEnabled ||
                    (db.settings.parentModeEnabled && !!db.settings.pinHash)
                  ) {
                    hapticTap('warning');
                    Alert.alert(
                      'Profile Protected',
                      'Open Rules to unlock or wait until your active shield or focus session ends.'
                    );
                    return;
                  }
                  hapticTap('light');
                  updateSettings({ activeProfileId: active ? null : p.id });
                }}
                style={{
                  flex: 1,
                  height: 38,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? theme.primary : theme.surface,
                }}
              >
                <Text
                  style={[
                    styles.quickTxt,
                    {
                      fontSize: 9.5,
                      letterSpacing: 1.0,
                      color: active ? theme.primaryText : theme.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {p.name.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </BentoHousing>

        {/* BENTO ROW 2C: Sculptural 1×3 Instant Focus Keys */}
        <InstantFocusKeysRow
          onStartSession={startFocusSession}
          onNavigateFocus={() => router.push('/(tabs)/focus')}
        />

        {(() => {
          const renderSection = (id: string): React.ReactNode => {
            switch (id) {
              case 'summary':
                return (
              <MotionView key="summary" delay={40} distance={8}>
        <Card
          flush
          onPress={() => router.push('/(tabs)/stats')}
          style={{ flexDirection: 'row', alignItems: 'stretch', marginTop: 8 }}
        >
          <View style={[styles.ruledCell, { flex: 1.2 }]}>
            <View style={styles.rowBetween}>
              <IndexLabel index="01" label="FOCUS" />
              <ArrowUpRight size={11} color={theme.textMuted} />
            </View>
            <Text style={[styles.metricNum, { color: theme.text }]}>
              {formatMinutesCompact(stats.todayFocusMin)}
            </Text>
          </View>
          <View style={[styles.cellDivider, { backgroundColor: theme.border }]} />
          <View style={styles.ruledCell}>
            <IndexLabel index="02" label="STREAK" />
            <Text style={[styles.metricNum, { color: theme.text }]}>{db.streak.current}D</Text>
          </View>
          <View style={[styles.cellDivider, { backgroundColor: theme.border }]} />
          <View style={styles.ruledCell}>
            <IndexLabel index="03" label="SAVED" />
            <Text style={[styles.metricNum, { color: theme.text }]}>
              {formatMinutesCompact(stats.totalSavedMin)}
            </Text>
          </View>
        </Card>
        </MotionView>
                );
              case 'wallet':
                return (
              <View key="wallet">
              <MotionView delay={65} distance={8}>
        {(() => {
          const willpowerPct = Math.max(
            0,
            Math.min(
              100,
              Math.round(
                100 -
                  stats.todayDeflected * 5 -
                  stats.todayUnlocked * 12 +
                  stats.todayFocusMin / 3
              )
            )
          );
          const wpStatus =
            willpowerPct >= 80
              ? 'CHARGED'
              : willpowerPct >= 50
              ? 'STEADY'
              : willpowerPct >= 25
              ? 'LOW'
              : 'CRITICAL';
          return (
            <View style={[styles.bentoRow, { marginTop: 8, alignItems: 'stretch' }]}>
              <Card style={{ flex: 1.38, justifyContent: 'space-between', minHeight: 196 }}>
                <DotGridBackdrop spacing={12} opacity={0.65} />
                <View style={styles.rowBetween}>
                  <IndexLabel index="04" label="WALLET" />
                  <Text style={[styles.micro, { color: theme.textSecondary }]}>
                    {db.settings.focusBankEnabled
                      ? `BANK ${db.settings.focusBankBalanceMin || 0}M`
                      : `${db.settings.earnRatioFocusMin}:${db.settings.earnRatioRewardMin}`}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.walletNum, { fontSize: 38, letterSpacing: -1.6, color: theme.text }]}>
                    {formatClock(db.settings.walletBalanceSec)}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                    earned screen time
                  </Text>
                </View>
                <View style={{ gap: 8 }}>
                  <SegmentedMeter value={walletProgress} segments={16} height={6} />
                  {db.settings.focusBankEnabled && (db.settings.focusBankBalanceMin || 0) >= 15 && (
                    <Pressable
                      onPress={() => {
                        const bank = db.settings.focusBankBalanceMin || 0;
                        const take = Math.min(15, bank);
                        updateSettings({
                          focusBankBalanceMin: bank - take,
                          walletBalanceSec: (db.settings.walletBalanceSec || 0) + take * 60,
                        });
                        hapticTap('success');
                      }}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6, color: theme.text }}>
                        WITHDRAW +15M →
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Card>

              <View style={{ flex: 1, gap: 8, alignSelf: 'stretch' }}>
                <Card
                  inverted={stats.todayDeflected > 0}
                  style={{ flex: 1, justifyContent: 'space-between', minHeight: 98, width: '100%' }}
                  onPress={() => router.push('/(tabs)/stats')}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="05" label="BLOCKED" inverted={stats.todayDeflected > 0} />
                    <ArrowUpRight size={13} color={stats.todayDeflected > 0 ? theme.primaryText : theme.textMuted} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                    <Text
                      style={[
                        styles.walletNum,
                        { fontSize: 30, lineHeight: 34, letterSpacing: -1.2, color: stats.todayDeflected > 0 ? theme.primaryText : theme.text },
                      ]}
                    >
                      {stats.todayDeflected}
                    </Text>
                    <Text
                      style={{
                        fontSize: 9.5,
                        fontWeight: '700',
                        letterSpacing: 0.4,
                        color: stats.todayDeflected > 0 ? theme.primaryText : theme.textMuted,
                        opacity: stats.todayDeflected > 0 ? 0.65 : 1,
                      }}
                    >
                      today
                    </Text>
                  </View>
                </Card>

                <Card style={{ flex: 1, justifyContent: 'space-between', minHeight: 108, width: '100%' }}>
                  <View style={styles.rowBetween}>
                    <IndexLabel index="06" label="WILLPOWER" />
                  </View>
                  <Text
                    style={{
                      fontSize: 28,
                      lineHeight: 32,
                      fontWeight: '900',
                      letterSpacing: -1.2,
                      fontVariant: ['tabular-nums'],
                      color: wpStatus === 'CRITICAL' ? theme.danger : theme.text,
                    }}
                  >
                    {willpowerPct}%
                  </Text>
                  <View style={{ gap: 5 }}>
                    <SegmentedMeter value={willpowerPct / 100} segments={10} height={5} />
                    <Text
                      style={{
                        fontSize: 8.5,
                        fontWeight: '800',
                        letterSpacing: 0.9,
                        color: wpStatus === 'CRITICAL' ? theme.danger : theme.textMuted,
                      }}
                      numberOfLines={1}
                    >
                      {wpStatus}
                    </Text>
                  </View>
                </Card>
              </View>
            </View>
          );
        })()}
        </MotionView>

        {/* Exam Countdown Bento Tile (only when configured) */}
        {stats.examDaysLeft !== null && stats.examDaysLeft >= 0 && db.settings.examTitle && (
          <Card style={{ marginTop: 8 }} borderColor={theme.danger}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.micro, { color: theme.danger }]}>EXAM COUNTDOWN</Text>
                <Text style={[styles.stripTitle, { color: theme.text }]}>{db.settings.examTitle}</Text>
              </View>
              <Text style={[styles.examNum, { color: theme.text }]}>{stats.examDaysLeft}D</Text>
            </View>
          </Card>
        )}
              </View>
                );
              case 'trend':
                return (
              <View key="trend" style={[styles.bentoRow, { marginTop: 8 }]}>
          <Card
            style={{ flex: 1.38, justifyContent: 'space-between', minHeight: 112, padding: 15 }}
            onPress={() => router.push('/(tabs)/stats')}
          >
            <View style={[styles.rowBetween, { marginBottom: 8 }]}>
              <IndexLabel index="07" label="7D TREND" />
              <ArrowUpRight size={13} color={theme.textMuted} />
            </View>
            <MicroSparkline data={stats.weeklyDays} goalMin={db.settings.dailyGoalMinutes} />
          </Card>

          <Card
            style={{ flex: 1, justifyContent: 'space-between', minHeight: 112, padding: 15 }}
            onPress={() => {
              if (nextTask) toggleTask(nextTask.id);
              else router.push('/(tabs)/focus');
            }}
          >
            <View style={styles.rowBetween}>
              <IndexLabel index="08" label="NEXT TASK" />
              {nextTask ? (
                <Circle size={14} color={theme.textMuted} />
              ) : (
                <CheckCircle2 size={14} color={theme.textMuted} />
              )}
            </View>
            <View>
              <Text
                style={{ color: theme.text, fontSize: 13, fontWeight: '700', lineHeight: 17 }}
                numberOfLines={2}
              >
                {nextTask ? nextTask.title : 'Queue empty'}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '600', marginTop: 4 }}>
                {nextTask ? 'Tap to complete' : 'Tap to add task'}
              </Text>
            </View>
          </Card>
        </View>
                );
              case 'actions':
                return (
              <Card key="actions" flush style={{ marginTop: 8, flexDirection: 'row', alignItems: 'stretch' }}>
          <Pressable
            onPress={() => router.push('/(tabs)/focus')}
            style={({ pressed }) => ({
              flex: 1.35,
              minHeight: 96,
              padding: 14,
              justifyContent: 'space-between',
              backgroundColor: theme.primary,
              opacity: pressed ? 0.9 : 1,
            })}
          >
            <DotGridBackdrop inverted spacing={12} opacity={0.55} />
            <View style={styles.rowBetween}>
              <Play size={16} color={theme.primaryText} />
              <ArrowUpRight size={15} color={theme.primaryText} />
            </View>
            <View>
              <StartFocusActionTitle color={theme.primaryText} />
              <Text style={[styles.actionSub, { color: theme.primaryText, opacity: 0.65 }]}>
                Pomodoro · Audio
              </Text>
            </View>
          </Pressable>

          <View style={{ width: 1, backgroundColor: theme.border }} />

          <Pressable
            onPress={() => router.push('/unlock-challenge')}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 96,
              padding: 14,
              justifyContent: 'space-between',
              backgroundColor: pressed ? theme.surfacePressed : theme.surface,
            })}
          >
            <View style={styles.rowBetween}>
              <QrCode size={16} color={theme.text} />
              <ArrowUpRight size={14} color={theme.textMuted} />
            </View>
            <View>
              <Text style={[styles.actionTitle, { color: theme.text }]}>Real Key</Text>
              <Text style={[styles.actionSub, { color: theme.textMuted }]}>QR · Steps</Text>
            </View>
          </Pressable>

          <View style={{ width: 1, backgroundColor: theme.border }} />

          <Pressable
            onPress={() => router.push('/sounds')}
            style={({ pressed }) => ({
              flex: 0.95,
              minHeight: 96,
              padding: 14,
              justifyContent: 'space-between',
              backgroundColor: pressed ? theme.surfacePressed : theme.surface,
            })}
          >
            <View style={styles.rowBetween}>
              <Headphones size={16} color={theme.text} />
              <ArrowUpRight size={14} color={theme.textMuted} />
            </View>
            <View>
              <Text style={[styles.actionTitle, { color: theme.text }]}>Audio</Text>
              <Text style={[styles.actionSub, { color: theme.textMuted }]}>Offline</Text>
            </View>
          </Pressable>
        </Card>
                );
              case 'time':
                return (
                  <View key="time" style={{ gap: densityGap }}>
                    <TimeLeftCard />
                    {belowFoldReady && <BentoSwimlaneRibbon />}
                  </View>
                );
              case 'matrix':
                return <LiveRuleMatrix key="matrix" />;
              case 'hubs':
                return (
              <MotionView key="hubs" delay={115} distance={8}>
        <View style={[styles.bentoRow, { marginTop: 8 }]}>
          <Card
            onPress={() => router.push('/pro-hub')}
            style={{ flex: 1 }}
          >
            <View style={styles.rowBetween}>
              <IndexLabel index="PRO" label="SUITE" />
              <ArrowUpRight size={15} color={theme.text} />
            </View>
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '800', marginTop: 6 }}>
              Projects & Health
            </Text>
          </Card>

          <Card
            inverted
            onPress={() => router.push('/futuristic')}
            style={{ flex: 1 }}
          >
            <DotGridBackdrop inverted spacing={12} opacity={0.65} />
            <View style={styles.rowBetween}>
              <IndexLabel index="LABS" label="TOOLS" inverted />
              <ArrowUpRight size={15} color={theme.primaryText} />
            </View>
            <Text style={{ color: theme.primaryText, fontSize: 13, fontWeight: '900', marginTop: 6 }}>
              Peak Labs
            </Text>
          </Card>
        </View>
        <Card
          onPress={() => {
            hapticTap('light');
            router.push('/planner' as never);
          }}
          style={{ marginTop: 8 }}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <IndexLabel index="PLAN" label="TIMETABLE · TASKS" />
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '900', marginTop: 4 }} numberOfLines={1}>
                Study Hub · Planner
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  setCaptureOpen(true);
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: theme.primary,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.primaryText }}>
                  + CAPTURE
                </Text>
              </Pressable>
              <ArrowUpRight size={16} color={theme.textSecondary} />
            </View>
          </View>
        </Card>
        {captureOpen && <QuickCaptureModal visible={captureOpen} onClose={() => setCaptureOpen(false)} />}
        </MotionView>
                );
              case 'feed':
                return !belowFoldReady ? null : (
              <View key="feed">
        {examCountdown && (
          <Card
            inverted
            onPress={() => router.push('/planner')}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <IndexLabel index="EXAM" label="COUNTDOWN LOCK" inverted />
              <Text style={{ fontSize: 15, fontWeight: '900', color: theme.primaryText, marginTop: 2 }} numberOfLines={1}>
                {db.settings.examTitle || 'Target Deadline'}
              </Text>
              <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.primaryText, opacity: 0.78 }}>
                {examCountdown.ramp > 0
                  ? `+${examCountdown.ramp}m/day · ${db.settings.examDate}`
                  : db.settings.examDate}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', paddingLeft: 12 }}>
              <Text style={{ fontSize: 30, fontWeight: '900', color: theme.primaryText, fontVariant: ['tabular-nums'], lineHeight: 32 }}>
                {examCountdown.daysLeft}
              </Text>
              <Text style={{ fontSize: 8.5, fontWeight: '800', letterSpacing: 1, color: theme.primaryText, opacity: 0.75 }}>
                {examCountdown.daysLeft === 1 ? 'DAY LEFT' : 'DAYS LEFT'}
              </Text>
            </View>
          </Card>
        )}

        {/* BENTO ROW 7: Live Activity Log */}
        <ActivityFeed limit={4} />

        {/* BENTO ROW 8: Offline Focus Duel QR Ticket */}
        <View style={{ marginTop: 12 }}>
          <FocusDuelTicket />
        </View>
              </View>
                );
              default:
                return null;
            }
          };

          if (isMinimalHome) {
            return (
              <View style={{ gap: 8, marginTop: 2 }}>
                {renderSection('actions')}
                <Card
                  style={{ justifyContent: 'space-between', minHeight: 96, padding: 15, marginTop: 2 }}
                  onPress={() => {
                    if (nextTask) toggleTask(nextTask.id);
                    else router.push('/(tabs)/focus');
                  }}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="NEXT" label="FOCUS TASK" />
                    {nextTask ? (
                      <Circle size={14} color={theme.textMuted} />
                    ) : (
                      <CheckCircle2 size={14} color={theme.textMuted} />
                    )}
                  </View>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', marginTop: 6 }} numberOfLines={2}>
                    {nextTask ? nextTask.title : 'Queue empty — tap to add task'}
                  </Text>
                </Card>
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    updateSettings({ minimalHomeMode: false });
                  }}
                  style={{
                    alignSelf: 'center',
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.surface,
                    marginTop: 4,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>
                    MINIMAL MODE ON · SHOW ALL TILES
                  </Text>
                </Pressable>
              </View>
            );
          }

          const visibleIds = orderedHomeSections.filter((id) => !hiddenHomeSet.has(id));
          const rows = groupHomeRows(visibleIds);
          return rows.map((row) =>
            row.length === 2 ? (
              <View key={`row-${row[0]}-${row[1]}`} style={{ flexDirection: 'row', gap: densityGap }}>
                <View style={{ flex: 1 }}>{renderSection(row[0])}</View>
                <View style={{ flex: 1 }}>{renderSection(row[1])}</View>
              </View>
            ) : (
              <React.Fragment key={`row-${row[0]}`}>
                {renderSection(row[0])}
              </React.Fragment>
            )
          );
        })()}

        {/* BENTO ROW 7: Telemetry Strip */}
        <Card style={{ marginTop: 8, paddingVertical: 12 }}>
          <View style={styles.telemetryRow}>
            <BatteryCharging size={14} color={env.isCharging ? theme.text : theme.textMuted} />
            <Text style={[styles.telemetryTxt, { color: theme.textSecondary }]}>
              {env.batteryLevel !== null ? `${Math.round(env.batteryLevel * 100)}%` : 'READY'}
              {env.isCharging ? ' CHARGING' : ''}
            </Text>
            <View style={[styles.vDiv, { backgroundColor: theme.borderStrong }]} />
            <Text style={[styles.telemetryTxt, { color: theme.textSecondary }]}>
              {stats.pickupsToday} PICKUPS
            </Text>
            <View style={[styles.vDiv, { backgroundColor: theme.borderStrong }]} />
            <Text style={[styles.telemetryTxt, { color: theme.textSecondary, flex: 1 }]} numberOfLines={1}>
              {env.activeScheduleName ? env.activeScheduleName.toUpperCase() : 'NO ACTIVE SCHEDULE'}
            </Text>
            <Pressable onPress={() => router.push('/block-screen')}>
              <Text style={[styles.testLink, { color: theme.text }]}>SHIELD</Text>
            </Pressable>
          </View>
        </Card>

        {!isMinimalHome && (
          <Pressable
            onPress={() => {
              hapticTap('light');
              setLayoutModalOpen(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              marginTop: 12,
              paddingVertical: 10,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface,
            }}
          >
            <SlidersHorizontal size={12} color={theme.textMuted} />
            <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>
              CUSTOMIZE BENTO LAYOUT
            </Text>
          </Pressable>
        )}

        <View style={{ height: 116 }} />
      </ScrollView>

      {layoutModalOpen && (
        <Modal visible={layoutModalOpen} animationType="fade" transparent onRequestClose={() => setLayoutModalOpen(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', padding: 14 }}>
            <SwipeSheet onClose={() => setLayoutModalOpen(false)} style={{ maxHeight: '78%' }} isScrolledToTopRef={layoutScrollTopRef}>
            <Card>
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <IndexLabel index="LAYOUT" label="HOME CUSTOMIZER" />
                <Pressable onPress={() => setLayoutModalOpen(false)} hitSlop={8}>
                  <X size={18} color={theme.textMuted} />
                </Pressable>
              </View>

              {/* Live Miniature Bento Grid Preview */}
              <View
                style={{
                  padding: 8,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.isDark ? '#070709' : '#EFEFF4',
                  gap: 4,
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontSize: 8.5, fontWeight: '900', letterSpacing: 1, color: theme.textMuted }}>
                  LIVE GRID PREVIEW
                </Text>
                {groupHomeRows(orderedHomeSections.filter((id) => !hiddenHomeSet.has(id))).map((row, rIdx) => (
                  <View key={rIdx} style={{ flexDirection: 'row', gap: 4 }}>
                    {row.map((cellId) => {
                      const isHalf = (homeTileSizes[cellId] ?? '2x1') === '1x1';
                      return (
                        <View
                          key={cellId}
                          style={{
                            flex: 1,
                            height: 18,
                            borderRadius: 5,
                            borderWidth: 1,
                            borderColor: isHalf ? theme.primary : theme.borderStrong,
                            backgroundColor: isHalf ? theme.primarySoft : theme.surfaceAlt,
                            justifyContent: 'center',
                            paddingHorizontal: 6,
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 8, fontWeight: '800', color: isHalf ? theme.accent : theme.textSecondary }}
                          >
                            {isHalf ? '1×1' : '2×1'} · {HOME_SECTION_LABELS[cellId] ?? cellId}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ maxHeight: 300 }}
                scrollEventThrottle={16}
                onScroll={(e) => {
                  layoutScrollTopRef.current = e.nativeEvent.contentOffset.y <= 2;
                }}
              >
                <View style={{ gap: 6 }}>
                  {orderedHomeSections.map((id, idx) => {
                    const isHidden = hiddenHomeSet.has(id);
                    const tileSize = homeTileSizes[id] ?? '2x1';
                    return (
                      <View
                        key={id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 9,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceAlt,
                          opacity: isHidden ? 0.5 : 1,
                        }}
                      >
                        <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: theme.text }} numberOfLines={1}>
                          {HOME_SECTION_LABELS[id] ?? id}
                        </Text>
                        <Pressable
                          onPress={() => toggleHomeTileSize(id)}
                          hitSlop={4}
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 3,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: tileSize === '1x1' ? theme.primary : theme.borderStrong,
                            backgroundColor: tileSize === '1x1' ? theme.primarySoft : theme.surface,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 9.5,
                              fontWeight: '900',
                              color: tileSize === '1x1' ? theme.accent : theme.textSecondary,
                            }}
                          >
                            {tileSize === '1x1' ? '1×1' : '2×1'}
                          </Text>
                        </Pressable>
                        <Pressable onPress={() => moveHomeSection(id, -1)} disabled={idx === 0} hitSlop={6}>
                          <ArrowUp size={15} color={idx === 0 ? theme.borderStrong : theme.textSecondary} />
                        </Pressable>
                        <Pressable
                          onPress={() => moveHomeSection(id, 1)}
                          disabled={idx === orderedHomeSections.length - 1}
                          hitSlop={6}
                        >
                          <ArrowDown
                            size={15}
                            color={idx === orderedHomeSections.length - 1 ? theme.borderStrong : theme.textSecondary}
                          />
                        </Pressable>
                        <Pressable onPress={() => toggleHomeSectionVisible(id)} hitSlop={6}>
                          {isHidden ? (
                            <EyeOff size={15} color={theme.textMuted} />
                          ) : (
                            <Eye size={15} color={theme.text} />
                          )}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
              <Pressable
                onPress={() => {
                  hapticTap('medium');
                  updateSettings({ homeTileOrder: [...DEFAULT_HOME_SECTIONS], hiddenHomeTiles: [], homeTileSizes: {} });
                }}
                style={{
                  marginTop: 12,
                  paddingVertical: 10,
                  borderRadius: 999,
                  backgroundColor: theme.surfaceAlt,
                  borderWidth: 1,
                  borderColor: theme.border,
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.textSecondary }}>
                  RESET DEFAULT LAYOUT
                </Text>
              </Pressable>
            </Card>
            </SwipeSheet>
          </View>
        </Modal>
      )}
      {breathOpen && (
        <BoxBreathingModal visible={breathOpen} onClose={() => setBreathOpen(false)} />
      )}
      {zenOpen && <ZenStandbyModal visible={zenOpen} onClose={() => setZenOpen(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
    paddingHorizontal: 2,
  },
  wordmark: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.8,
    lineHeight: 20,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  topActions: {
    flexDirection: 'row',
    gap: 6,
    flexShrink: 0,
  },
  squareBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeDotTxt: {
    fontSize: 9,
    fontWeight: '900',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  micro: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  stripTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  heroClock: {
    fontSize: 56,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -2.8,
    lineHeight: 58,
  },
  instrumentWell: {
    flexDirection: 'row',
    padding: 5,
    gap: 5,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  wellKey: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  heroSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  ringPct: {
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  ringSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  quickTile: {
    flex: 1,
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickTxt: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  stopStrip: {
    flex: 1,
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stopTxt: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  ruledCell: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 6,
  },
  cellDivider: {
    width: 1,
    marginVertical: 12,
  },
  metricCell: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 6,
  },
  metricNum: {
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.1,
  },
  walletNum: {
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.2,
  },
  meterTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
  },
  examNum: {
    fontSize: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  actionSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  telemetryTxt: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  vDiv: {
    width: 1,
    height: 12,
  },
  testLink: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
});
