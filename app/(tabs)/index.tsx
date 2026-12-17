import React, { useMemo } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BatteryCharging,
  BellOff,
  BookOpen,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Headphones,
  LayoutGrid,
  Lock,
  Play,
  QrCode,
  Settings,
  SlidersHorizontal,
  Square,
  X,
  Zap,
} from 'lucide-react-native';
import { useFocusLock, useFocusStats } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { QuickCaptureModal } from '@/components/ui/QuickCaptureModal';
import { PeakHeroCard } from '@/components/ui/PeakHeroCard';
import { WeeklyStreakStrip } from '@/components/ui/WeeklyStreakStrip';
import { SwipeSheet } from '@/components/ui/SwipeSheet';
import { MotionView } from '@/components/ui/MotionView';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { ActivityFeed } from '@/components/ui/ActivityFeed';
import { FocusDuelTicket } from '@/components/ui/FocusDuelTicket';
import { MicroSparkline } from '@/components/ui/MicroSparkline';
import { LiveRuleMatrix } from '@/components/ui/LiveRuleMatrix';
import { TimeLeftCard } from '@/components/ui/TimeLeftCard';
import { ChameleonEmblem } from '@/components/ui/ChameleonEmblem';
import { Radius, Spacing } from '@/constants/theme';
import { daysUntilDate, formatClock, formatMinutesCompact, formatRemainingMs, todayKey } from '@/utils/time';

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
  matrix: 'Real-Time Shield Switchboard',
  hubs: 'Pro Suite, Labs & Planner',
  feed: 'Activity Feed & Focus Duel',
};

export default function HomeScreen() {
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [layoutModalOpen, setLayoutModalOpen] = React.useState(false);
  const [intentDraft, setIntentDraft] = React.useState('');
  const [editingIntent, setEditingIntent] = React.useState(false);
  const router = useRouter();
  const {
    theme,
    db,
    timer,
    env,
    nowMs,
    startQuickBlock,
    stopQuickBlock,
    startFocusSession,
    updateSettings,
    toggleTask,
    hapticTap,
  } = useFocusLock();
  const stats = useFocusStats();

  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const goalProgress = Math.min(1, stats.todayFocusSec / Math.max(60, db.settings.dailyGoalMinutes * 60));
  const timerProgress = timer.isRunning
    ? 1 - timer.remainingSec / Math.max(1, timer.totalSec)
    : goalProgress;
  const walletProgress = Math.min(
    1,
    db.settings.walletBalanceSec / Math.max(60, db.settings.dailyWalletCapMin * 60)
  );
  const examCountdown = useMemo(() => {
    if (!db.settings.examDate) return null;
    const daysLeft = daysUntilDate(db.settings.examDate);
    if (daysLeft === null || daysLeft < 0) return null;
    const ramp = daysLeft <= 7 ? 60 : daysLeft <= 14 ? 30 : daysLeft <= 30 ? 15 : 0;
    return { daysLeft, ramp };
  }, [db.settings.examDate]);
  const enabledCount = useMemo(
    () => db.blockedItems.filter((i) => i.isEnabled && !i.isWhitelisted).length,
    [db.blockedItems]
  );
  const activeHero = isQuickActive || timer.isRunning;
  const nextTask = useMemo(() => db.tasks.find((t) => !t.done) ?? null, [db.tasks]);
  const isMinimalHome = !!db.settings.minimalHomeMode;
  const [headerTrayOpen, setHeaderTrayOpen] = React.useState(false);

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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={styles.scroll}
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
                <Text style={[styles.metaLabel, { color: theme.textMuted }]} numberOfLines={1}>
                  {new Date(nowMs).toLocaleTimeString([], { hour12: true, hour: 'numeric', minute: '2-digit' })} · {env.nativeBridgeAvailable ? 'LIVE' : 'OFFLINE'}
                </Text>
              </View>
            </View>
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              height: 36,
              borderRadius: 999,
              borderWidth: 1,
              backgroundColor: theme.surface,
              borderColor: theme.borderStrong,
              overflow: 'hidden',
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Control Center"
              onPress={() => {
                hapticTap('light');
                setHeaderTrayOpen(true);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                height: '100%',
                paddingLeft: 12,
                paddingRight: 10,
              }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor:
                    stats.pendingVaultCount > 0
                      ? theme.primary
                      : isMinimalHome
                        ? theme.emerald
                        : theme.textMuted,
                }}
              />
              <SlidersHorizontal size={13} color={theme.text} />
            </Pressable>
            <View style={{ width: 1, height: 16, backgroundColor: theme.border }} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Settings"
              onPress={() => {
                hapticTap('light');
                router.push('/settings');
              }}
              style={{
                height: '100%',
                paddingLeft: 10,
                paddingRight: 12,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Settings size={13.5} color={theme.textSecondary} />
            </Pressable>
          </View>
        </View>

        {headerTrayOpen && (
          <Modal
            visible
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setHeaderTrayOpen(false)}
          >
          <View
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.8)',
              justifyContent: 'flex-start',
              paddingTop: 56,
              paddingHorizontal: Spacing.md,
            }}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setHeaderTrayOpen(false)} />
            <SwipeSheet onClose={() => setHeaderTrayOpen(false)} showHandle={false}>
            <View
              style={{
                borderRadius: 22,
                borderWidth: 1,
                borderColor: theme.borderStrong,
                backgroundColor: theme.surface,
                overflow: 'hidden',
              }}
            >
              {/* Top Bar */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                  backgroundColor: theme.surfaceAlt,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <PulseDot
                    size={5}
                    active={activeHero || isLockdown}
                    color={isLockdown ? theme.danger : theme.text}
                  />
                  <IndexLabel index="CC" label="CONTROL CENTER" />
                </View>
                <Pressable
                  onPress={() => setHeaderTrayOpen(false)}
                  hitSlop={10}
                  style={{ padding: 2 }}
                >
                  <X size={14} color={theme.textMuted} />
                </Pressable>
              </View>

              {/* Row 1: Theme + Layout */}
              <View
                style={{
                  flexDirection: 'row',
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                }}
              >
                <View
                  style={{
                    flex: 1.4,
                    padding: 13,
                    borderRightWidth: StyleSheet.hairlineWidth,
                    borderRightColor: theme.border,
                  }}
                >
                  <IndexLabel index="01" label="THEME" />
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 3,
                      marginTop: 10,
                      padding: 3,
                      borderRadius: 10,
                      backgroundColor: theme.surfaceAlt,
                      borderWidth: 1,
                      borderColor: theme.border,
                    }}
                  >
                    {(
                      [
                        { id: 'system', label: 'SYS' },
                        { id: 'dark', label: 'DARK' },
                        { id: 'light', label: 'LIGHT' },
                      ] as const
                    ).map((m) => {
                      const active = (db.settings.theme ?? 'system') === m.id;
                      return (
                        <Pressable
                          key={m.id}
                          onPress={() => {
                            hapticTap('light');
                            updateSettings({ theme: m.id });
                          }}
                          style={{
                            flex: 1,
                            paddingVertical: 6,
                            borderRadius: 7,
                            alignItems: 'center',
                            backgroundColor: active ? theme.primary : 'transparent',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 9.5,
                              fontWeight: '900',
                              letterSpacing: 0.4,
                              color: active ? theme.primaryText : theme.textMuted,
                            }}
                          >
                            {m.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    updateSettings({ minimalHomeMode: !isMinimalHome });
                  }}
                  style={{
                    flex: 1,
                    padding: 13,
                    justifyContent: 'space-between',
                    backgroundColor: isMinimalHome ? theme.primary : 'transparent',
                  }}
                >
                  <IndexLabel index="02" label="LAYOUT" inverted={isMinimalHome} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: '900',
                        letterSpacing: 0.2,
                        color: isMinimalHome ? theme.primaryText : theme.text,
                      }}
                    >
                      {isMinimalHome ? 'MINIMAL' : 'FULL'}
                    </Text>
                    <LayoutGrid size={14} color={isMinimalHome ? theme.primaryText : theme.textMuted} />
                  </View>
                </Pressable>
              </View>

              {/* Row 2: Accent Tint */}
              <View
                style={{
                  padding: 13,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                }}
              >
                <IndexLabel index="03" label="ACCENT TINT" />
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                  {(
                    [
                      { id: 'white', label: 'PURE', swatch: theme.isDark ? '#FAFAFA' : '#09090B' },
                      { id: 'emerald', label: 'EMRLD', swatch: '#10B981' },
                      { id: 'cyan', label: 'ICE', swatch: '#38BDF8' },
                      { id: 'amber', label: 'AMBER', swatch: '#F59E0B' },
                      { id: 'crimson', label: 'CRMSN', swatch: '#EF4444' },
                    ] as const
                  ).map((acc) => {
                    const active = (db.settings.accentPreset ?? 'white') === acc.id;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => {
                          hapticTap('light');
                          updateSettings({ accentPreset: acc.id });
                        }}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          paddingVertical: 6,
                          borderRadius: 10,
                          backgroundColor: active ? theme.surfaceAlt : 'transparent',
                        }}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 9,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: active ? 1.5 : 0,
                            borderColor: acc.swatch,
                            marginBottom: 4,
                          }}
                        >
                          <View
                            style={{
                              width: active ? 10 : 11,
                              height: active ? 10 : 11,
                              borderRadius: 6,
                              backgroundColor: acc.swatch,
                              borderWidth: acc.id === 'white' ? 1 : 0,
                              borderColor: 'rgba(128,128,128,0.4)',
                            }}
                          />
                        </View>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 8.5,
                            fontWeight: active ? '900' : '700',
                            letterSpacing: 0.4,
                            color: active ? theme.text : theme.textMuted,
                          }}
                        >
                          {acc.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Row 3: Ruled Footer Actions */}
              <View style={{ flexDirection: 'row' }}>
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    setHeaderTrayOpen(false);
                    router.push({ pathname: '/(tabs)/block', params: { tab: 'vault' } });
                  }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 13,
                    borderRightWidth: StyleSheet.hairlineWidth,
                    borderRightColor: theme.border,
                  }}
                >
                  <BellOff size={13} color={stats.pendingVaultCount > 0 ? theme.text : theme.textMuted} />
                  <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: theme.text }}>
                    {stats.pendingVaultCount > 0 ? `VAULT (${stats.pendingVaultCount})` : 'VAULT'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    setHeaderTrayOpen(false);
                    router.push('/guide' as never);
                  }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 13,
                    borderRightWidth: StyleSheet.hairlineWidth,
                    borderRightColor: theme.border,
                  }}
                >
                  <BookOpen size={13} color={theme.textMuted} />
                  <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: theme.text }}>
                    GUIDE
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    setHeaderTrayOpen(false);
                    router.push('/settings');
                  }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    paddingVertical: 13,
                    backgroundColor: theme.surfaceAlt,
                  }}
                >
                  <Settings size={13} color={theme.text} />
                  <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: theme.text }}>
                    SETTINGS
                  </Text>
                </Pressable>
              </View>
            </View>
            </SwipeSheet>
          </View>
        </Modal>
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
              : 'SHIELD'
          }
          clockText={
            isLockdown
              ? formatRemainingMs(db.settings.lockdownUntil, nowMs)
              : timer.isRunning
              ? formatClock(timer.remainingSec)
              : isQuickActive
              ? formatRemainingMs(db.settings.quickBlockUntil, nowMs)
              : formatMinutesCompact(stats.todayFocusMin)
          }
          subText={
            isLockdown
              ? 'Rules locked until expiry'
              : timer.isRunning
              ? timer.label
              : `${stats.todayDeflected} blocked today`
          }
          progress={timerProgress}
          goalMinutes={db.settings.dailyGoalMinutes}
          enabledRules={enabledCount}
          streakDays={db.streak.current}
          level={stats.level}
          onPressGoal={() => router.push('/(tabs)/stats')}
        />

        {/* Interactive 7-Day Streak Pill Strip */}
        <WeeklyStreakStrip
          weeklyDays={stats.weeklyDays}
          goalMin={db.settings.dailyGoalMinutes}
          streakDays={db.streak.current}
          tasks={db.tasks}
        />

        {/* BENTO ROW 2: Asymmetric Bento Pair — Quick Block Matrix (1.32) + Top 1 Win (1.00) */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'stretch' }}>
          {/* Left: Quick Block 2x2 Key Matrix */}
          <View
            style={{
              flex: 1.32,
              borderRadius: 18,
              padding: 10,
              borderWidth: 1,
              backgroundColor: theme.isDark ? '#0D0D10' : '#EAEAEF',
              borderColor: theme.border,
              justifyContent: 'space-between',
            }}
          >
            <View style={[styles.rowBetween, { marginBottom: 8, paddingHorizontal: 2 }]}>
              <IndexLabel index="QB" label="QUICK BLOCK" />
              <Zap size={11} color={isQuickActive ? theme.text : theme.textMuted} />
            </View>
            {isQuickActive ? (
              <Pressable
                onPress={() => (isLockdown ? router.push('/block-screen') : stopQuickBlock())}
                style={[
                  styles.stopStrip,
                  {
                    minHeight: 74,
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
            ) : (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[15, 30].map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => startQuickBlock(m)}
                      style={({ pressed }) => [
                        styles.wellKey,
                        {
                          height: 36,
                          backgroundColor: pressed ? theme.surfacePressed : theme.surface,
                          borderColor: theme.borderStrong,
                        },
                      ]}
                    >
                      <Text style={[styles.quickTxt, { color: theme.text }]}>{m}M</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    onPress={() => startQuickBlock(60)}
                    style={({ pressed }) => [
                      styles.wellKey,
                      {
                        height: 36,
                        backgroundColor: pressed ? theme.surfacePressed : theme.surface,
                        borderColor: theme.borderStrong,
                      },
                    ]}
                  >
                    <Text style={[styles.quickTxt, { color: theme.text }]}>60M</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/(tabs)/rules')}
                    style={({ pressed }) => [
                      styles.wellKey,
                      {
                        height: 36,
                        backgroundColor: pressed ? theme.surfacePressed : theme.primary,
                        borderColor: theme.primary,
                      },
                    ]}
                  >
                    <Lock size={10} color={theme.primaryText} />
                    <Text style={[styles.quickTxt, { color: theme.primaryText }]}>LOCK</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* Right: Top 1 Win Today */}
          {(() => {
            const today = todayKey();
            const hasTodayIntent =
              db.settings.dailyIntentDate === today && !!db.settings.dailyIntentText?.trim();
            const showInput = !hasTodayIntent || editingIntent;
            return (
              <Card
                flush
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
              </Card>
            );
          })()}
        </View>

        {/* BENTO ROW 2B: Ruled Focus Profile Switcher (100% from SQLite db.profiles) */}
        <View
          style={{
            marginTop: 8,
            flexDirection: 'row',
            borderRadius: 14,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.border,
            overflow: 'hidden',
            gap: 1,
          }}
        >
          {db.profiles.slice(0, 4).map((p) => {
            const active = db.settings.activeProfileId === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => {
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
        </View>

        {/* BENTO ROW 2C: Sculptural 1×3 Instant Focus Keys */}
        {!timer.isRunning && (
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
                  startFocusSession({
                    label: `${p.min}M ${p.label}`,
                    mode: p.min === 25 ? 'pomodoro' : 'custom',
                    focusMin: p.min,
                    breakMin: 5,
                    cyclesTarget: p.min === 25 ? 4 : 1,
                  });
                  router.push('/(tabs)/focus');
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
        )}

        {(() => {
          const sections: Record<string, React.ReactNode> = {
            summary: (
              <MotionView key="summary" delay={40} distance={8}>
        <Card
          flush
          onPress={() => router.push('/(tabs)/stats')}
          style={{ marginTop: 8, flexDirection: 'row', alignItems: 'stretch' }}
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
            ),
            wallet: (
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
                  style={{ flex: 1, justifyContent: 'space-between', minHeight: 98, padding: 15, width: '100%' }}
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

                <Card style={{ flex: 1, justifyContent: 'space-between', minHeight: 108, padding: 15, width: '100%' }}>
                  <View style={styles.rowBetween}>
                    <IndexLabel index="06" label="POWER" />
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
            ),
            trend: (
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
            ),
            actions: (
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
              <Text style={[styles.actionTitle, { color: theme.primaryText }]}>
                {timer.isRunning ? 'Open Timer' : 'Start Focus'}
              </Text>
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
            ),
            time: <TimeLeftCard key="time" />,
            matrix: <LiveRuleMatrix key="matrix" />,
            hubs: (
              <MotionView key="hubs" delay={115} distance={8}>
        <View style={[styles.bentoRow, { marginTop: 8 }]}>
          <Card
            onPress={() => router.push('/pro-hub')}
            style={{ flex: 1, paddingVertical: 14 }}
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
            style={{ flex: 1, paddingVertical: 14 }}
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
          style={{ marginTop: 8, paddingVertical: 14 }}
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
            ),
            feed: (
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
                  ? `Auto ramp: +${examCountdown.ramp}m/day recommended · ${db.settings.examDate}`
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
            ),
          };

          if (isMinimalHome) {
            return (
              <View style={{ gap: 8, marginTop: 2 }}>
                {sections.actions}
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

          return orderedHomeSections
            .filter((id) => !hiddenHomeSet.has(id))
            .map((id) => sections[id]);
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
            <SwipeSheet onClose={() => setLayoutModalOpen(false)} style={{ maxHeight: '78%' }}>
            <Card>
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <IndexLabel index="BENTO" label="HOME LAYOUT EDITOR" />
                <Pressable onPress={() => setLayoutModalOpen(false)} hitSlop={8}>
                  <X size={18} color={theme.textMuted} />
                </Pressable>
              </View>
              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 340 }}>
                <View style={{ gap: 6 }}>
                  {orderedHomeSections.map((id, idx) => {
                    const isHidden = hiddenHomeSet.has(id);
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
                        <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: theme.text }}>
                          {HOME_SECTION_LABELS[id] ?? id}
                        </Text>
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
                  updateSettings({ homeTileOrder: [...DEFAULT_HOME_SECTIONS], hiddenHomeTiles: [] });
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
