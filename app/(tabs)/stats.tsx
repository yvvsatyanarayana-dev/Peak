import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Download,
  FileText,
  Flame,
  ShieldCheck,
  Snowflake,
} from 'lucide-react-native';
import { usePeak, useFocusStats } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleSection, SectionHeader } from '@/components/ui/ToggleRow';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { MotionView, SpecularSweep } from '@/components/ui/MotionView';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import {
  CleanScoreGaugeChart,
  CumulativeFocusChart,
  DeflectionDonutChart,
  DisciplineRadarChart,
  DistractionHeatmap,
  FocusTrendAreaChart,
  FocusVelocityMatrix,
  HourlyProfileChart,
  MonthlyBarChart,
  ProjectBreakdownChart,
  TaskAnalyticsChart,
  WeeklyBarChart,
  YearHeatmapChart,
} from '@/components/ui/Charts';
import { UrgeForecastCard } from '@/components/ui/UrgeForecastCard';
import { TimeThiefCard } from '@/components/ui/TimeThiefCard';
import { SeismographCard } from '@/components/ui/SeismographCard';
import { BlackBoxCard } from '@/components/ui/BlackBoxCard';
import { GhostStreakCard } from '@/components/ui/GhostStreakCard';
import { DistractionGraphCard } from '@/components/ui/DistractionGraphCard';
import { PeakWrappedModal } from '@/components/ui/PeakWrappedModal';
import { FocusProofModal } from '@/components/ui/FocusProofModal';
import { OneiricJournalCard } from '@/components/ui/OneiricJournalCard';
import { HolographicReplayCard } from '@/components/ui/HolographicReplayCard';
import { SpatialMountainCard } from '@/components/ui/SpatialMountainCard';
import { SynapticFocusMap } from '@/components/ui/SynapticFocusMap';
import { computeRelapseForecast } from '@/utils/relapsePredictor';
import { computeFatigueReport } from '@/utils/flowIntelligence';
import { BADGE_DEFINITIONS } from '@/constants/catalog';
import { buildCsvReport, shareTextFile } from '@/services/exportService';
import {
  computeCleanPhoneGrade,
  computePeriodAnalytics,
  generateAdvancedStudyReportPdf,
  ReportPeriod,
} from '@/services/pdfReportService';
import { FocusReceiptCard } from '@/components/ui/FocusReceiptCard';
import { PeakNative } from '@/modules/peak-blocker/src';
import { getDensityTokens, Spacing } from '@/constants/theme';
import { dayShortLabel, formatMinutesCompact, todayKey } from '@/utils/time';

export default function StatsScreen() {
  const { theme, db, timer, nowMs, addBlockedItem, updateSettings, hapticTap, useStreakFreeze: applyStreakFreeze } = usePeak();
  const stats = useFocusStats();
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('week');
  const [showAllCharts, setShowAllCharts] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [topUsedToday, setTopUsedToday] = useState<
    { packageName: string; name: string; minutes: number }[]
  >([]);

  // Let the dock tab switch paint Frame 1 immediately (<16ms), then mount below-the-fold
  // charts and defer native UsageStats/PackageManager query until after entrance animations settle.
  useEffect(() => {
    let cancelled = false;
    let usageTimer: ReturnType<typeof setTimeout> | null = null;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      setShowAllCharts(true);
      usageTimer = setTimeout(() => {
        if (cancelled) return;
        const raw = PeakNative.getUsageStatsToday();
        if (raw.length === 0) return;
        const installed = PeakNative.getInstalledApps();
        const names = new Map(installed.map((a) => [a.packageName, a.name]));
        if (cancelled) return;
        setTopUsedToday(
          raw
            .filter((e) => e.totalTimeMs >= 60_000 && names.has(e.packageName))
            .sort((a, b) => b.totalTimeMs - a.totalTimeMs)
            .slice(0, 6)
            .map((e) => ({
              packageName: e.packageName,
              name: names.get(e.packageName) ?? e.packageName,
              minutes: Math.round(e.totalTimeMs / 60_000),
            }))
        );
      }, 180);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (usageTimer) clearTimeout(usageTimer);
    };
  }, []);

  // Bucket live session to whole minutes so analytics update real-time without 60x/min churn
  const liveFocusMinBucket =
    timer.isRunning && timer.phase === 'focus' ? Math.floor(timer.accumulatedFocusSec / 60) : 0;

  const periodStats = useMemo(
    () => computePeriodAnalytics(db, reportPeriod, liveFocusMinBucket * 60),
    [db, reportPeriod, liveFocusMinBucket]
  );

  const weeklyInsights = useMemo(() => {
    const days = stats.weeklyDays;
    const total7d = days.reduce((s, d) => s + d.focusMin, 0);
    const avg7d = days.length > 0 ? Math.round(total7d / days.length) : 0;
    const goalHits = days.filter((d) => d.focusMin >= db.settings.dailyGoalMinutes).length;
    const bestDay = days.reduce<{ dateKey: string; focusMin: number } | null>(
      (best, cur) => (!best || cur.focusMin > best.focusMin ? cur : best),
      null
    );
    const tip =
      avg7d >= db.settings.dailyGoalMinutes
        ? `Averaging ${avg7d}m/day — above your ${db.settings.dailyGoalMinutes}m goal.`
        : stats.topTriggerApp
          ? `Lock ${stats.topTriggerApp.name} during peak hours to lift your ${avg7d}m/day avg.`
          : `Add one 25m Pomodoro today to raise your ${avg7d}m/day average.`;
    return { avg7d, goalHits, bestDay, tip };
  }, [stats.weeklyDays, stats.topTriggerApp, db.settings.dailyGoalMinutes]);

  const cleanGrade = useMemo(
    () =>
      computeCleanPhoneGrade({
        todayFocusMin: stats.todayFocusMin,
        dailyGoalMin: db.settings.dailyGoalMinutes,
        todayDeflected: stats.todayDeflected,
        todayUnlocked: stats.todayUnlocked,
        todayScrollEvents: db.settings.totalScrollEvents || 0,
      }),
    [stats.todayFocusMin, db.settings.dailyGoalMinutes, stats.todayDeflected, stats.todayUnlocked, db.settings.totalScrollEvents]
  );

  const recentIntentions = useMemo(
    () =>
      db.blockEvents
        .filter((ev) => ev.unlocked && ev.reason && ev.reason.trim().length > 0)
        .slice(0, 6),
    [db.blockEvents]
  );

  const radarAxes = useMemo(
    () => [
      { label: 'FOCUS', value: Math.min(1, stats.todayFocusMin / Math.max(15, db.settings.dailyGoalMinutes)) },
      {
        label: 'SHIELD',
        value: stats.todayBlocksTotal > 0 ? stats.todayDeflected / stats.todayBlocksTotal : 1,
      },
      { label: 'STREAK', value: Math.min(1, db.streak.current / 7) },
      { label: 'CLEAN', value: Math.max(0, 1 - stats.todayUnlocked * 0.2) },
      { label: 'SCROLL', value: Math.max(0, 1 - (db.settings.totalScrollEvents || 0) / 600) },
    ],
    [
      stats.todayFocusMin,
      stats.todayBlocksTotal,
      stats.todayDeflected,
      stats.todayUnlocked,
      db.settings.dailyGoalMinutes,
      db.settings.totalScrollEvents,
      db.streak,
    ]
  );

  const brutalTruths = useMemo(() => {
    const worst = stats.topTriggerApp
      ? `${stats.topTriggerApp.name} led distractions (${stats.topTriggerApp.count}× blocked).`
      : 'No distractions logged yet — keep your streak clean.';
    const danger =
      stats.peakTriggerHour !== null
        ? `Peak distraction hour: ${stats.peakTriggerHour % 12 === 0 ? 12 : stats.peakTriggerHour % 12}:00 ${
            stats.peakTriggerHour >= 12 ? 'PM' : 'AM'
          } — guard that window.`
        : 'No peak urge hour detected yet.';
    let bestDay = stats.weeklyDays[0];
    for (let i = 1; i < stats.weeklyDays.length; i++) {
      if (stats.weeklyDays[i].focusMin > (bestDay?.focusMin ?? -1)) bestDay = stats.weeklyDays[i];
    }
    const bestDayLabel = bestDay
      ? new Date(`${bestDay.dateKey}T12:00:00`).toLocaleDateString([], { weekday: 'long' })
      : '';
    const best =
      bestDay && bestDay.focusMin > 0
        ? `Best focus day: ${bestDayLabel} (${bestDay.focusMin}m deep work).`
        : 'Complete a focus session to reveal your strongest day.';
    return [
      { idx: '01', label: 'WORST APP', text: worst },
      { idx: '02', label: 'DANGER HOUR', text: danger },
      { idx: '03', label: 'BEST DAY', text: best },
    ];
  }, [stats.topTriggerApp, stats.peakTriggerHour, stats.weeklyDays]);

  const handleExportCsv = async () => {
    try {
      const csv = buildCsvReport(db.sessions, db.blockEvents);
      await shareTextFile(`peak-report-${Date.now()}.csv`, csv, 'text/csv');
    } catch {
      Alert.alert('Export Error', 'Could not export CSV report on this device.');
    }
  };

  const handleExportPdf = async () => {
    try {
      await generateAdvancedStudyReportPdf({ db, period: reportPeriod, stats });
    } catch {
      Alert.alert('Export Error', 'Could not generate PDF report on this device.');
    }
  };

  const checkBadge = (metric: string, threshold: number) => {
    if (metric === 'sessions') return stats.totalCompletedSessions >= threshold;
    if (metric === 'streak') return db.streak.best >= threshold;
    if (metric === 'savedMin') return stats.totalSavedMin >= threshold;
    if (metric === 'focusMin') return stats.totalFocusMin >= threshold;
    if (metric === 'deflected') return stats.totalDeflected >= threshold;
    return false;
  };

  const unlockedEventsCount = useMemo(
    () => db.blockEvents.reduce((acc, e) => (e.unlocked ? acc + 1 : acc), 0),
    [db.blockEvents]
  );

  const nowMinBucket = Math.floor(nowMs / 60_000);
  const forecast = useMemo(
    () => computeRelapseForecast(db.blockEvents, db.sessions, nowMinBucket * 60_000),
    [db.blockEvents, db.sessions, nowMinBucket]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={[styles.scroll, { gap: getDensityTokens(db.settings.cardDensity).listGap }]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={{ marginBottom: 4, paddingHorizontal: 2 }}>
          <Text style={[styles.title, { color: theme.text }]}>STATS</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            LV {stats.level} · {stats.xp} XP · ON-DEVICE DATA
          </Text>
        </View>

        <BentoPageHero
          index="SCORE"
          eyebrow="FOCUS SCORE"
          pillText={`LV ${stats.level}`}
          headline={String(stats.focusScore)}
          subtitle={`${stats.xp} XP · ${Math.round(stats.levelProgress * 100)}% to LV ${stats.level + 1}`}
          progress={stats.focusScore / 100}
          rightSlot={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <View style={{ alignItems: 'center', paddingHorizontal: 8 }}>
                <Flame size={13} color={theme.primaryText} />
                <Text style={{ color: theme.primaryText, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 2 }}>
                  {db.streak.best}D
                </Text>
                <Text style={{ color: theme.primaryText, opacity: 0.6, fontSize: 7.5, fontWeight: '800', letterSpacing: 0.8 }}>
                  BEST
                </Text>
              </View>
              <View style={{ alignItems: 'center', paddingHorizontal: 8 }}>
                <Snowflake size={13} color={theme.primaryText} />
                <Text style={{ color: theme.primaryText, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 2 }}>
                  {db.settings.streakFreezesRemaining}
                </Text>
                <Text style={{ color: theme.primaryText, opacity: 0.6, fontSize: 7.5, fontWeight: '800', letterSpacing: 0.8 }}>
                  FREEZE
                </Text>
              </View>
            </View>
          }
          stats={[
            { label: 'SCORE', value: String(stats.focusScore) },
            { label: 'PICKUPS', value: String(stats.pickupsToday) },
            { label: 'MONTH', value: formatMinutesCompact(stats.monthlyFocusMin) },
            { label: 'SAVED', value: formatMinutesCompact(stats.totalSavedMin) },
          ]}
        />
        {db.settings.streakFreezesRemaining > 0 && (
          <View style={{ marginTop: 8 }}>
            <Button
              title={`Use Streak Freeze (${db.settings.streakFreezesRemaining} left)`}
              variant="secondary"
              compact
              fullWidth
              onPress={() => {
                const ok = applyStreakFreeze();
                if (ok) Alert.alert('Streak Protected', 'Today has been marked with a Streak Freeze.');
              }}
            />
          </View>
        )}

        {/* Asymmetric Bento Pair: Trigger Report (1.38) + Inverted Year Total (1.00) */}
        <Animated.View
          entering={FadeInDown.delay(45).springify().damping(22).stiffness(240)}
          style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'stretch' }}
        >
          <Card style={{ flex: 1.38, justifyContent: 'space-between', minHeight: 96 }}>
            <IndexLabel index="01" label="TOP DISTRACTION" />
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900', letterSpacing: -0.4 }} numberOfLines={1}>
              {stats.topTriggerApp
                ? stats.topTriggerApp.name
                : 'Clean slate'}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
              {stats.topTriggerApp
                ? `${stats.topTriggerApp.count}× blocked`
                : 'No triggers logged yet'}
            </Text>
          </Card>
          <Card inverted style={{ flex: 1, justifyContent: 'space-between', minHeight: 96 }}>
            <SpecularSweep inverted />
            <IndexLabel index="02" label="YEAR TOTAL" inverted />
            <Text
              style={{
                color: theme.primaryText,
                fontSize: 28,
                fontWeight: '900',
                letterSpacing: -1.2,
                fontVariant: ['tabular-nums'],
              }}
              numberOfLines={1}
            >
              {formatMinutesCompact(stats.yearlyFocusMin)}
            </Text>
          </Card>
        </Animated.View>

        {/* Weekly Insights Summary */}
        <Animated.View entering={FadeInDown.delay(95).springify().damping(22).stiffness(240)}>
        <Card style={{ marginTop: 8 }}>
          <View style={[styles.rowBetween, { marginBottom: 10 }]}>
            <IndexLabel index="03" label="WEEKLY INSIGHTS" />
            <Badge
              label={`${weeklyInsights.goalHits}/7 GOAL HIT`}
              tone={weeklyInsights.goalHits >= 4 ? 'emerald' : 'muted'}
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted }}>BEST DAY</Text>
              <Text style={{ fontSize: 16, fontWeight: '900', color: theme.text, marginTop: 2 }}>
                {weeklyInsights.bestDay && weeklyInsights.bestDay.focusMin > 0
                  ? `${dayShortLabel(weeklyInsights.bestDay.dateKey).toUpperCase()} · ${weeklyInsights.bestDay.focusMin}m`
                  : 'No data'}
              </Text>
            </View>
            <View style={{ width: 1, backgroundColor: theme.border }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted }}>7D AVG / DAY</Text>
              <Text style={{ fontSize: 16, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                {weeklyInsights.avg7d}m
              </Text>
            </View>
          </View>
          <View style={{ marginTop: 10 }}>
            <SegmentedMeter segments={7} value={weeklyInsights.goalHits / 7} height={4} />
          </View>
          <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 8, lineHeight: 16 }}>
            {weeklyInsights.tip}
          </Text>
        </Card>
        </Animated.View>

        {/* Focus Trend Area Chart */}
        <MotionView delay={70} distance={8}>
        <CollapsibleSection title="7-Day Focus Trend">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <IndexLabel index="C1" label="TREND AREA" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              GOAL {db.settings.dailyGoalMinutes}M
            </Text>
          </View>
          <FocusTrendAreaChart data={stats.weeklyDays} goalMin={db.settings.dailyGoalMinutes} />
        </Card>
        </CollapsibleSection>
        </MotionView>

        {/* Self-Control Ratio Donut */}
        <Animated.View entering={FadeInDown.delay(140).springify().damping(24).stiffness(230)}>
        <CollapsibleSection title="Self-Control Ratio">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <IndexLabel index="C2" label="BLOCKED VS UNLOCKED" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              {stats.totalDeflected} BLOCKED
            </Text>
          </View>
          <DeflectionDonutChart
            deflected={stats.totalDeflected}
            unlocked={unlockedEventsCount}
          />
        </Card>
        </CollapsibleSection>
        </Animated.View>

        {/* Weekly Comparison */}
        <Animated.View entering={FadeInDown.delay(185).springify().damping(24).stiffness(230)}>
        <CollapsibleSection title="Weekly Report (Last 7 Days)">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <IndexLabel index="C3" label="DAILY VOLUME" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              LAST 7 DAYS
            </Text>
          </View>
          <WeeklyBarChart data={stats.weeklyDays} goalMin={db.settings.dailyGoalMinutes} />
          <Text style={[styles.chartFoot, { color: theme.textMuted }]}>
            Daily goal reference: {db.settings.dailyGoalMinutes}m · Solid bars hit your goal
          </Text>
        </Card>
        </CollapsibleSection>
        </Animated.View>

        {/* Project Time Breakdown */}
        <Animated.View entering={FadeInDown.delay(230).springify().damping(24).stiffness(230)}>
        <CollapsibleSection title="Project Time Breakdown">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <IndexLabel index="C4" label="ALLOCATION" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              {db.projects.length} PROJECTS
            </Text>
          </View>
          <ProjectBreakdownChart projects={db.projects} />
        </Card>
        </CollapsibleSection>
        </Animated.View>

        {showAllCharts && (
          <>
        {/* Task Analytics (Live Synced: Focus Suite + Study Hub) */}
        <CollapsibleSection title="Task Execution & Analytics">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 10 }]}>
            <IndexLabel index="C5" label="TASKS · SYNCED" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
              {db.plannerTasks.length} TASKS
            </Text>
          </View>
          <TaskAnalyticsChart tasks={db.plannerTasks} today={todayKey()} />
        </Card>
        </CollapsibleSection>

        {/* 365-Day Focus Heat-Map Calendar */}
        <CollapsibleSection title="Focus Heat-Map (365 Days)">
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 10 }]}>
            <IndexLabel index="C6" label="YEAR GRID" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              52 WEEKS · LIVE
            </Text>
          </View>
          <YearHeatmapChart
            sessions={db.sessions}
            blockEvents={db.blockEvents}
            tasks={db.plannerTasks}
            goalMin={db.settings.dailyGoalMinutes}
          />
        </Card>
        </CollapsibleSection>

        {/* Urge Forecast, Streak Multiplier & Focus Debt Ledger */}
        <CollapsibleSection title="Urge Forecast & Streak Boost">
          <UrgeForecastCard />
        </CollapsibleSection>

        {/* Biggest Time Drains Report */}
        <CollapsibleSection title="Biggest Time Drains">
          <TimeThiefCard />
        </CollapsibleSection>

        {/* 24-Hour Scroll Activity Graph */}
        <CollapsibleSection title="Scroll Activity (24h)">
          <SeismographCard />
        </CollapsibleSection>

        {/* Session Black Box Flight Recorder (#2) */}
        <CollapsibleSection title="Session Recap">
          <BlackBoxCard />
        </CollapsibleSection>

        {/* Ghost Streak Comeback Challenge (#9) */}
        <CollapsibleSection title="Comeback Challenge">
          <GhostStreakCard />
        </CollapsibleSection>

        {/* Cognitive Fatigue Detector (#3) */}
        <CollapsibleSection title="Brain Fatigue Check">
        {(() => {
          const fatigue = computeFatigueReport(db.sessions);
          const warn = fatigue.level === 'BURNOUT RISK' || fatigue.level === 'TIRED';
          return (
            <Card style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="LOAD" label={fatigue.level} />
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '900',
                    fontVariant: ['tabular-nums'],
                    color: fatigue.level === 'BURNOUT RISK' ? theme.danger : theme.text,
                  }}
                >
                  {fatigue.score}%
                </Text>
              </View>
              <SegmentedMeter value={fatigue.score / 100} segments={16} height={6} />
              <Text style={{ fontSize: 11.5, color: warn ? theme.text : theme.textMuted, lineHeight: 16 }}>
                {fatigue.recommendation}
              </Text>
            </Card>
          );
        })()}
        </CollapsibleSection>

        {/* Peak Wrapped 5-Card Story Deck (#9) */}
        <Button
          title="Open Peak Wrapped (5-Card Story)"
          variant="primary"
          fullWidth
          style={{ marginTop: 12 }}
          onPress={() => {
            hapticTap('medium');
            setWrappedOpen(true);
          }}
        />

        {/* Seamless Ruled Completion Rate & Avg Session Strip */}
        <Card flush style={{ flexDirection: 'row', alignItems: 'stretch', marginTop: 8 }}>
          <DotGridBackdrop spacing={14} opacity={0.5} />
          <View style={{ flex: 1, padding: 14 }}>
            <IndexLabel index="RATE" label="COMPLETION" />
            <Text style={{ color: theme.text, fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
              {db.sessions.length === 0
                ? '—'
                : `${Math.round((stats.totalCompletedSessions / db.sessions.length) * 100)}%`}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 2 }}>
              {stats.totalCompletedSessions}/{db.sessions.length} finished
            </Text>
          </View>
          <View style={{ width: 1, backgroundColor: theme.border, marginVertical: 12 }} />
          <View style={{ flex: 1, padding: 14 }}>
            <IndexLabel index="AVG" label="SESSION" />
            <Text style={{ color: theme.text, fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
              {db.sessions.length === 0
                ? '—'
                : `${Math.round(stats.totalFocusMin / db.sessions.length)}m`}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 2 }}>
              average focus length
            </Text>
          </View>
        </Card>

        {/* 24-Hour Peak Distraction Profile */}
        <SectionHeader title="24-Hour Distraction Curve" />
        <Card>
          <HourlyProfileChart matrix={stats.heatmap} />
          <Text style={[styles.chartFoot, { color: theme.textMuted }]}>
            {stats.peakTriggerHour !== null
              ? `Peak distraction hour: ${stats.peakTriggerHour % 12 || 12} ${stats.peakTriggerHour >= 12 ? 'PM' : 'AM'}`
              : 'Highlights your peak distraction hour automatically'}
          </Text>
        </Card>

        {/* Distracted Hours Heatmap */}
        <SectionHeader title="Distracted Hours Heatmap" />
        <Card>
          <DistractionHeatmap matrix={stats.heatmap} maxValue={stats.heatmapMax} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10 }}>
            <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>LOW</Text>
            {(theme.isDark ? ['#171717', '#3F3F46', '#A1A1AA', '#FFFFFF'] : ['#F0F0F2', '#D4D4D8', '#52525B', '#09090B']).map((c) => (
              <View key={c} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c }} />
            ))}
            <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>HIGH</Text>
          </View>
          <Text style={[styles.chartFoot, { color: theme.textMuted }]}>
            {db.blockEvents.length === 0
              ? 'No blocked attempts logged yet — cells light up in real time as Peak intercepts distractions.'
              : `${db.blockEvents.length} total blocked attempt${db.blockEvents.length === 1 ? '' : 's'} mapped by hour & day.`}
          </Text>
        </Card>

        {/* Unlock Reasons Breakdown */}
        {stats.unlockReasons.length > 0 && (
          <>
            <SectionHeader title="Top Unlock Reasons" />
            <Card>
              {stats.unlockReasons.slice(0, 5).map((r) => (
                <View key={r.reason} style={styles.reasonRow}>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600', flex: 1 }}>
                    {r.reason}
                  </Text>
                  <Badge label={`${r.count}x`} tone="amber" />
                </View>
              ))}
            </Card>
          </>
        )}

        {/* Badges */}
        <SectionHeader title="Badges & Achievements" />
        <View style={styles.badgeGrid}>
          {BADGE_DEFINITIONS.map((b) => {
            const unlocked = checkBadge(b.metric, b.threshold);
            return (
              <Card
                key={b.id}
                inverted={unlocked}
                borderColor={unlocked ? theme.primary : theme.border}
                style={{ width: '48.8%', padding: 14, opacity: unlocked ? 1 : 0.6 }}
              >
                <IndexLabel index={unlocked ? 'DONE' : 'LOCK'} label="BADGE" inverted={unlocked} />
                <Text style={{ color: unlocked ? theme.primaryText : theme.text, fontWeight: '800', fontSize: 14, marginTop: 10 }}>
                  {b.title}
                </Text>
                <Text style={{ color: unlocked ? theme.primaryText : theme.textMuted, opacity: unlocked ? 0.68 : 1, fontSize: 11, marginTop: 2 }}>
                  {b.description}
                </Text>
              </Card>
            );
          })}
        </View>

        {/* Daily Clean Phone Grade (S / A / B / C / F) — Ruled Bento Module */}
        <SectionHeader title="Daily Clean Phone Grade" />
        <Card inverted flush style={{ overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
            <View style={{ flex: 1, padding: 16, justifyContent: 'center' }}>
              <IndexLabel index="GRADE" label={cleanGrade.label.toUpperCase()} inverted />
              <Text style={{ color: theme.primaryText, fontSize: 15, fontWeight: '800', marginTop: 6, fontVariant: ['tabular-nums'] }}>
                {cleanGrade.score} / 100
              </Text>
              <Text style={{ color: theme.primaryText, fontSize: 11, marginTop: 4, opacity: 0.72 }}>
                Focus {cleanGrade.focusPct}% · +{cleanGrade.deflectionBonus} deflect · -{cleanGrade.unlockPenalty} unlock · -{cleanGrade.scrollPenalty} scroll
              </Text>
            </View>
            <View
              style={{
                width: 96,
                borderLeftWidth: 1,
                borderLeftColor: theme.isDark ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.2)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.primaryText, fontSize: 48, fontWeight: '900', lineHeight: 52 }}>
                {cleanGrade.grade}
              </Text>
            </View>
          </View>
        </Card>

        {/* Precision Monochrome Arc Gauge & Cumulative Climb */}
        <SectionHeader title="Week / Month / Year Analytics" />
        <View
          style={{
            flexDirection: 'row',
            borderRadius: 14,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.border,
            overflow: 'hidden',
            gap: 1,
            marginBottom: 10,
          }}
        >
          {(['week', 'month', 'year'] as ReportPeriod[]).map((p) => {
            const active = reportPeriod === p;
            return (
              <Pressable
                key={p}
                onPress={() => {
                  hapticTap('light');
                  setReportPeriod(p);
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
                  style={{
                    fontSize: 10,
                    fontWeight: '900',
                    letterSpacing: 1.0,
                    color: active ? theme.primaryText : theme.textSecondary,
                  }}
                >
                  {p.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Card flush style={{ marginBottom: 10, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
            {[
              { lbl: 'FOCUS', val: `${(periodStats.focusMin / 60).toFixed(1)}h` },
              { lbl: 'AVG/DAY', val: `${periodStats.avgPerDayMin}m` },
              { lbl: 'ACTIVE', val: `${periodStats.activeDays}d` },
              { lbl: 'DONE', val: `${periodStats.completionRate}%` },
            ].map((k, idx) => (
              <React.Fragment key={k.lbl}>
                {idx > 0 && <View style={{ width: 1, backgroundColor: theme.border }} />}
                <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11 }}>
                  <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.0, color: theme.textMuted }}>
                    {k.lbl}
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {k.val}
                  </Text>
                </View>
              </React.Fragment>
            ))}
          </View>
        </Card>
        <Card style={{ marginBottom: 10 }}>
          <MonthlyBarChart monthlyMinutes={periodStats.monthlyTotals} />
        </Card>

        <SectionHeader title="Discipline Gauge & 7-Day Climb" />
        <View style={{ gap: 10 }}>
          <Card>
            <CleanScoreGaugeChart
              score={cleanGrade.score}
              grade={cleanGrade.grade}
              label={cleanGrade.label}
            />
          </Card>
          <Card>
            <CumulativeFocusChart data={stats.weeklyDays} />
          </Card>
        </View>

        {/* On-Device Distraction Graph */}
        <SectionHeader title="Distraction Graph" />
        <DistractionGraphCard />

        {/* 5-Axis Discipline Radar & 28-Day Focus Velocity Matrix */}
        <SectionHeader title="Discipline Radar & 28-Day Trend" />
        <View style={{ gap: 10 }}>
          <Card>
            <DisciplineRadarChart axes={radarAxes} />
          </Card>
          <Card>
            <FocusVelocityMatrix sessions={db.sessions} goalMin={db.settings.dailyGoalMinutes} />
          </Card>
        </View>

        {/* Weekly Brutal Truth Insights (#10) */}
        <SectionHeader title="Weekly Brutal Truth" />
        <Card flush style={{ overflow: 'hidden' }}>
          {brutalTruths.map((row, idx) => (
            <View
              key={row.idx}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderTopWidth: idx > 0 ? 1 : 0,
                borderTopColor: theme.border,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '900', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                {row.idx}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 8.5, fontWeight: '800', letterSpacing: 1.1, color: theme.textMuted }}>
                  {row.label}
                </Text>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.text, marginTop: 2 }}>
                  {row.text}
                </Text>
              </View>
            </View>
          ))}
        </Card>

        {/* Streak Recovery Quest (#8) */}
        <SectionHeader title="Streak Recovery Quest" />
        <Card style={{ gap: 10 }}>
          {(() => {
            const active = !!db.settings.streakRecoveryActive;
            const qualified = stats.todayFocusMin >= 90 && stats.todayUnlocked === 0;
            return (
              <>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
                      {active
                        ? 'Quest Active: 90m Focus + 0 Unlocks'
                        : db.streak.current === 0
                        ? 'Repair a broken streak'
                        : 'Recovery Quest on standby'}
                    </Text>
                    <Text style={{ color: active && stats.todayUnlocked > 0 ? theme.danger : theme.textMuted, fontSize: 11, marginTop: 2 }}>
                      {active && stats.todayUnlocked > 0
                        ? `Quest failed today (${stats.todayUnlocked} unlock used) — try again tomorrow.`
                        : `Progress: ${stats.todayFocusMin}/90m today · ${stats.todayUnlocked} temp unlocks`}
                    </Text>
                  </View>
                  <Button
                    title={active ? (qualified ? 'Claim' : 'Cancel') : 'Start Quest'}
                    compact
                    variant={qualified && active ? 'primary' : 'secondary'}
                    onPress={() => {
                      if (!active) {
                        hapticTap('light');
                        updateSettings({ streakRecoveryActive: true, streakRecoveryBest: db.streak.best });
                        return;
                      }
                      if (qualified) {
                        hapticTap('success');
                        updateSettings({
                          streakRecoveryActive: false,
                          streakFreezesRemaining: db.settings.streakFreezesRemaining + 1,
                        });
                        Alert.alert('Quest Complete!', 'Streak recovery shield awarded (+1 Streak Freeze).');
                      } else {
                        updateSettings({ streakRecoveryActive: false });
                      }
                    }}
                  />
                </View>
              </>
            );
          })()}
        </Card>

        {/* Intention Log Audit */}
        <SectionHeader title="Intention Log Audit" />
        <Card>
          {recentIntentions.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              Your stated reasons for temporary unlocks will appear here so you can spot patterns.
            </Text>
          ) : (
            recentIntentions.map((ev) => (
              <View key={ev.id} style={styles.reasonRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{ev.itemName}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>{ev.reason}</Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '700' }}>
                  {new Date(ev.timestamp).toLocaleTimeString([], { hour12: true, hour: 'numeric', minute: '2-digit' })}
                </Text>
              </View>
            ))
          )}
        </Card>

        {/* Top-Used Apps Leaderboard (Real Android UsageStatsManager) */}
        <SectionHeader title="Top-Used Apps Today" />
        <Card style={{ gap: 10 }}>
          {topUsedToday.length === 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                Enable Usage Access to see your real most-used Android apps with 1-tap blocking.
              </Text>
              <Button
                title="Open Usage Access"
                compact
                variant="secondary"
                onPress={() => PeakNative.openPermissionSettings('usageStats')}
              />
            </View>
          ) : (
            topUsedToday.map((app) => {
              const alreadyBlocked = db.blockedItems.some((b) => b.identifier === app.packageName);
              return (
                <View key={app.packageName} style={styles.rowBetween}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{app.name}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 10 }}>{app.minutes} min today</Text>
                  </View>
                  {alreadyBlocked ? (
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '800' }}>BLOCKED</Text>
                  ) : (
                    <Button
                      title="+ Block"
                      compact
                      onPress={() => {
                        hapticTap('success');
                        addBlockedItem({
                          type: 'app',
                          name: app.name,
                          identifier: app.packageName,
                          dailyLimitMin: 30,
                        });
                      }}
                    />
                  )}
                </View>
              );
            })
          )}
        </Card>

        {/* Shareable Focus Receipt Poster */}
        <SectionHeader title="Focus Receipt" />
        <FocusReceiptCard
          todayFocusMin={stats.todayFocusMin}
          dailyGoalMin={db.settings.dailyGoalMinutes}
          deflected={stats.todayDeflected}
          unlocked={stats.todayUnlocked}
          streakDays={db.streak.current}
          scrollAltitudeM={stats.scrollAltitudeMeters}
          grade={cleanGrade.grade}
          score={cleanGrade.score}
        />

        <SectionHeader title="Session Replay" />
        <HolographicReplayCard />

        <SectionHeader title="Mountain Climb" />
        <SpatialMountainCard />

        <SectionHeader title="Distraction Map" />
        <SynapticFocusMap />

        <SectionHeader title="Sleep & Focus Journal" />
        <OneiricJournalCard />

        {/* Distraction Forecast Telemetry Card */}
        <>
          <SectionHeader title="Distraction Forecast" />
              <Card style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <IndexLabel index="AI" label="14-DAY RISK FORECAST" />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '900',
                      color: forecast.riskPct >= 65 ? theme.danger : theme.emerald,
                    }}
                  >
                    {forecast.riskPct}% RISK
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
                  Peak distraction window: <Text style={{ fontWeight: '900', color: theme.text }}>{forecast.dangerHourLabel}</Text> · Top trigger: <Text style={{ fontWeight: '900', color: theme.text }}>{forecast.topTriggerApp}</Text>
                </Text>
              </Card>
            </>

        {/* Export PDF / CSV inside Recessed Instrument Well */}
        <SectionHeader title="Export Reports" />
        <View
          style={{
            flexDirection: 'row',
            gap: 6,
            padding: 5,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.isDark ? '#0D0D10' : '#EAEAEF',
          }}
        >
          <Button
            title={`${reportPeriod === 'week' ? 'Weekly' : reportPeriod === 'month' ? 'Monthly' : 'Annual'} PDF`}
            icon={<FileText size={16} color={theme.primaryText} />}
            onPress={handleExportPdf}
            style={{ flex: 1 }}
          />
          <Button
            title="Export CSV"
            variant="secondary"
            icon={<Download size={16} color={theme.text} />}
            onPress={handleExportCsv}
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ marginTop: 8 }}>
          <Button
            title="Verified Focus Certificate"
            variant="secondary"
            icon={<ShieldCheck size={16} color={theme.emerald} />}
            onPress={() => {
              hapticTap('light');
              setProofOpen(true);
            }}
            fullWidth
          />
        </View>
          </>
        )}

        <View style={{ height: 116 }} />
      </ScrollView>
      {wrappedOpen && (
        <PeakWrappedModal visible={wrappedOpen} onClose={() => setWrappedOpen(false)} />
      )}
      {proofOpen && (
        <FocusProofModal visible={proofOpen} onClose={() => setProofOpen(false)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  subtitle: { fontSize: 10, fontWeight: '700', letterSpacing: 1.0, marginTop: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  levelBadge: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bigNum: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  barTrack: { height: 7, borderRadius: 4, marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  kpiRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  ruledKpi: { flex: 1, alignItems: 'center', paddingVertical: 14, gap: 4 },
  vRule: { width: 1, marginVertical: 12 },
  kpiMini: { flex: 1, alignItems: 'center', paddingVertical: 14, gap: 4 },
  kpiVal: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kpiLbl: { fontSize: 10, fontWeight: '600' },
  chartFoot: { fontSize: 11, marginTop: 8, textAlign: 'center' },
  reasonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
