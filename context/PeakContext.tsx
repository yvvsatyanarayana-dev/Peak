import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, useColorScheme } from 'react-native';
import * as Haptics from 'expo-haptics';
import { applyAccentPreset, CardDensity, DarkTheme, FocusTheme, LightTheme } from '@/constants/theme';
import {
  clearDatabase,
  createInitialSnapshot,
  FocusDatabaseSnapshot,
  loadDatabaseSnapshot,
  loadRuntimeTimerState,
  saveDatabaseSnapshot,
  saveRuntimeTimerState,
} from '@/services/database';
import {
  ApplicationEntry,
  AutomationRule,
  BlockedItem,
  BlockedItemType,
  BlockEvent,
  DailyReview,
  DelayedChange,
  DistractionNote,
  EncryptedVaultItem,
  EnergyLogRecord,
  FlashcardRecord,
  FocusProfile,
  HabitRecord,
  LaunchpadRecord,
  MeetingNote,
  NfcStationRecord,
  PlannerTask,
  ProjectRecord,
  ReadingItem,
  ScheduleRecord,
  SemesterConfig,
  SessionRecord,
  SettingsRecord,
  ShutdownRecord,
  SummitGoalRecord,
  TaskRecord,
  ThesisChapter,
  TimeBlockRecord,
  TimeCapsuleRecord,
  TimetableBlock,
  UnlockMethod,
  VaultNotification,
} from '@/types/models';
import {
  addDaysKey,
  daysUntilDate,
  generateId,
  hasMorningGateCleared,
  isTimeWithinWindow,
  normalizeDomain,
  parseHHMM,
  setTimeFormatPref,
  TimeFormatPref,
  todayKey,
} from '@/utils/time';
import { PeakNative } from '@/modules/peak-blocker/src';
import {
  cancelScheduledNotification,
  configureNotifications,
  dismissLiveFocusNotification,
  scheduleCountdownNotification,
  sendInstantNotification,
  setActiveNotificationSound,
  showLiveFocusNotification,
  syncNightCurfewNotification,
  syncScheduleNotifications,
  syncTimetableNotifications,
  syncWindDownNotification,
} from '@/services/notificationService';
import { soundEngine, SoundPreset } from '@/services/soundEngine';
import { computeRelapseForecast } from '@/utils/relapsePredictor';
import {
  evaluateRuleConditions,
  getRuleActions,
  ruleRequiresLocation,
  sortRulesByPriority,
} from '@/utils/automationEngine';
import { shiftRemainingDayBlocks } from '@/utils/timetableAnalytics';
import { getStreakMultiplier } from '@/utils/urgeForecast';

export interface ActiveTimerState {
  sessionId: string | null;
  label: string;
  mode: 'custom' | 'pomodoro';
  phase: 'focus' | 'break';
  isRunning: boolean;
  isPaused: boolean;
  taskId: string | null;
  profileId: string | null;
  totalSec: number;
  remainingSec: number;
  focusCycleMin: number;
  breakCycleMin: number;
  cyclesTarget: number;
  cyclesCompleted: number;
  startedAt: number | null;
  accumulatedFocusSec: number;
  endAtMs?: number | null;
  timetableEndMs?: number | null;
  source?: 'task' | 'timetable' | 'planner' | 'manual';
}

const IDLE_TIMER: ActiveTimerState = {
  sessionId: null,
  label: 'Deep Focus',
  mode: 'pomodoro',
  phase: 'focus',
  isRunning: false,
  isPaused: false,
  taskId: null,
  profileId: null,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  focusCycleMin: 25,
  breakCycleMin: 5,
  cyclesTarget: 4,
  cyclesCompleted: 0,
  startedAt: null,
  accumulatedFocusSec: 0,
  endAtMs: null,
  source: 'manual',
};

function isSessionLocked(t: ActiveTimerState, dbState: FocusDatabaseSnapshot, now: number): boolean {
  if (!t.isRunning) return false;
  if (t.source === 'timetable') return true;
  return !!(dbState.settings.lockdownActive && dbState.settings.lockdownUntil && dbState.settings.lockdownUntil > now);
}

function applyDailyRolloverToDb(prev: FocusDatabaseSnapshot, dayKey: string): FocusDatabaseSnapshot {
  const needsWalletReset = prev.settings.walletLastResetDate !== dayKey;
  const unusedMin = needsWalletReset ? Math.floor((prev.settings.walletBalanceSec || 0) / 60) : 0;
  const bankCap = prev.settings.focusBankCapMin ?? 120;
  const mult = getStreakMultiplier(prev.streak.current).multiplier;
  const boostedUnusedMin = Math.round(unusedMin * mult);
  const nextBankMin = needsWalletReset && prev.settings.focusBankEnabled
    ? Math.min(bankCap, (prev.settings.focusBankBalanceMin || 0) + boostedUnusedMin)
    : prev.settings.focusBankBalanceMin || 0;

  return {
    ...prev,
    settings: {
      ...prev.settings,
      walletBalanceSec:
        needsWalletReset && prev.settings.focusBankEnabled ? 0 : prev.settings.walletBalanceSec,
      focusBankBalanceMin: nextBankMin,
      walletLastResetDate: dayKey,
      risingFrictionCountToday:
        prev.settings.risingFrictionLastDate === dayKey
          ? prev.settings.risingFrictionCountToday
          : 0,
      risingFrictionLastDate: dayKey,
      todayScrollEvents:
        prev.settings.todayScrollEventsDate === dayKey
          ? prev.settings.todayScrollEvents
          : 0,
      todayScrollEventsDate: dayKey,
    },
    blockedItems: prev.blockedItems.map((it) =>
      it.lastUsageDate === dayKey
        ? it
        : { ...it, usedTodaySec: 0, launchesToday: 0, lastUsageDate: dayKey }
    ),
  };
}

function applyFocusCompletionToSnapshot(
  prev: FocusDatabaseSnapshot,
  session: ActiveTimerState,
  elapsedSec: number,
  completed: boolean,
  completedAtMs: number = Date.now()
): {
  nextDb: FocusDatabaseSnapshot;
  earnedSec: number;
  streakCurrent: number;
} {
  const today = todayKey(new Date(completedAtMs));
  const focusMinEarnedBasis = Math.floor(elapsedSec / 60);
  const ratioFocus = Math.max(1, prev.settings.earnRatioFocusMin || 30);
  const rewardMin = Math.max(1, prev.settings.earnRatioRewardMin || 5);
  const earnedMin = (elapsedSec / (ratioFocus * 60)) * rewardMin;
  const maxWalletSec = Math.max(60, (prev.settings.dailyWalletCapMin || 120) * 60);
  const earnedSec = Math.round(earnedMin * 60);
  const newWalletSec = Math.min(maxWalletSec, prev.settings.walletBalanceSec + earnedSec);

  const newSession: SessionRecord = {
    id: session.sessionId ?? generateId('sess'),
    profileId: session.profileId,
    taskId: session.taskId,
    label: session.label,
    mode: session.mode,
    plannedMinutes: Math.round(session.totalSec / 60),
    focusCycleMin: session.focusCycleMin,
    breakCycleMin: session.breakCycleMin,
    cyclesTarget: session.cyclesTarget,
    cyclesCompleted: session.cyclesCompleted + (completed ? 1 : 0),
    startTime: session.startedAt ?? completedAtMs - elapsedSec * 1000,
    endTime: completedAtMs,
    elapsedSec,
    completed,
    earnedWalletSec: earnedSec,
  };

  const todayFocusSec =
    prev.sessions
      .filter((s) => todayKey(new Date(s.startTime)) === today)
      .reduce((acc, s) => acc + s.elapsedSec, 0) + elapsedSec;
  const goalSec = prev.settings.dailyGoalMinutes * 60;
  let streak = prev.streak;
  if (todayFocusSec >= Math.min(goalSec, 60 * 5) && streak.lastDate !== today) {
    const yesterday = addDaysKey(today, -1);
    const nextCurrent =
      streak.lastDate === yesterday || streak.frozenDates.includes(yesterday)
        ? streak.current + 1
        : 1;
    streak = {
      ...streak,
      current: nextCurrent,
      best: Math.max(streak.best, nextCurrent),
      lastDate: today,
    };
  }

  const updatedVault = completed
    ? prev.vaultNotifications.map((v) => ({ ...v, released: true }))
    : prev.vaultNotifications;

  const walletTx =
    earnedSec > 0
      ? [
          {
            id: generateId('wtx'),
            deltaSec: earnedSec,
            reason: `Earned from ${session.label}`,
            timestamp: completedAtMs,
          },
          ...prev.walletTransactions,
        ]
      : prev.walletTransactions;

  const nextDebtMin = Math.max(0, (prev.settings.focusDebtMin ?? 0) - focusMinEarnedBasis);

  const updatedPlannerTasks = session.taskId
    ? prev.plannerTasks.map((pt) =>
        pt.id === session.taskId
          ? { ...pt, focusSecondsSpent: (pt.focusSecondsSpent ?? 0) + elapsedSec }
          : pt
      )
    : prev.plannerTasks;

  return {
    nextDb: {
      ...prev,
      settings: {
        ...prev.settings,
        walletBalanceSec: newWalletSec,
        focusDebtMin: nextDebtMin,
      },
      sessions: [newSession, ...prev.sessions],
      plannerTasks: updatedPlannerTasks,
      streak,
      vaultNotifications: updatedVault,
      walletTransactions: walletTx,
    },
    earnedSec,
    streakCurrent: streak.current,
  };
}

export interface LiveEnvironmentState {
  isCharging: boolean;
  batteryLevel: number | null; // 0..1
  activeScheduleId: string | null;
  activeScheduleName: string | null;
  nativeBridgeAvailable: boolean;
  isWalking: boolean;
  ambientLux: number | null;
}

export interface CelebrationBannerState {
  id: string;
  xpEarned: number;
  earnedMin: number;
  streakDays: number;
  level: number;
  leveledUp: boolean;
}

interface PeakContextValue {
  hydrated: boolean;
  theme: FocusTheme;
  db: FocusDatabaseSnapshot;
  liveFocusMinBucket: number;
  env: LiveEnvironmentState;
  celebration: CelebrationBannerState | null;
  dismissCelebration: () => void;
  soundPreset: SoundPreset;
  setSoundPreset: (preset: SoundPreset) => void;
  hapticTap: (kind?: 'light' | 'medium' | 'success' | 'warning' | 'error') => void;

  // Settings & Commitment
  updateSettings: (patch: Partial<SettingsRecord>) => void;
  startQuickBlock: (minutes: number) => void;
  stopQuickBlock: () => void;
  startLockdown: (minutes: number) => void;
  useStreakFreeze: () => boolean;
  queueDelayedChange: (change: Omit<DelayedChange, 'id' | 'applied' | 'cancelled' | 'createdAt' | 'executeAfter'> & { delayHours?: number }) => void;
  cancelDelayedChange: (id: string) => void;

  // Blocked items
  addBlockedItem: (input: {
    type: BlockedItemType;
    name: string;
    identifier: string;
    category?: string;
    dailyLimitMin?: number;
    launchLimit?: number;
    sessionCapMin?: number;
    blockReels?: boolean;
    blockExplore?: boolean;
    isWhitelisted?: boolean;
  }) => BlockedItem;
  updateBlockedItem: (id: string, patch: Partial<BlockedItem>) => void;
  removeBlockedItem: (id: string) => void;
  grantTempUnlock: (id: string, minutes: number, method: UnlockMethod, reason: string) => void;
  logBlockEvent: (event: Omit<BlockEvent, 'id' | 'timestamp'>) => void;

  // Profiles, Schedules, Automation
  addProfile: (profile: Omit<FocusProfile, 'id' | 'createdAt' | 'isSystem'>) => void;
  updateProfile: (id: string, patch: Partial<FocusProfile>) => void;
  deleteProfile: (id: string) => void;
  addSchedule: (sch: Omit<ScheduleRecord, 'id' | 'createdAt'>) => void;
  updateSchedule: (id: string, patch: Partial<ScheduleRecord>) => void;
  deleteSchedule: (id: string) => void;
  addAutomationRule: (rule: Omit<AutomationRule, 'id' | 'createdAt' | 'lastTriggeredAt'>) => void;
  updateAutomationRule: (id: string, patch: Partial<AutomationRule>) => void;
  deleteAutomationRule: (id: string) => void;

  // Focus Timer & Tasks
  isTimerLocked: boolean;
  isFocusPhaseRunning: boolean;
  startFocusSession: (opts: {
    label: string;
    mode: 'custom' | 'pomodoro';
    focusMin: number;
    breakMin?: number;
    cyclesTarget?: number;
    taskId?: string | null;
    profileId?: string | null;
    timetableEndMs?: number | null;
    source?: 'task' | 'timetable' | 'planner' | 'manual';
  }) => void;
  pauseFocusSession: () => void;
  resumeFocusSession: () => void;
  completeFocusSession: () => void;
  cancelFocusSession: () => void;
  extendFocusSession: (minutes: number) => void;
  addTask: (title: string, estimatedMinutes?: number, lockedToSession?: boolean) => TaskRecord;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;

  // Habits & Planner
  addHabit: (name: string, color?: string) => void;
  toggleHabitToday: (id: string) => void;
  deleteHabit: (id: string) => void;
  addTimeBlock: (block: Omit<TimeBlockRecord, 'id' | 'createdAt' | 'done'>) => void;
  toggleTimeBlock: (id: string) => void;
  deleteTimeBlock: (id: string) => void;

  // Wallet & Vault
  addWalletSeconds: (deltaSec: number, reason: string) => void;
  spendWalletSeconds: (seconds: number, reason: string) => boolean;
  releaseVaultNotifications: () => void;
  clearVaultNotifications: () => void;
  pushVaultNotification: (n: Omit<VaultNotification, 'id' | 'timestamp' | 'released'>) => void;

  // Professional Work Tools (Section 4C)
  addProject: (name: string) => void;
  addProjectFocusSeconds: (id: string, deltaSec: number) => void;
  deleteProject: (id: string) => void;
  addDistractionNote: (text: string) => void;
  toggleDistractionNote: (id: string) => void;
  deleteDistractionNote: (id: string) => void;
  saveDailyReview: (review: Omit<DailyReview, 'updatedAt'>) => void;

  // Futuristic & Productive Suite (Section 6)
  addFlashcard: (front: string, back: string) => void;
  reviewFlashcard: (id: string, remembered: boolean) => void;
  deleteFlashcard: (id: string) => void;
  addTimeCapsule: (title: string, message: string, targetFocusHours: number) => void;
  unlockTimeCapsule: (id: string) => void;
  deleteTimeCapsule: (id: string) => void;
  addSummitGoal: (title: string, campTitles: string[]) => void;
  toggleSummitCamp: (goalId: string, campId: string) => void;
  deleteSummitGoal: (id: string) => void;
  addLaunchpad: (input: Omit<LaunchpadRecord, 'id' | 'createdAt'>) => void;
  runLaunchpad: (id: string) => void;
  deleteLaunchpad: (id: string) => void;
  addNfcStation: (input: Omit<NfcStationRecord, 'id' | 'createdAt'>) => void;
  deleteNfcStation: (id: string) => void;
  rateSessionEnergy: (rating: number, sessionId?: string | null) => void;
  saveShutdownRitual: (topThree: string[]) => number;
  autoScheduleTimeBlocks: () => number;
  incrementScrollEvents: (delta?: number) => void;
  startTwoMinuteFocus: (label?: string) => void;

  // Section 7: Graduate Student Planner
  addTimetableBlock: (block: Omit<TimetableBlock, 'id' | 'createdAt'>) => void;
  importTimetableBlocks: (
    blocks: Omit<TimetableBlock, 'id' | 'createdAt'>[],
    opts?: { replaceExisting?: boolean }
  ) => number;
  toggleTimetableBlockDone: (id: string, dateKey?: string) => void;
  shiftTodayTimetable: (shiftMin: number) => number;
  saveTimetablePreset: (name: string) => void;
  applyTimetablePreset: (presetId: string) => number;
  deleteTimetablePreset: (presetId: string) => void;
  updateTimetableBlock: (id: string, patch: Partial<TimetableBlock>) => void;
  deleteTimetableBlock: (id: string) => void;
  updateSemesterConfig: (patch: Partial<SemesterConfig>) => void;
  addPlannerTask: (task: Omit<PlannerTask, 'id' | 'createdAt' | 'focusSecondsSpent'>) => PlannerTask;
  updatePlannerTask: (id: string, patch: Partial<PlannerTask>) => void;
  deletePlannerTask: (id: string) => void;
  togglePlannerSubtask: (taskId: string, subtaskId: string) => void;
  rescueMissedPlannerTasks: () => number;
  addThesisChapter: (input: Omit<ThesisChapter, 'id'>) => void;
  updateThesisChapter: (id: string, patch: Partial<ThesisChapter>) => void;
  deleteThesisChapter: (id: string) => void;
  addMeetingNote: (note: Omit<MeetingNote, 'id' | 'createdAt'>) => void;
  convertMeetingActionToTask: (noteId: string, actionId: string) => void;
  deleteMeetingNote: (id: string) => void;
  addReadingItem: (item: Omit<ReadingItem, 'id' | 'createdAt'>) => void;
  updateReadingItem: (id: string, patch: Partial<ReadingItem>) => void;
  deleteReadingItem: (id: string) => void;
  addApplicationEntry: (entry: Omit<ApplicationEntry, 'id' | 'createdAt'>) => void;
  updateApplicationEntry: (id: string, patch: Partial<ApplicationEntry>) => void;
  deleteApplicationEntry: (id: string) => void;
  addSkillEntry: (name: string, goalMin?: number) => void;
  logSkillMinutes: (id: string, deltaMin: number) => void;
  deleteSkillEntry: (id: string) => void;
  setVaultVerifierHash: (hash: string | null) => void;
  upsertEncryptedVaultItem: (item: EncryptedVaultItem) => void;
  deleteEncryptedVaultItem: (id: string) => void;
  resetEncryptedVault: () => void;

  // Data Backup / Restore / Reset
  restoreSnapshot: (snapshot: FocusDatabaseSnapshot) => Promise<void>;
  resetAllData: () => Promise<void>;
}

export interface PeakThemeContextValue {
  theme: FocusTheme;
  cardDensity: CardDensity | undefined;
  timeFormat: TimeFormatPref;
  hapticTap: (kind?: 'light' | 'medium' | 'success' | 'warning' | 'error') => void;
}

export interface PeakTimerStatusValue {
  isRunning: boolean;
  isPaused: boolean;
  phase: 'focus' | 'break';
  label: string;
  totalSec: number;
  remMin: number;
  elapsedMin: number;
}

const PeakContext = createContext<PeakContextValue | null>(null);
const PeakThemeContext = createContext<PeakThemeContextValue | null>(null);
const PeakNowContext = createContext<number>(Date.now());
const PeakNowMinContext = createContext<number>(Math.floor(Date.now() / 60_000));
const PeakTimerContext = createContext<ActiveTimerState>(IDLE_TIMER);
const PeakTimerStatusContext = createContext<PeakTimerStatusValue>({
  isRunning: false,
  isPaused: false,
  phase: 'focus',
  label: 'Deep Focus',
  totalSec: 1500,
  remMin: 0,
  elapsedMin: 0,
});
const PeakStatsContext = createContext<ReturnType<typeof computeFocusStatsValue> | null>(null);

export const PeakProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [hydrated, setHydrated] = useState(false);
  const [db, setDb] = useState<FocusDatabaseSnapshot>(createInitialSnapshot);
  const [timer, setTimer] = useState<ActiveTimerState>(IDLE_TIMER);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [soundPreset, setSoundPresetState] = useState<SoundPreset>('off');
  const [celebration, setCelebration] = useState<CelebrationBannerState | null>(null);
  const dismissCelebration = useCallback(() => setCelebration(null), []);
  const [env, setEnv] = useState<LiveEnvironmentState>({
    isCharging: false,
    batteryLevel: null,
    activeScheduleId: null,
    activeScheduleName: null,
    nativeBridgeAvailable: PeakNative.isAvailable(),
    isWalking: false,
    ambientLux: null,
  });

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dbRef = useRef(db);
  const timerRef = useRef(timer);
  const envRef = useRef(env);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);
  useEffect(() => {
    envRef.current = env;
  }, [env]);
  const appActiveRef = useRef(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const lastTickWallRef = useRef<number>(0);
  const lastUsagePollRef = useRef(0);
  const lastGeoPollRef = useRef(0);
  const lastNativeDrainRef = useRef(0);
  const lastMountainProgressRef = useRef(-1);
  const lastUiNowRef = useRef<number>(0);
  const lastAutoBlockIdRef = useRef<string | null>(null);
  const lastAutoDndRef = useRef<boolean>(false);
  const cachedTtAutoActiveRef = useRef<boolean>(false);
  const lastNotifiedTtBlockRef = useRef<string | null>(null);
  const lastAutoPomodoroTtIdRef = useRef<string | null>(null);
  const lastPrepNotifiedTtKeyRef = useRef<string | null>(null);
  const autoPausedForSafeAppRef = useRef<boolean>(false);
  const lastBreakCoachMinRef = useRef<number>(0);
  const lastWindDownDateRef = useRef<string>('');
  const lastNativeSyncJsonRef = useRef<string>('');
  const lastSyncedDayRef = useRef<string>(todayKey());
  const lastWallSeenRef = useRef<number>(0);
  const systemSchemeRef = useRef(systemScheme);
  systemSchemeRef.current = systemScheme;
  const calendarBusyActiveRef = useRef<boolean>(false);
  const calendarBusyEndMsRef = useRef<number>(0);
  const lastCalendarPollRef = useRef<number>(0);
  const scheduledFinishNotifIdRef = useRef<string | null>(null);
  const lastRelapseArmKeyRef = useRef<string>('');
  const totalFocusHrsRef = useRef<number>(0);
  const startFocusSessionRef = useRef<((opts: {
    label: string;
    mode: 'custom' | 'pomodoro';
    focusMin: number;
    breakMin?: number;
    cyclesTarget?: number;
    taskId?: string | null;
    profileId?: string | null;
    timetableEndMs?: number | null;
  }) => void) | null>(null);

  useEffect(() => {
    const now = Date.now();
    if (lastTickWallRef.current === 0) lastTickWallRef.current = now;
    if (lastUiNowRef.current === 0) lastUiNowRef.current = now;
    if (lastWallSeenRef.current === 0) lastWallSeenRef.current = now;
  }, []);
  const quickBlockNotifIdRef = useRef<string | null>(null);

  const clearQuickBlockNotif = useCallback(() => {
    const id = quickBlockNotifIdRef.current;
    quickBlockNotifIdRef.current = null;
    if (id) {
      cancelScheduledNotification(id).catch(() => {});
    }
  }, []);

  const clearScheduledFinishNotif = useCallback(() => {
    const id = scheduledFinishNotifIdRef.current;
    scheduledFinishNotifIdRef.current = null;
    if (id) {
      cancelScheduledNotification(id).catch(() => {});
    }
    dismissLiveFocusNotification().catch(() => {});
  }, []);

  // 1. Hydrate from SQLite / localStorage on launch
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loaded, runtime] = await Promise.all([
        loadDatabaseSnapshot(),
        loadRuntimeTimerState<ActiveTimerState>().catch(() => null),
      ]);
      if (!mounted) return;
      // Daily rollover check
      const today = todayKey();
      let patched = loaded;
      if (loaded.settings.walletLastResetDate !== today) {
        patched = applyDailyRolloverToDb(loaded, today);
      }
      // Clock Tamper Guard across app restarts: compare current wall clock against persisted runtime timestamp
      const prevSavedWall = runtime?.savedAtMs ?? 0;
      const nowHydrate = Date.now();
      if (prevSavedWall > lastWallSeenRef.current) {
        lastWallSeenRef.current = prevSavedWall;
      }
      if (
        patched.settings.clockTamperGuard &&
        (patched.settings.lockdownActive ||
          patched.settings.quickBlockActive ||
          patched.settings.nightCurfewEnabled ||
          patched.settings.morningDopamineGateEnabled ||
          patched.settings.earnedOnlyAccessEnabled) &&
        nowHydrate + 10 * 60_000 < prevSavedWall
      ) {
        const penaltyUntil = Math.max(patched.settings.quickBlockUntil ?? 0, nowHydrate + 15 * 60 * 1000);
        PeakNative.setQuickBlock(penaltyUntil);
        patched = {
          ...patched,
          settings: {
            ...patched.settings,
            quickBlockActive: true,
            quickBlockUntil: penaltyUntil,
          },
        };
      }
      // One-time seamless sync so Focus Suite (tasks) & Study Hub (plannerTasks) always match
      const taskIdSet = new Set(patched.tasks.map((t) => t.id));
      const plannerIdSet = new Set(patched.plannerTasks.map((t) => t.id));
      const backfilledTasks = [
        ...patched.tasks,
        ...patched.plannerTasks
          .filter((pt) => !taskIdSet.has(pt.id))
          .map((pt): TaskRecord => ({
            id: pt.id,
            title: pt.title,
            done: pt.status === 'done',
            estimatedMinutes: pt.estimatedMin || 25,
            lockedToSession: false,
            createdAt: pt.createdAt,
            completedAt: pt.status === 'done' ? pt.createdAt : null,
          })),
      ];
      const backfilledPlannerTasks = [
        ...patched.plannerTasks,
        ...patched.tasks
          .filter((t) => !plannerIdSet.has(t.id))
          .map((t): PlannerTask => ({
            id: t.id,
            title: t.title,
            dueDate: todayKey(new Date(t.createdAt)),
            priority: 'medium',
            status: t.done ? 'done' : 'todo',
            area: 'personal',
            isTopThree: false,
            recurring: 'none',
            estimatedMin: t.estimatedMinutes || 25,
            focusSecondsSpent: 0,
            subtasks: [],
            scheduledSlot: null,
            createdAt: t.createdAt,
          })),
      ];
      if (
        backfilledTasks.length !== patched.tasks.length ||
        backfilledPlannerTasks.length !== patched.plannerTasks.length
      ) {
        patched = {
          ...patched,
          tasks: backfilledTasks,
          plannerTasks: backfilledPlannerTasks,
        };
      }
      if (PeakNative.isAvailable()) {
        const nativeQuickUntil = PeakNative.getQuickBlockUntil();
        const nowHydrate = Date.now();
        if (nativeQuickUntil > nowHydrate) {
          patched = {
            ...patched,
            settings: { ...patched.settings, quickBlockActive: true, quickBlockUntil: nativeQuickUntil },
          };
        } else if (patched.settings.quickBlockActive) {
          patched = {
            ...patched,
            settings: { ...patched.settings, quickBlockActive: false, quickBlockUntil: null },
          };
        }
      }
      setActiveNotificationSound(patched.settings.notificationSound ?? 'default');
      // Restore active focus timer & today's timetable auto-start guard across app restarts
      try {
        if (runtime) {
          if (runtime.lastAutoTtDate === todayKey() && runtime.lastAutoTtBlockId) {
            lastNotifiedTtBlockRef.current = runtime.lastAutoTtBlockId;
            lastAutoPomodoroTtIdRef.current = runtime.lastAutoTtBlockId;
          }
          if (runtime.timer && runtime.timer.isRunning) {
            const nowRestore = Date.now();
            const rem = runtime.timer.isPaused
              ? runtime.timer.remainingSec
              : runtime.timer.endAtMs != null
                ? Math.max(0, Math.ceil((runtime.timer.endAtMs - nowRestore) / 1000))
                : runtime.timer.remainingSec - Math.max(0, Math.floor((nowRestore - runtime.savedAtMs) / 1000));
            const elapsedSec = Math.max(0, runtime.timer.remainingSec - rem);
            const ttExpired =
              !!runtime.timer.timetableEndMs && nowRestore >= runtime.timer.timetableEndMs;
            if (rem > 0 && !ttExpired) {
              const restored: ActiveTimerState = {
                ...runtime.timer,
                remainingSec: rem,
                endAtMs: runtime.timer.isPaused ? null : runtime.timer.endAtMs ?? nowRestore + rem * 1000,
                accumulatedFocusSec:
                  runtime.timer.accumulatedFocusSec +
                  (runtime.timer.phase === 'focus' ? elapsedSec : 0),
              };
              setTimer(restored);
              if (!restored.isPaused) {
                scheduleCountdownNotification(
                  restored.phase === 'focus' ? 'Focus Complete!' : 'Break Over!',
                  `${restored.label} finished.`,
                  rem
                ).then((nid) => {
                  scheduledFinishNotifIdRef.current = nid;
                }).catch(() => {});
              }
            } else {
              // Advance expired Pomodoro / custom cycles cleanly across app termination
              const focusSec = Math.max(60, runtime.timer.focusCycleMin * 60);
              const breakSec = Math.max(60, runtime.timer.breakCycleMin * 60);
              let overshootSec =
                runtime.timer.endAtMs != null
                  ? Math.max(0, Math.floor((nowRestore - runtime.timer.endAtMs) / 1000))
                  : Math.max(0, -rem);
              let phase = runtime.timer.phase;
              let cyclesCompleted = runtime.timer.cyclesCompleted;
              let totalFocused =
                runtime.timer.accumulatedFocusSec +
                (!runtime.timer.isPaused && phase === 'focus' ? Math.max(0, runtime.timer.remainingSec) : 0);
              let restoredAfterOverflow: ActiveTimerState | null = null;

              if (runtime.timer.mode === 'pomodoro' && !runtime.timer.isPaused) {
                while (overshootSec > 0) {
                  if (phase === 'focus') {
                    cyclesCompleted += 1;
                    if (cyclesCompleted >= runtime.timer.cyclesTarget) break;
                    if (overshootSec < breakSec) {
                      const remBreak = breakSec - overshootSec;
                      restoredAfterOverflow = {
                        ...runtime.timer,
                        phase: 'break',
                        cyclesCompleted,
                        totalSec: breakSec,
                        remainingSec: remBreak,
                        endAtMs: nowRestore + remBreak * 1000,
                        accumulatedFocusSec: 0,
                      };
                      break;
                    }
                    overshootSec -= breakSec;
                    phase = 'break';
                  } else {
                    if (overshootSec < focusSec) {
                      const remFocus = focusSec - overshootSec;
                      restoredAfterOverflow = {
                        ...runtime.timer,
                        phase: 'focus',
                        cyclesCompleted,
                        totalSec: focusSec,
                        remainingSec: remFocus,
                        endAtMs: nowRestore + remFocus * 1000,
                        accumulatedFocusSec: overshootSec,
                      };
                      break;
                    }
                    overshootSec -= focusSec;
                    totalFocused += focusSec;
                    phase = 'focus';
                  }
                }
              }

              if (restoredAfterOverflow) {
                setTimer(restoredAfterOverflow);
                scheduleCountdownNotification(
                  restoredAfterOverflow.phase === 'break' ? 'Break Over' : 'Focus Cycle Complete!',
                  restoredAfterOverflow.phase === 'break'
                    ? 'Back to focus!'
                    : `${restoredAfterOverflow.label} — take a break.`,
                  restoredAfterOverflow.remainingSec
                ).then((nid) => {
                  scheduledFinishNotifIdRef.current = nid;
                }).catch(() => {});
              } else {
                if (totalFocused >= 60) {
                  const completion = applyFocusCompletionToSnapshot(
                    patched,
                    { ...runtime.timer, cyclesCompleted },
                    totalFocused,
                    true,
                    nowRestore
                  );
                  patched = completion.nextDb;
                }
                saveRuntimeTimerState({
                  timer: null,
                  savedAtMs: Date.now(),
                  lastAutoTtDate: todayKey(),
                  lastAutoTtBlockId: lastNotifiedTtBlockRef.current,
                }).catch(() => {});
              }
            }
          }
        }
      } catch {
        // non-fatal
      }
      setDb(patched);
      setHydrated(true);
      // Defer notification channel configuration until after the first UI frame
      setTimeout(() => {
        configureNotifications().catch(() => {});
      }, 120);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const buildNativeRulesPayload = useCallback(
    (curDb: FocusDatabaseSnapshot, curTimer: typeof IDLE_TIMER, scheme: 'light' | 'dark' | null | undefined) => {
      const nowMs = Date.now();
      const nowDt = new Date(nowMs);
      const curDay = nowDt.getDay();
      const nowHHMM = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
      const todayKeyStr = todayKey(nowDt);
      const activeTimetableBlock = curDb.timetableBlocks.find(
        (b) =>
          b.autoBlock &&
          b.day === curDay &&
          !b.completedDates?.includes(todayKeyStr) &&
          isTimeWithinWindow(b.startTime, b.endTime, nowDt)
      );
      const timetableSessionEndMs = (() => {
        if (!activeTimetableBlock) return 0;
        const diffMin = parseHHMM(activeTimetableBlock.endTime) - parseHHMM(nowHHMM);
        const remMin = diffMin > 0 ? diffMin : diffMin + 1440;
        return nowMs + Math.max(1, remMin) * 60_000;
      })();
      const timerActive = curTimer.isRunning && !curTimer.isPaused && curTimer.phase === 'focus';
      const todayFocusMinLive = Math.round(
        curDb.sessions
          .filter((s) => todayKey(new Date(s.startTime)) === todayKeyStr)
          .reduce((acc, s) => acc + s.elapsedSec, 0) / 60
      );
      const todayBlockedCountLive = curDb.blockEvents.filter(
        (ev) => todayKey(new Date(ev.timestamp)) === todayKeyStr && !ev.unlocked
      ).length;
      const activeProfile = curDb.settings.activeProfileId
        ? curDb.profiles.find((p) => p.id === curDb.settings.activeProfileId) ?? null
        : null;
      const profileAllowOnly = activeProfile?.mode === 'allow_only';
      const profileItemSet =
        activeProfile && activeProfile.itemIds.length > 0
          ? new Set(activeProfile.itemIds)
          : null;
      const regretsByItemId = new Map<string, string[]>();
      for (let i = 0; i < curDb.blockEvents.length; i++) {
        const ev = curDb.blockEvents[i];
        if (!ev.unlocked || !ev.itemId) continue;
        let list = regretsByItemId.get(ev.itemId);
        if (!list) {
          list = [];
          regretsByItemId.set(ev.itemId, list);
        }
        if (list.length >= 3) continue;
        const d = new Date(ev.timestamp);
        const isToday = todayKey(d) === todayKeyStr;
        const hh = d.getHours() % 12 || 12;
        const mm = String(d.getMinutes()).padStart(2, '0');
        const ap = d.getHours() >= 12 ? 'PM' : 'AM';
        const durM = Math.max(1, Math.round((ev.durationSec || 300) / 60));
        const why = (ev.reason || 'Unlocked').split(':')[0].slice(0, 28);
        list.push(`${isToday ? 'Today' : `${d.getMonth() + 1}/${d.getDate()}`} ${hh}:${mm}${ap} · ${durM}m · ${why}`);
      }
      const effectiveBlockedItems = curDb.blockedItems.map((it) => {
        const enabledByProfile = profileItemSet?.has(it.id);
        return {
          ...(enabledByProfile && !it.isEnabled ? { ...it, isEnabled: true } : it),
          recentRegrets: regretsByItemId.get(it.id) ?? [],
        };
      });

      const calendarEndMs = calendarBusyActiveRef.current
        ? Math.max(nowMs + 60_000, calendarBusyEndMsRef.current || nowMs + 6 * 60_000)
        : 0;
      const sessionEndMs = timerActive
        ? (curTimer.endAtMs ?? nowMs + curTimer.remainingSec * 1000)
        : Math.max(timetableSessionEndMs, calendarEndMs);

      return {
        isDarkTheme: curDb.settings.theme === 'dark' || (curDb.settings.theme === 'system' && scheme !== 'light'),
        personalMessage: curDb.settings.personalMessage ?? '',
        dailyIntentText: curDb.settings.dailyIntentText ?? '',
        dailyGoalMinutes: curDb.settings.dailyGoalMinutes,
        sharedDailyBudgetMin: curDb.settings.sharedDailyBudgetMin ?? 0,
        morningDopamineGateEnabled: !!curDb.settings.morningDopamineGateEnabled,
        morningGateClearedToday:
          curDb.sessions.some(
            (s) => s.completed && todayKey(new Date(s.startTime)) === todayKeyStr
          ) ||
          curDb.timetableBlocks.some(
            (b) =>
              (b.autoBlock || b.autoPomodoro) &&
              b.day === curDay &&
              parseHHMM(b.startTime) < parseHHMM(b.endTime) &&
              parseHHMM(b.endTime) <= parseHHMM(nowHHMM)
          ),
        morningGateClearedDate: todayKeyStr,
        nightCurfewEnabled: !!curDb.settings.nightCurfewEnabled,
        nightCurfewStart: curDb.settings.nightCurfewStart ?? '23:00',
        nightCurfewEnd: curDb.settings.nightCurfewEnd ?? '07:00',
        earnedOnlyAccessEnabled: !!curDb.settings.earnedOnlyAccessEnabled,
        regretReplayEnabled: curDb.settings.regretReplayEnabled !== false,
        silentRedirectEnabled: !!curDb.settings.silentRedirectEnabled,
        antiHoppingCooldownEnabled: !!curDb.settings.antiHoppingCooldownEnabled,
        boredomDeckEnabled: curDb.settings.boredomDeckEnabled !== false,
        microActions: [
          ...curDb.flashcards
            .filter((c) => c.nextReviewDate <= todayKeyStr)
            .slice(0, 2)
            .map((c) => `Review card: ${c.front.slice(0, 42)}`),
          ...curDb.tasks
            .filter((t) => !t.done)
            .slice(0, 2)
            .map((t) => `Micro-step: ${t.title.slice(0, 42)}`),
          'Take 5 slow breaths (30s reset)',
        ].slice(0, 3),
        todayBlockedCount: todayBlockedCountLive,
        walletBalanceSec: curDb.settings.walletBalanceSec,
        allowOnlyMode: curDb.settings.allowOnlyMode || profileAllowOnly,
        activeProfileAllowOnly: profileAllowOnly,
        activeProfileName: activeProfile?.name ?? '',
        newAppAutoBlock: curDb.settings.newAppAutoBlock,
        autoBlockCategories: curDb.settings.autoBlockCategories ?? [],
        todayFocusMin: todayFocusMinLive,
        syncedDateKey: todayKey(),
        streakDays: curDb.streak.current,
        chargerLockEnabled: curDb.settings.chargerLockEnabled,
        rebootResume: curDb.settings.rebootResume,
        clockTamperGuard: curDb.settings.clockTamperGuard,
        settingsGuard: curDb.settings.settingsGuard,
        splitScreenBlock: curDb.settings.splitScreenBlock,
        inAppBrowserBlock: curDb.settings.inAppBrowserBlock,
        windDownEnabled: curDb.settings.windDownEnabled,
        windDownStart: curDb.settings.windDownStart,
        appSwitchLoopBreakerEnabled: !!curDb.settings.appSwitchLoopBreakerEnabled,
        semanticFirewallEnabled: !!curDb.settings.semanticFirewallEnabled,
        semanticSubjectKeywords: [
          ...(curDb.settings.semanticSubjectKeywords ?? ['programming', 'lecture', 'tutorial', 'course', 'documentation', 'english']),
          ...(activeTimetableBlock ? activeTimetableBlock.title.toLowerCase().split(/\W+/).filter((w) => w.length >= 3) : []),
          ...(timerActive ? curTimer.label.toLowerCase().split(/\W+/).filter((w) => w.length >= 3) : []),
        ],
        floatingStudyPillEnabled: curDb.settings.floatingStudyPillEnabled !== false,
        cognitiveTwinEnabled: curDb.settings.cognitiveTwinEnabled !== false,
        sessionLabel: timerActive ? curTimer.label : (activeTimetableBlock?.title ?? 'FOCUS'),
        sessionTotalMs: timerActive ? curTimer.totalSec * 1000 : 25 * 60_000,
        accentPreset: curDb.settings.accentPreset ?? 'white',
        lockdownActive: curDb.settings.lockdownActive,
        lockdownUntil: curDb.settings.lockdownUntil ?? 0,
        batterySaverShieldEnabled: curDb.settings.batterySaverShieldEnabled,
        sessionActive: timerActive || !!activeTimetableBlock || calendarBusyActiveRef.current,
        sessionEndMs,
        schedules: curDb.schedules
          .filter((s) => s.enabled)
          .map((s) => ({
            name: s.name,
            days: s.days,
            startTime: s.startTime,
            endTime: s.endTime,
          })),
        timetableBlocks: curDb.timetableBlocks
          .filter(
            (b) =>
              (b.autoBlock || b.autoPomodoro) &&
              !(b.day === curDay && b.completedDates?.includes(todayKeyStr))
          )
          .map((b) => ({
            title: b.title,
            day: b.day,
            startTime: b.startTime,
            endTime: b.endTime,
            autoBlock: !!b.autoBlock,
          })),
        blockedItems: effectiveBlockedItems,
      };
    },
    []
  );

  // 2. Debounced real-time SQLite/localStorage persistence
  // Note: intentionally excludes timer.remainingSec so SQLite/localStorage isn't rewritten every second.
  useEffect(() => {
    if (!hydrated) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveDatabaseSnapshot(db).catch(() => {});
    }, 320);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [db, hydrated]);

  // 2a. Debounced Kotlin native rule sync (only runs when blocking/session/rule-relevant slices change)
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      const nativePayload = buildNativeRulesPayload(dbRef.current, timerRef.current, systemScheme);
      lastSyncedDayRef.current = todayKey();
      // Skip expensive native bridge IPC + Kotlin rule re-indexing when blocking state is unchanged.
      // Exclude volatile usedTodaySec/launchesToday from fingerprint since Kotlin queries live UsageEvents.
      const syncFingerprint = JSON.stringify({
        ...nativePayload,
        sessionEndMs: nativePayload.sessionActive ? Math.floor(nativePayload.sessionEndMs / 60_000) : 0,
        blockedItems: envRef.current.nativeBridgeAvailable
          ? nativePayload.blockedItems.map((it) => ({ ...it, usedTodaySec: 0, launchesToday: 0 }))
          : nativePayload.blockedItems,
      });
      if (syncFingerprint !== lastNativeSyncJsonRef.current) {
        lastNativeSyncJsonRef.current = syncFingerprint;
        PeakNative.syncRules(nativePayload);
      }
    }, 320);
    return () => clearTimeout(t);
  }, [
    hydrated,
    db.settings,
    db.blockedItems,
    db.profiles,
    db.schedules,
    db.timetableBlocks,
    db.sessions,
    db.blockEvents,
    db.flashcards,
    db.tasks,
    db.streak.current,
    timer.isRunning,
    timer.isPaused,
    timer.phase,
    timer.endAtMs,
    systemScheme,
    buildNativeRulesPayload,
  ]);

  // 2b. Persist active timer state & timetable auto-start guard every 5s or on state transition
  const timerSaveBucket = timer.isRunning && !timer.isPaused ? Math.floor(timer.remainingSec / 5) : timer.remainingSec;
  useEffect(() => {
    if (!hydrated) return;
    saveRuntimeTimerState({
      timer: timer.isRunning ? timer : null,
      savedAtMs: Date.now(),
      lastAutoTtDate: todayKey(),
      lastAutoTtBlockId: lastNotifiedTtBlockRef.current,
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, timer.isRunning, timer.isPaused, timer.sessionId, timer.phase, timerSaveBucket]);

  // 2c. Sync OS-level weekly local notifications for Timetable blocks & prep reminders
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      syncTimetableNotifications(db.timetableBlocks).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [hydrated, db.timetableBlocks, db.settings.notificationSound]);

  // 2d. Sync OS-level weekly reminders for Schedules (handles add, edit, toggle, and delete)
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      syncScheduleNotifications(db.schedules).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [hydrated, db.schedules, db.settings.notificationSound]);

  // 2e. Sync OS-level daily Bedtime Wind-Down & Night Curfew notifications
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      syncWindDownNotification(db.settings.windDownEnabled, db.settings.windDownStart).catch(() => {});
      syncNightCurfewNotification(
        !!db.settings.nightCurfewEnabled,
        db.settings.nightCurfewStart ?? '23:00',
        db.settings.nightCurfewEnd ?? '07:00'
      ).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [
    hydrated,
    db.settings.windDownEnabled,
    db.settings.windDownStart,
    db.settings.nightCurfewEnabled,
    db.settings.nightCurfewStart,
    db.settings.nightCurfewEnd,
    db.settings.notificationSound,
  ]);

  // 3. Real-time battery & charging listeners (expo-battery)
  useEffect(() => {
    let cancelled = false;
    let subState: { remove: () => void } | null = null;
    let subLevel: { remove: () => void } | null = null;
    (async () => {
      if (Platform.OS === 'web') return;
      try {
        const Battery = await import('expo-battery');
        const [level, state] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        if (cancelled) return;
        const charging =
          state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
        setEnv((prev) => ({
          ...prev,
          batteryLevel: level >= 0 ? level : null,
          isCharging: charging,
        }));
        subState = Battery.addBatteryStateListener(({ batteryState }) => {
          const isChg =
            batteryState === Battery.BatteryState.CHARGING ||
            batteryState === Battery.BatteryState.FULL;
          setEnv((prev) => (prev.isCharging === isChg ? prev : { ...prev, isCharging: isChg }));
        });
        subLevel = Battery.addBatteryLevelListener(({ batteryLevel }) => {
          const nextLvl = batteryLevel >= 0 ? Math.round(batteryLevel * 100) / 100 : null;
          setEnv((prev) => (prev.batteryLevel === nextLvl ? prev : { ...prev, batteryLevel: nextLvl }));
        });
      } catch {
        // unsupported environment
      }
    })();
    return () => {
      cancelled = true;
      subState?.remove();
      subLevel?.remove();
    };
  }, []);

  const hapticTap = useCallback(
    (kind: 'light' | 'medium' | 'success' | 'warning' | 'error' = 'light') => {
      if (!dbRef.current.settings.hapticsEnabled || Platform.OS === 'web') return;
      try {
        if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        else if (kind === 'medium') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } catch {
        // ignore
      }
    },
    []
  );

  const setSoundPreset = useCallback((preset: SoundPreset) => {
    setSoundPresetState(preset);
    if (preset === 'off') soundEngine.stop();
    else soundEngine.play(preset);
  }, []);

  const recordedCompletionKeysRef = useRef<Set<string>>(new Set());

  const recordFocusCompletion = useCallback(
    (session: ActiveTimerState, elapsedSec: number, completed: boolean) => {
      const dedupeKey = `${session.sessionId ?? 'manual'}:${session.cyclesCompleted}:${session.phase}:${completed ? 1 : 0}:${elapsedSec}`;
      if (recordedCompletionKeysRef.current.has(dedupeKey)) return;
      recordedCompletionKeysRef.current.add(dedupeKey);
      if (recordedCompletionKeysRef.current.size > 50) {
        const first = recordedCompletionKeysRef.current.values().next().value;
        if (first) recordedCompletionKeysRef.current.delete(first);
      }
      setDb((prev) => {
        const { nextDb, earnedSec, streakCurrent } = applyFocusCompletionToSnapshot(
          prev,
          session,
          elapsedSec,
          completed
        );

        if (elapsedSec >= 60) {
          const prevFocusMin = Math.round(
            prev.sessions.reduce((acc, s) => acc + s.elapsedSec, 0) / 60
          );
          const nextFocusMin = prevFocusMin + Math.round(elapsedSec / 60);
          const deflectedCount = prev.blockEvents.filter((e) => !e.unlocked).length;
          const prevXp = prevFocusMin * 2 + deflectedCount * 10;
          const nextXp = nextFocusMin * 2 + deflectedCount * 10;
          const prevLevel = Math.floor(prevXp / 250) + 1;
          const nextLevel = Math.floor(nextXp / 250) + 1;
          setCelebration({
            id: generateId('cel'),
            xpEarned: Math.max(2, nextXp - prevXp),
            earnedMin: Math.round(earnedSec / 60),
            streakDays: streakCurrent,
            level: nextLevel,
            leveledUp: nextLevel > prevLevel,
          });
        }

        return nextDb;
      });
    },
    []
  );

  const nextTempUnlockExpiryRef = useRef<number>(0);
  const nextDelayedChangeAtRef = useRef<number>(0);
  const hasEnabledAutoRulesRef = useRef<boolean>(false);

  useEffect(() => {
    totalFocusHrsRef.current = db.sessions.reduce((acc, s) => acc + s.elapsedSec, 0) / 3600;
  }, [db.sessions]);

  useEffect(() => {
    let maxTemp = 0;
    for (const b of db.blockedItems) {
      if (b.tempUnlockUntil && b.tempUnlockUntil > maxTemp) maxTemp = b.tempUnlockUntil;
    }
    nextTempUnlockExpiryRef.current = maxTemp;
  }, [db.blockedItems]);

  useEffect(() => {
    let minExec = 0;
    for (const c of db.delayedChanges) {
      if (!c.applied && !c.cancelled && (minExec === 0 || c.executeAfter < minExec)) {
        minExec = c.executeAfter;
      }
    }
    nextDelayedChangeAtRef.current = minExec;
  }, [db.delayedChanges]);

  useEffect(() => {
    hasEnabledAutoRulesRef.current = db.automationRules.some((r) => r.enabled);
  }, [db.automationRules]);

  // 4. Master 1-second real-time ticker (completely paused while backgrounded — 0 Hz JS wakeups!)
  useEffect(() => {
    if (!appActive) return;
    const id = setInterval(() => {
      const now = Date.now();
      // Battery Saver: skip JS UI ticks & bridge polling while app is backgrounded
      // (Kotlin native AccessibilityService continues blocking independently).
      if (!appActiveRef.current) return;
      lastTickWallRef.current = now;
      const curSettings = dbRef.current.settings;
      const hasLiveCountdown =
        (curSettings.quickBlockActive && !!curSettings.quickBlockUntil) ||
        (curSettings.lockdownActive && !!curSettings.lockdownUntil) ||
        (!!curSettings.breakGlassUnlockAt && curSettings.breakGlassUnlockAt > now - 1000) ||
        nextTempUnlockExpiryRef.current > now - 1000 ||
        timerRef.current.isRunning;
      const minuteChanged = Math.floor(now / 60000) !== Math.floor(lastUiNowRef.current / 60000);
      // Only push a React Context tick every 1s when a live countdown is visible;
      // when idle, update once per minute — cutting idle re-renders by ~98%!
      if (hasLiveCountdown || minuteChanged) {
        lastUiNowRef.current = now;
        setNowMs(now);
      }
      // Clock Tamper Guard: detect backwards system-clock jumps during active shields
      if (
        dbRef.current.settings.clockTamperGuard &&
        (dbRef.current.settings.lockdownActive ||
          dbRef.current.settings.quickBlockActive ||
          dbRef.current.settings.nightCurfewEnabled ||
          dbRef.current.settings.morningDopamineGateEnabled ||
          dbRef.current.settings.earnedOnlyAccessEnabled) &&
        now + 10 * 60_000 < lastWallSeenRef.current
      ) {
        const penaltyUntil = Math.max(dbRef.current.settings.quickBlockUntil ?? 0, Date.now() + 15 * 60 * 1000);
        PeakNative.setQuickBlock(penaltyUntil);
        setDb((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            quickBlockActive: true,
            quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, penaltyUntil),
          },
        }));
        sendInstantNotification(
          'Clock Change Detected',
          'System clock moved backwards — 15m Quick Block penalty armed.'
        ).catch(() => {});
      }
      if (now > lastWallSeenRef.current) lastWallSeenRef.current = now;

      // On minute boundaries, evaluate active Timetable block -> Prep Reminder, Bindings, Notify, App Block & Auto-Pomodoro
      if (minuteChanged) {
        const dt = new Date(now);
        const dow = dt.getDay();
        const nowMinOfDay = dt.getHours() * 60 + dt.getMinutes();
        const todayStr = todayKey(dt);

        // Midnight rollover: reset daily app usage, launch counters, rising friction, scroll counter, and Focus Bank/wallet
        if (lastSyncedDayRef.current && todayStr !== lastSyncedDayRef.current) {
          lastSyncedDayRef.current = todayStr;
          lastNativeSyncJsonRef.current = '';
          setDb((prev) => applyDailyRolloverToDb(prev, todayStr));
        }

        // Feature #2: Pre-Block Prep Reminder (5m / 10m / 15m before block start)
        const prepBlock = dbRef.current.timetableBlocks.find((b) => {
          if (b.day !== dow || !b.prepMinutes || b.prepMinutes <= 0) return false;
          const startM = parseHHMM(b.startTime);
          return startM - nowMinOfDay === b.prepMinutes;
        });
        if (prepBlock) {
          const prepKey = `${todayStr}:${prepBlock.id}:${prepBlock.prepMinutes}`;
          if (lastPrepNotifiedTtKeyRef.current !== prepKey) {
            lastPrepNotifiedTtKeyRef.current = prepKey;
            if (Platform.OS !== 'android') {
              const locSuffix = prepBlock.location ? ` · ${prepBlock.location}` : '';
              sendInstantNotification(
                `Up Next in ${prepBlock.prepMinutes}m: ${prepBlock.title}`,
                `Starts at ${prepBlock.startTime}${locSuffix}`,
                undefined,
                '/planner'
              ).catch(() => {});
            }
          }
        }

        const curAnyBlock = dbRef.current.timetableBlocks.find(
          (b) => b.day === dow && isTimeWithinWindow(b.startTime, b.endTime, dt)
        );
        const curAutoBlock = dbRef.current.timetableBlocks.find(
          (b) =>
            b.autoBlock &&
            b.day === dow &&
            !b.completedDates?.includes(todayStr) &&
            isTimeWithinWindow(b.startTime, b.endTime, dt)
        );
        cachedTtAutoActiveRef.current = !!curAutoBlock;
        const curAnyId = curAnyBlock?.id ?? null;
        if (curAnyBlock && curAnyId !== lastNotifiedTtBlockRef.current) {
          lastNotifiedTtBlockRef.current = curAnyId;
          if (curAnyBlock.notifyStart !== false && Platform.OS !== 'android') {
            const suffix = curAnyBlock.autoBlock ? ' · App blocking ON' : '';
            sendInstantNotification(
              curAnyBlock.title,
              `${curAnyBlock.startTime}–${curAnyBlock.endTime}${suffix}`,
              undefined,
              '/planner'
            ).catch(() => {});
          }
          // Feature #5: Per-Block Profile, Auto-DND & Lo-Fi Track Binding
          if (curAnyBlock.enableDnd && envRef.current.nativeBridgeAvailable) {
            lastAutoDndRef.current = true;
            PeakNative.setDndEnabled(true);
          }
          if (curAnyBlock.soundPreset) {
            soundEngine.play(curAnyBlock.soundPreset);
          }
          if (curAnyBlock.profileId || curAnyBlock.enableDnd) {
            setDb((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                ...(curAnyBlock.profileId ? { activeProfileId: curAnyBlock.profileId } : {}),
                ...(curAnyBlock.enableDnd ? { autoDndEnabled: true } : {}),
              },
            }));
          }
        } else if (!curAnyBlock) {
          lastNotifiedTtBlockRef.current = null;
          lastAutoPomodoroTtIdRef.current = null;
        }
        if (
          curAnyBlock &&
          curAnyBlock.autoPomodoro &&
          !curAnyBlock.completedDates?.includes(todayStr) &&
          curAnyId !== lastAutoPomodoroTtIdRef.current &&
          !timerRef.current.isRunning
        ) {
          lastAutoPomodoroTtIdRef.current = curAnyId;
          const nowMin = dt.getHours() * 60 + dt.getMinutes();
          const eMin = parseHHMM(curAnyBlock.endTime);
          const remMin = (eMin - nowMin + 1440) % 1440;
          if (remMin >= 1) {
            const ttEndEpoch = now + remMin * 60_000 - dt.getSeconds() * 1000;
            startFocusSessionRef.current?.({
              label: curAnyBlock.title,
              mode: 'custom',
              focusMin: remMin,
              breakMin: 5,
              cyclesTarget: 1,
              timetableEndMs: ttEndEpoch,
            });
          }
        }

        // Break Coach (20-20-20 eye rest) during active focus sessions
        const s = dbRef.current.settings;
        if (s.breakCoachEnabled && timerRef.current.isRunning && timerRef.current.phase === 'focus') {
          const elapsedMin = Math.floor(timerRef.current.accumulatedFocusSec / 60);
          const interval = Math.max(5, s.breakCoachIntervalMin || 20);
          if (elapsedMin >= interval && elapsedMin % interval === 0 && elapsedMin !== lastBreakCoachMinRef.current) {
            lastBreakCoachMinRef.current = elapsedMin;
            sendInstantNotification('20-20-20 Eye Break', 'Look 20 feet away for 20 seconds to rest your eyes.').catch(() => {});
          }
        } else if (!timerRef.current.isRunning) {
          lastBreakCoachMinRef.current = 0;
        }

        // Relapse Predictor: auto-arm 25m Pre-Emptive Shield 5m before high-risk distraction hour
        if (s.relapseAutoShieldEnabled && !s.quickBlockActive && !s.lockdownActive) {
          const forecast = computeRelapseForecast(dbRef.current.blockEvents, dbRef.current.sessions, now);
          const armKey = `${todayKey(dt)}_${forecast.dangerHour}`;
          if (forecast.shouldPreArmNow && lastRelapseArmKeyRef.current !== armKey) {
            lastRelapseArmKeyRef.current = armKey;
            const until = now + 25 * 60 * 1000;
            PeakNative.setQuickBlock(until);
            setDb((prev) => ({
              ...prev,
              settings: { ...prev.settings, quickBlockActive: true, quickBlockUntil: until },
            }));
            sendInstantNotification(
              'Relapse Predictor · Shield Armed',
              `High distraction risk at ${forecast.dangerHourLabel} (${forecast.topTriggerApp}). 25m Shield active.`
            ).catch(() => {});
          }
        }

        // Bedtime Wind-Down reminder once per night at windDownStart
        if (s.windDownEnabled && s.windDownStart) {
          const dateKey = todayKey(dt);
          const curHHMM = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          if (curHHMM === s.windDownStart && lastWindDownDateRef.current !== dateKey) {
            lastWindDownDateRef.current = dateKey;
            if (Platform.OS !== 'android') {
              sendInstantNotification('Wind-Down Time', 'Wrap up screens and prepare for tomorrow.').catch(() => {});
            }
          }
        }
        // Scheduled Strictness Escalation (Morning -> Afternoon intent -> Night strict)
        if (s.strictnessScheduleEnabled) {
          const hr = dt.getHours();
          const aftHr = s.strictnessAfternoonHour ?? 13;
          const nightHr = s.strictnessNightHour ?? 21;
          const shouldIntent = hr >= aftHr && hr < nightHr;
          const shouldNightLock = hr >= nightHr || hr < 5;
          if (shouldNightLock && (!s.intentPromptEnabled || !s.settingsGuard)) {
            setDb((prev) => ({
              ...prev,
              settings: { ...prev.settings, intentPromptEnabled: true, settingsGuard: true },
            }));
          } else if (shouldIntent && !s.intentPromptEnabled) {
            setDb((prev) => ({
              ...prev,
              settings: { ...prev.settings, intentPromptEnabled: true },
            }));
          }
        }
        // Real System Calendar Event Blocking (polls every 5 min, or 15 min under Battery-Saver Shield)
        const battPct = envRef.current.batteryLevel !== null ? Math.round(envRef.current.batteryLevel * 100) : null;
        const batterySaverActive =
          Boolean(s.batterySaverShieldEnabled) &&
          !envRef.current.isCharging &&
          battPct !== null &&
          battPct <= (s.batterySaverThresholdPct ?? 20);
        const calendarPollIntervalMs = batterySaverActive ? 15 * 60_000 : 5 * 60_000;
        if (s.calendarBlockingEnabled && Platform.OS !== 'web' && now - lastCalendarPollRef.current >= calendarPollIntervalMs) {
          lastCalendarPollRef.current = now;
          (async () => {
            try {
              const Cal = await import('expo-calendar');
              const perm = await Cal.requestCalendarPermissionsAsync();
              if (perm.status !== 'granted') {
                calendarBusyActiveRef.current = false;
                calendarBusyEndMsRef.current = 0;
                return;
              }
              const cals = await Cal.getCalendarsAsync(Cal.EntityTypes.EVENT);
              const ids = cals.map((c) => c.id);
              if (ids.length === 0) {
                calendarBusyActiveRef.current = false;
                calendarBusyEndMsRef.current = 0;
                return;
              }
              const events = await Cal.getEventsAsync(ids, new Date(now), new Date(now + 60_000));
              const busyEvents = events.filter((ev) => !ev.allDay);
              const nextBusy = busyEvents.length > 0;
              const nextBusyEnd = busyEvents.reduce((maxEnd, ev) => {
                const endMs = ev.endDate ? new Date(ev.endDate).getTime() : 0;
                return endMs > maxEnd ? endMs : maxEnd;
              }, nextBusy ? now + 6 * 60_000 : 0);
              const changed =
                nextBusy !== calendarBusyActiveRef.current ||
                Math.abs(nextBusyEnd - calendarBusyEndMsRef.current) >= 60_000;
              calendarBusyActiveRef.current = nextBusy;
              calendarBusyEndMsRef.current = nextBusyEnd;
              if (changed) {
                lastNativeSyncJsonRef.current = '';
                PeakNative.syncRules(
                  buildNativeRulesPayload(dbRef.current, timerRef.current, systemSchemeRef.current)
                );
              }
            } catch {
              const wasBusy = calendarBusyActiveRef.current;
              calendarBusyActiveRef.current = false;
              calendarBusyEndMsRef.current = 0;
              if (wasBusy) {
                lastNativeSyncJsonRef.current = '';
                PeakNative.syncRules(
                  buildNativeRulesPayload(dbRef.current, timerRef.current, systemSchemeRef.current)
                );
              }
            }
          })();
        } else if (!s.calendarBlockingEnabled) {
          const wasBusy = calendarBusyActiveRef.current;
          calendarBusyActiveRef.current = false;
          calendarBusyEndMsRef.current = 0;
          if (wasBusy) {
            lastNativeSyncJsonRef.current = '';
            PeakNative.syncRules(
              buildNativeRulesPayload(dbRef.current, timerRef.current, systemSchemeRef.current)
            );
          }
        }

        const curDayKey = todayKey(dt);
        const curAutoId = curAutoBlock?.id ?? null;
        if (curAutoId !== lastAutoBlockIdRef.current || curDayKey !== lastSyncedDayRef.current) {
          lastAutoBlockIdRef.current = curAutoId;
          lastSyncedDayRef.current = curDayKey;
          lastNativeSyncJsonRef.current = '';
          PeakNative.syncRules(buildNativeRulesPayload(dbRef.current, timerRef.current, systemScheme));
        }
      }

      // Auto-complete a Timetable-bound focus session the instant its class endTime arrives (never spill into Break)
      const activeTtTimer = timerRef.current;
      if (activeTtTimer.isRunning && activeTtTimer.timetableEndMs && now >= activeTtTimer.timetableEndMs) {
        clearScheduledFinishNotif();
        const focused = activeTtTimer.accumulatedFocusSec;
        setTimer({
          ...IDLE_TIMER,
          focusCycleMin: activeTtTimer.focusCycleMin,
          breakCycleMin: activeTtTimer.breakCycleMin,
          cyclesTarget: activeTtTimer.cyclesTarget,
          totalSec: activeTtTimer.focusCycleMin * 60,
          remainingSec: activeTtTimer.focusCycleMin * 60,
        });
        if (focused >= 30) {
          recordFocusCompletion(activeTtTimer, focused, true);
        }
        sendInstantNotification(`${activeTtTimer.label} Complete`, 'Class block ended.').catch(() => {});
        return;
      }

      // Active focus timer tick (anchored to wall-clock endAtMs so time never drifts or freezes)
      setTimer((prev) => {
        if (!prev.isRunning || prev.isPaused) return prev;
        const nextRem =
          prev.endAtMs != null
            ? Math.max(0, Math.ceil((prev.endAtMs - now) / 1000))
            : Math.max(0, prev.remainingSec - 1);
        const step = Math.max(0, prev.remainingSec - nextRem);
        if (nextRem > 0) {
          return {
            ...prev,
            remainingSec: nextRem,
            endAtMs: prev.endAtMs ?? now + nextRem * 1000,
            accumulatedFocusSec:
              prev.phase === 'focus' ? prev.accumulatedFocusSec + step : prev.accumulatedFocusSec,
          };
        }
        // Phase reached 0
        if (prev.mode === 'pomodoro' && prev.phase === 'focus') {
          const nextCyclesCompleted = prev.cyclesCompleted + 1;
          if (nextCyclesCompleted < prev.cyclesTarget) {
            const cycleElapsed = prev.accumulatedFocusSec + Math.max(1, prev.remainingSec);
            setTimeout(() => {
              if (cycleElapsed >= 5) {
                recordFocusCompletion(prev, cycleElapsed, true);
              }
              hapticTap('success');
              clearScheduledFinishNotif();
              scheduleCountdownNotification(
                'Break Over',
                `Time to start focus cycle ${nextCyclesCompleted + 1} of ${prev.cyclesTarget}.`,
                prev.breakCycleMin * 60
              )
                .then((id) => {
                  scheduledFinishNotifIdRef.current = id;
                })
                .catch(() => {});
              sendInstantNotification('Focus cycle complete!', `Take a ${prev.breakCycleMin}m break.`).catch(() => {});
            }, 0);
            return {
              ...prev,
              phase: 'break',
              cyclesCompleted: nextCyclesCompleted,
              totalSec: prev.breakCycleMin * 60,
              remainingSec: prev.breakCycleMin * 60,
              endAtMs: now + prev.breakCycleMin * 60 * 1000,
              accumulatedFocusSec: 0,
            };
          }
        } else if (prev.mode === 'pomodoro' && prev.phase === 'break') {
          setTimeout(() => {
            hapticTap('medium');
            clearScheduledFinishNotif();
            scheduleCountdownNotification(
              'Focus Cycle Complete!',
              `${prev.label} — take a break.`,
              prev.focusCycleMin * 60
            )
              .then((id) => {
                scheduledFinishNotifIdRef.current = id;
              })
              .catch(() => {});
            sendInstantNotification('Break over', 'Back to focus!').catch(() => {});
          }, 0);
          return {
            ...prev,
            phase: 'focus',
            totalSec: prev.focusCycleMin * 60,
            remainingSec: prev.focusCycleMin * 60,
            endAtMs: now + prev.focusCycleMin * 60 * 1000,
          };
        }

        // Complete entire session
        const finalElapsed =
          prev.accumulatedFocusSec + (prev.phase === 'focus' ? Math.max(1, prev.remainingSec) : 0);
        setTimeout(() => {
          clearScheduledFinishNotif();
          recordFocusCompletion(prev, finalElapsed, true);
          hapticTap('success');
          const curDb = dbRef.current;
          const minsDone = Math.max(1, Math.round(finalElapsed / 60));
          const earnedMin = Math.round(
            (Math.floor(finalElapsed / 60) / Math.max(1, curDb.settings.earnRatioFocusMin)) *
              curDb.settings.earnRatioRewardMin
          );
          const todaySoFar = Math.round(
            curDb.sessions
              .filter((s) => todayKey(new Date(s.startTime)) === todayKey())
              .reduce((acc, s) => acc + s.elapsedSec, 0) / 60
          ) + minsDone;
          sendInstantNotification(
            `Peak · ${minsDone}m Complete`,
            `${prev.label} finished · +${earnedMin}m earned · ${todaySoFar}m focused today · ${curDb.streak.current}d streak`
          ).catch(() => {});
        }, 0);
        return {
          ...IDLE_TIMER,
          focusCycleMin: prev.focusCycleMin,
          breakCycleMin: prev.breakCycleMin,
          cyclesTarget: prev.cyclesTarget,
          totalSec: prev.focusCycleMin * 60,
          remainingSec: prev.focusCycleMin * 60,
        };
      });

      const currentDb = dbRef.current;
      // Auto-DND: engage Android Do Not Disturb when Focus / Quick Block / Auto-Block is active
      // and restore the exact previous interruption filter when it ends.
      // Reuses cachedTtAutoActiveRef (computed once per minute above) to avoid scanning blocks every second.
      const shouldPoll4s = envRef.current.nativeBridgeAvailable && now - lastNativeDrainRef.current >= 4000;
      const timerFocusActive = timerRef.current.isRunning && timerRef.current.phase === 'focus';
      const quickActive =
        currentDb.settings.quickBlockActive &&
        !!currentDb.settings.quickBlockUntil &&
        currentDb.settings.quickBlockUntil > now;
      if (shouldPoll4s || !currentDb.settings.bluetoothTriggerEnabled) {
        const btTriggerActive =
          currentDb.settings.bluetoothTriggerEnabled &&
          envRef.current.nativeBridgeAvailable &&
          PeakNative.isBluetoothAudioConnected(currentDb.settings.bluetoothDeviceName ?? '');
        const shouldEnableDnd =
          currentDb.settings.autoDndEnabled &&
          (timerFocusActive ||
            quickActive ||
            cachedTtAutoActiveRef.current ||
            calendarBusyActiveRef.current ||
            btTriggerActive);
        if (shouldEnableDnd !== lastAutoDndRef.current) {
          lastAutoDndRef.current = shouldEnableDnd;
          PeakNative.setDndEnabled(shouldEnableDnd);
        }
      }

      // Quick Block & Lockdown auto-expiry + Delayed Changes execution + Native event drain
      let changedSettings: Partial<SettingsRecord> | null = null;
      if (
        currentDb.settings.quickBlockActive &&
        currentDb.settings.quickBlockUntil &&
        currentDb.settings.quickBlockUntil <= now
      ) {
        changedSettings = { ...(changedSettings ?? {}), quickBlockActive: false, quickBlockUntil: null };
        sendInstantNotification(
          'Quick Block Complete',
          'Your focus shield has lifted. Keep the momentum going!'
        ).catch(() => {});
      }
      if (
        currentDb.settings.lockdownActive &&
        currentDb.settings.lockdownUntil &&
        currentDb.settings.lockdownUntil <= now
      ) {
        changedSettings = { ...(changedSettings ?? {}), lockdownActive: false, lockdownUntil: null };
      }

      const dueChanges =
        nextDelayedChangeAtRef.current > 0 && nextDelayedChangeAtRef.current <= now
          ? currentDb.delayedChanges.filter((c) => !c.applied && !c.cancelled && c.executeAfter <= now)
          : [];
      // Poll Kotlin event/vault/scroll queues every 4s instead of 1s (75% fewer bridge crossings)
      let nativeEvents: ReturnType<typeof PeakNative.drainPendingBlockEvents> = [];
      let nativeVault: ReturnType<typeof PeakNative.drainPendingVaultNotifications> = [];
      let nativeScrolls = 0;
      if (shouldPoll4s) {
        lastNativeDrainRef.current = now;
        nativeEvents = PeakNative.drainPendingBlockEvents();
        nativeVault = PeakNative.drainPendingVaultNotifications();
        nativeScrolls = PeakNative.drainPendingScrollEvents();

        // Auto-Pause Focus Timer during active phone calls or Maps navigation (never pause locked/timetable sessions)
        if (timerRef.current.isRunning && !isSessionLocked(timerRef.current, dbRef.current, now)) {
          const fg = PeakNative.getForegroundPackage().toLowerCase();
          const isCallOrNav =
            fg.includes('dialer') ||
            fg.includes('telecom') ||
            fg.includes('telephonyui') ||
            fg.includes('maps') ||
            fg.includes('waze');
          if (isCallOrNav && !timerRef.current.isPaused) {
            autoPausedForSafeAppRef.current = true;
            clearScheduledFinishNotif();
            setTimer((prev) =>
              prev.isRunning && !prev.isPaused
                ? {
                    ...prev,
                    isPaused: true,
                    remainingSec:
                      prev.endAtMs != null
                        ? Math.max(1, Math.ceil((prev.endAtMs - now) / 1000))
                        : prev.remainingSec,
                    endAtMs: null,
                  }
                : prev
            );
          } else if (!isCallOrNav && autoPausedForSafeAppRef.current && timerRef.current.isPaused) {
            autoPausedForSafeAppRef.current = false;
            const curT = timerRef.current;
            const resumedRemaining = Math.max(1, curT.remainingSec);
            const resumedEndMs = now + resumedRemaining * 1000;
            if (curT.isRunning && resumedRemaining >= 2) {
              clearScheduledFinishNotif();
              scheduleCountdownNotification(
                curT.phase === 'break' ? 'Break Over' : 'Focus Complete!',
                curT.phase === 'break' ? 'Back to focus!' : `${curT.label} finished.`,
                resumedRemaining
              )
                .then((nid) => {
                  scheduledFinishNotifIdRef.current = nid;
                })
                .catch(() => {});
              if (dbRef.current.settings.liveLockTimerEnabled && Platform.OS !== 'web' && curT.phase === 'focus') {
                showLiveFocusNotification(curT.label, resumedEndMs).catch(() => {});
              }
            }
            setTimer((prev) =>
              prev.isRunning && prev.isPaused
                ? { ...prev, isPaused: false, endAtMs: now + prev.remainingSec * 1000 }
                : prev
            );
          }
        } else {
          autoPausedForSafeAppRef.current = false;
        }
        const mProg = Math.min(1, totalFocusHrsRef.current / 10);
        if (Math.abs(mProg - lastMountainProgressRef.current) >= 0.001) {
          lastMountainProgressRef.current = mProg;
          PeakNative.syncMountainProgress(mProg);
        }
      }

      if (changedSettings || dueChanges.length > 0 || nativeEvents.length > 0 || nativeVault.length > 0 || nativeScrolls > 0) {
        setDb((prev) => {
          let nextSettings = changedSettings ? { ...prev.settings, ...changedSettings } : prev.settings;
          if (nativeScrolls > 0) {
            const scrollDay = todayKey(new Date(now));
            const todayBase =
              nextSettings.todayScrollEventsDate === scrollDay
                ? (nextSettings.todayScrollEvents || 0)
                : 0;
            nextSettings = {
              ...nextSettings,
              totalScrollEvents: (nextSettings.totalScrollEvents || 0) + nativeScrolls,
              todayScrollEvents: todayBase + nativeScrolls,
              todayScrollEventsDate: scrollDay,
            };
          }
          let nextItems = prev.blockedItems;
          let nextChanges = prev.delayedChanges;

          if (dueChanges.length > 0) {
            for (const ch of dueChanges) {
              try {
                const payload = JSON.parse(ch.payloadJson) as {
                  itemId?: string;
                  dailyLimitMin?: number;
                  patch?: Partial<SettingsRecord>;
                };
                if (ch.actionType === 'disable_item' && payload.itemId) {
                  nextItems = nextItems.map((it) =>
                    it.id === payload.itemId ? { ...it, isEnabled: false } : it
                  );
                } else if (ch.actionType === 'delete_item' && payload.itemId) {
                  nextItems = nextItems.filter((it) => it.id !== payload.itemId);
                } else if (ch.actionType === 'update_limit' && payload.itemId) {
                  nextItems = nextItems.map((it) =>
                    it.id === payload.itemId
                      ? { ...it, dailyLimitMin: payload.dailyLimitMin ?? it.dailyLimitMin }
                      : it
                  );
                } else if (ch.actionType === 'disable_lockdown') {
                  nextSettings = { ...nextSettings, lockdownActive: false, lockdownUntil: null };
                } else if (ch.actionType === 'reset_friction') {
                  nextSettings = { ...nextSettings, risingFrictionCountToday: 0 };
                } else if (ch.actionType === 'update_settings' && payload.patch) {
                  nextSettings = { ...nextSettings, ...payload.patch };
                }
              } catch {
                // ignore malformed payload
              }
            }
            nextChanges = prev.delayedChanges.map((c) =>
              dueChanges.some((d) => d.id === c.id) ? { ...c, applied: true } : c
            );
          }

          const ingestedEvents: BlockEvent[] = nativeEvents.map((e) => ({
            id: generateId('ev'),
            itemId: e.itemId,
            itemName: e.itemName,
            itemType: e.itemType,
            timestamp: e.timestamp,
            unlocked: false,
            unlockMethod: null,
            reason: e.reason,
            durationSec: 0,
          }));

          const ingestedVault: VaultNotification[] = nativeVault.map((n) => ({
            id: generateId('vn'),
            packageName: n.packageName,
            appName: n.appName,
            title: n.title,
            body: n.body,
            timestamp: n.timestamp,
            released: false,
          }));

          return {
            ...prev,
            settings: nextSettings,
            blockedItems: nextItems,
            delayedChanges: nextChanges,
            blockEvents: ingestedEvents.length > 0 ? [...ingestedEvents, ...prev.blockEvents] : prev.blockEvents,
            vaultNotifications:
              ingestedVault.length > 0 ? [...ingestedVault, ...prev.vaultNotifications] : prev.vaultNotifications,
          };
        });
      }

      // Check active schedule window on minute boundaries (or first tick)
      if (minuteChanged || lastUiNowRef.current === now) {
        const nowDate = new Date(now);
        const dayOfWeek = nowDate.getDay();
        const matched = currentDb.schedules.find(
          (s) => s.enabled && s.days.includes(dayOfWeek) && isTimeWithinWindow(s.startTime, s.endTime, nowDate)
        );
        setEnv((prev) => {
          const nextId = matched?.id ?? null;
          const nextName = matched?.name ?? null;
          if (prev.activeScheduleId === nextId && prev.activeScheduleName === nextName) return prev;
          return { ...prev, activeScheduleId: nextId, activeScheduleName: nextName };
        });
      }

      // Real-time Multi-Condition Automation Rule Evaluation (every 4s when enabled rules exist, 0 work when idle)
      const curEnv = envRef.current;
      const hasEnabledRules = hasEnabledAutoRulesRef.current;
      if (hasEnabledRules && (shouldPoll4s || minuteChanged)) {
        const nowDate = new Date(now);
        const needsWifiSsid = currentDb.automationRules.some(
          (r) =>
            r.enabled &&
            !ruleRequiresLocation(r) &&
            (r.triggerType === 'wifi' || r.conditions?.some((c) => c.type === 'wifi'))
        );
        const wifiSsid =
          needsWifiSsid && curEnv.nativeBridgeAvailable ? PeakNative.getCurrentWifiSsid() : null;
        const evalCtx = {
          nowDate,
          isCharging: curEnv.isCharging,
          batteryLevel: curEnv.batteryLevel,
          wifiSsid: wifiSsid || null,
        };
        const sortedRules = sortRulesByPriority(currentDb.automationRules);
        const triggeredRule = sortedRules.find((r) => {
          if (!r.enabled) return false;
          if (r.lastTriggeredAt && now - r.lastTriggeredAt < 5 * 60 * 1000) return false;
          // Rules with GPS conditions are evaluated in the GPS watcher below.
          if (ruleRequiresLocation(r)) return false;
          return evaluateRuleConditions(r, evalCtx);
        });
        if (triggeredRule) {
          const actions = getRuleActions(triggeredRule);
          const alreadyActive =
            currentDb.settings.activeProfileId === actions.profileId &&
            (!actions.startLockdownMinutes ||
              (currentDb.settings.lockdownActive &&
                (currentDb.settings.lockdownUntil ?? 0) > now + 60_000)) &&
            (!actions.enableDnd || currentDb.settings.autoDndEnabled) &&
            (!actions.soundPreset || soundEngine.getPreset() === actions.soundPreset);
          if (!alreadyActive) {
            if (actions.enableDnd && curEnv.nativeBridgeAvailable) {
              lastAutoDndRef.current = true;
              PeakNative.setDndEnabled(true);
            }
            if (actions.soundPreset) {
              soundEngine.play(actions.soundPreset);
            }
            setDb((prev) => {
              const nextLockdownUntil =
                actions.startLockdownMinutes && actions.startLockdownMinutes > 0
                  ? Math.max(
                      prev.settings.lockdownUntil ?? 0,
                      now + actions.startLockdownMinutes * 60_000
                    )
                  : prev.settings.lockdownUntil;
              return {
                ...prev,
                settings: {
                  ...prev.settings,
                  activeProfileId: actions.profileId,
                  ...(actions.enableDnd ? { autoDndEnabled: true } : {}),
                  ...(actions.startLockdownMinutes && actions.startLockdownMinutes > 0
                    ? { lockdownActive: true, lockdownUntil: nextLockdownUntil }
                    : {}),
                },
                automationRules: prev.automationRules.map((r) =>
                  r.id === triggeredRule.id ? { ...r, lastTriggeredAt: now } : r
                ),
              };
            });
          }
        }
      }

      // Real-time Exam Countdown Auto-Tightening (once per minute)
      if (minuteChanged && currentDb.settings.examStrictnessAuto && currentDb.settings.examDate) {
        const dLeft = daysUntilDate(currentDb.settings.examDate);
        if (dLeft !== null && dLeft >= 0 && dLeft <= 14) {
          const desiredMinFriction = dLeft <= 3 ? 3 : dLeft <= 7 ? 2 : 1;
          if (
            !currentDb.settings.risingFrictionEnabled ||
            currentDb.settings.risingFrictionCountToday < desiredMinFriction
          ) {
            setDb((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                risingFrictionEnabled: true,
                risingFrictionCountToday: Math.max(
                  prev.settings.risingFrictionCountToday,
                  desiredMinFriction
                ),
              },
            }));
          }
        }
      }

      // Real-time GPS Geofence Distance Watcher (every 3m, or 5m under Battery-Saver Shield)
      const geoBattPct = curEnv.batteryLevel !== null ? Math.round(curEnv.batteryLevel * 100) : null;
      const geoIntervalMs =
        dbRef.current.settings.batterySaverShieldEnabled &&
        !curEnv.isCharging &&
        geoBattPct !== null &&
        geoBattPct <= (dbRef.current.settings.batterySaverThresholdPct ?? 20)
          ? 300_000
          : 180_000;
      const hasLocRules = hasEnabledRules && currentDb.automationRules.some((r) => r.enabled && ruleRequiresLocation(r));
      if (hasLocRules && Platform.OS !== 'web' && now - lastGeoPollRef.current >= geoIntervalMs) {
        const locRules = sortRulesByPriority(currentDb.automationRules).filter(
          (r) => r.enabled && ruleRequiresLocation(r)
        );
        lastGeoPollRef.current = now;
        (async () => {
          try {
            const Location = await import('expo-location');
            const perm = await Location.getForegroundPermissionsAsync();
            if (perm.status !== 'granted') return;
            const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
            const latestEnv = envRef.current;
            const geoWifiSsid = latestEnv.nativeBridgeAvailable
              ? PeakNative.getCurrentWifiSsid()
              : null;
            const geoEvalCtx = {
              nowDate: new Date(),
              isCharging: latestEnv.isCharging,
              batteryLevel: latestEnv.batteryLevel,
              wifiSsid: geoWifiSsid || null,
              gps: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
            };
            const matchedGeo = locRules.find((r) => {
              if (r.lastTriggeredAt && Date.now() - r.lastTriggeredAt < 5 * 60 * 1000) return false;
              return evaluateRuleConditions(r, geoEvalCtx);
            });
            if (matchedGeo) {
              const actions = getRuleActions(matchedGeo);
              const snap = dbRef.current;
              const nowTs = Date.now();
              const alreadyActive =
                snap.settings.activeProfileId === actions.profileId &&
                (!actions.startLockdownMinutes ||
                  (snap.settings.lockdownActive &&
                    (snap.settings.lockdownUntil ?? 0) > nowTs + 60_000)) &&
                (!actions.enableDnd || snap.settings.autoDndEnabled) &&
                (!actions.soundPreset || soundEngine.getPreset() === actions.soundPreset);
              if (!alreadyActive) {
                if (actions.enableDnd && latestEnv.nativeBridgeAvailable) {
                  lastAutoDndRef.current = true;
                  PeakNative.setDndEnabled(true);
                }
                if (actions.soundPreset) {
                  soundEngine.play(actions.soundPreset);
                }
                setDb((prev) => {
                  const nextLockdownUntil =
                    actions.startLockdownMinutes && actions.startLockdownMinutes > 0
                      ? Math.max(
                          prev.settings.lockdownUntil ?? 0,
                          nowTs + actions.startLockdownMinutes * 60_000
                        )
                      : prev.settings.lockdownUntil;
                  return {
                    ...prev,
                    settings: {
                      ...prev.settings,
                      activeProfileId: actions.profileId,
                      ...(actions.enableDnd ? { autoDndEnabled: true } : {}),
                      ...(actions.startLockdownMinutes && actions.startLockdownMinutes > 0
                        ? { lockdownActive: true, lockdownUntil: nextLockdownUntil }
                        : {}),
                    },
                    automationRules: prev.automationRules.map((r) =>
                      r.id === matchedGeo.id ? { ...r, lastTriggeredAt: nowTs } : r
                    ),
                  };
                });
              }
            }
          } catch {
            // non-fatal GPS read guard
          }
        })();
      }

      // Real-time Android UsageStatsManager polling (30s normal / 90s Battery-Saver Shield)
      const usagePollBattPct = curEnv.batteryLevel !== null ? Math.round(curEnv.batteryLevel * 100) : null;
      const usagePollIntervalMs =
        dbRef.current.settings.batterySaverShieldEnabled &&
        !curEnv.isCharging &&
        usagePollBattPct !== null &&
        usagePollBattPct <= (dbRef.current.settings.batterySaverThresholdPct ?? 20)
          ? 90_000
          : 30_000;
      const hasAppRules = currentDb.blockedItems.some((b) => b.type === 'app');
      if (hasAppRules && curEnv.nativeBridgeAvailable && now - lastUsagePollRef.current >= usagePollIntervalMs) {
        lastUsagePollRef.current = now;
        const usageRows = PeakNative.getUsageStatsToday();
        if (usageRows.length > 0) {
          const usageMap = new Map<string, number>();
          const launchMap = new Map<string, number>();
          for (const u of usageRows) {
            const key = u.packageName.toLowerCase();
            const sec = Math.round(u.totalTimeMs / 1000);
            if (sec > 0) usageMap.set(key, Math.max(usageMap.get(key) ?? 0, sec));
            if (typeof u.launchesToday === 'number' && u.launchesToday > 0) {
              launchMap.set(key, Math.max(launchMap.get(key) ?? 0, u.launchesToday));
            }
          }
          setDb((prev) => {
            let changed = false;
            let walletDrainSec = 0;
            const nextItems = prev.blockedItems.map((it) => {
              if (it.type !== 'app') return it;
              const pkgKey = it.identifier.toLowerCase();
              const liveSec = usageMap.get(pkgKey);
              const liveLaunches = launchMap.get(pkgKey);
              const nextUsedSec = liveSec !== undefined ? liveSec : it.usedTodaySec;
              const nextLaunches =
                liveLaunches !== undefined ? Math.max(it.launchesToday, liveLaunches) : it.launchesToday;
              if (nextUsedSec !== it.usedTodaySec || nextLaunches !== it.launchesToday) {
                changed = true;
                const delta = nextUsedSec - it.usedTodaySec;
                if (
                  delta > 0 &&
                  delta <= 300 &&
                  it.isEnabled &&
                  !it.isWhitelisted &&
                  prev.settings.walletBalanceSec > 0 &&
                  !!it.tempUnlockUntil &&
                  it.tempUnlockUntil > now
                ) {
                  walletDrainSec += delta;
                }
                return { ...it, usedTodaySec: nextUsedSec, launchesToday: nextLaunches };
              }
              return it;
            });
            if (!changed) return prev;
            if (walletDrainSec > 0 && prev.settings.walletBalanceSec > 0) {
              const nextWallet = Math.max(0, prev.settings.walletBalanceSec - walletDrainSec);
              return {
                ...prev,
                settings: { ...prev.settings, walletBalanceSec: nextWallet },
                blockedItems: nextItems,
              };
            }
            return { ...prev, blockedItems: nextItems };
          });
        }
      }
    }, 1000);

    return () => clearInterval(id);
  }, [appActive, hapticTap, recordFocusCompletion, clearScheduledFinishNotif]);

  const theme = useMemo<FocusTheme>(() => {
    const mode = db.settings.theme;
    const base =
      mode === 'light'
        ? LightTheme
        : mode === 'dark'
        ? DarkTheme
        : systemScheme === 'light'
        ? LightTheme
        : DarkTheme;
    return applyAccentPreset(base, db.settings.accentPreset, db.settings.customAccentHex);
  }, [db.settings.theme, db.settings.accentPreset, db.settings.customAccentHex, systemScheme]);

  // Actions
  const updateSettings = useCallback((patch: Partial<SettingsRecord>) => {
    if (patch.notificationSound) {
      setActiveNotificationSound(patch.notificationSound);
    }
    setDb((prev) => {
      const now = Date.now();
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > now;
      const isQuick =
        prev.settings.quickBlockActive && !!prev.settings.quickBlockUntil && prev.settings.quickBlockUntil > now;
      const isNightCurfew =
        !!prev.settings.nightCurfewEnabled &&
        isTimeWithinWindow(prev.settings.nightCurfewStart ?? '23:00', prev.settings.nightCurfewEnd ?? '07:00', new Date(now));
      const isMorningGate =
        !!prev.settings.morningDopamineGateEnabled &&
        !hasMorningGateCleared(prev.sessions, prev.timetableBlocks, new Date(now));
      const isTempShieldActive = isLockdown || isQuick || isNightCurfew || isMorningGate;
      const isStrictActive = isTempShieldActive || !!prev.settings.earnedOnlyAccessEnabled;

      const isAuthorizedBreakGlass =
        patch.breakGlassUnlockAt === null &&
        !!prev.settings.breakGlassUnlockAt &&
        prev.settings.breakGlassUnlockAt <= now;

      const safePatch: Partial<SettingsRecord> = { ...patch };
      if (isLockdown && !isAuthorizedBreakGlass) {
        if (safePatch.lockdownActive === false) delete safePatch.lockdownActive;
        if (
          safePatch.lockdownUntil !== undefined &&
          (safePatch.lockdownUntil === null || safePatch.lockdownUntil < (prev.settings.lockdownUntil ?? 0))
        ) {
          delete safePatch.lockdownUntil;
        }
        if (safePatch.quickBlockActive === false) delete safePatch.quickBlockActive;
        if (
          safePatch.quickBlockUntil !== undefined &&
          (safePatch.quickBlockUntil === null || safePatch.quickBlockUntil < (prev.settings.quickBlockUntil ?? 0))
        ) {
          delete safePatch.quickBlockUntil;
        }
        if (safePatch.pinHash !== undefined) delete safePatch.pinHash;
        if (safePatch.biometricLockEnabled === false && prev.settings.biometricLockEnabled) {
          delete safePatch.biometricLockEnabled;
        }
      }
      if ((isQuick || isLockdown) && !isAuthorizedBreakGlass) {
        if (safePatch.quickBlockActive === false && prev.settings.quickBlockActive) {
          delete safePatch.quickBlockActive;
        }
        if (
          safePatch.quickBlockUntil !== undefined &&
          (safePatch.quickBlockUntil === null || safePatch.quickBlockUntil < (prev.settings.quickBlockUntil ?? 0))
        ) {
          delete safePatch.quickBlockUntil;
        }
      }
      if (isStrictActive && !isAuthorizedBreakGlass) {
        if (safePatch.pinHash !== undefined) delete safePatch.pinHash;
        if (safePatch.biometricLockEnabled === false && prev.settings.biometricLockEnabled) {
          delete safePatch.biometricLockEnabled;
        }
        if (
          safePatch.breakGlassUnlockAt !== undefined &&
          safePatch.breakGlassUnlockAt !== null &&
          safePatch.breakGlassUnlockAt <= now
        ) {
          delete safePatch.breakGlassUnlockAt;
        }
        if (safePatch.breakGlassWaitMin !== undefined) {
          delete safePatch.breakGlassWaitMin;
        }
      }
      if (isStrictActive) {
        const protectedKeys = [
          'clockTamperGuard',
          'settingsGuard',
          'splitScreenBlock',
          'inAppBrowserBlock',
          'rebootResume',
          'morningDopamineGateEnabled',
          'nightCurfewEnabled',
          'relapseLockdownEnabled',
          'antiHoppingCooldownEnabled',
          'regretReplayEnabled',
          'allowOnlyMode',
          'newAppAutoBlock',
        ] as const;
        for (const k of protectedKeys) {
          if (safePatch[k] === false && prev.settings[k]) {
            delete safePatch[k];
          }
        }
        if (safePatch.earnedOnlyAccessEnabled === false && prev.settings.earnedOnlyAccessEnabled && isTempShieldActive) {
          delete safePatch.earnedOnlyAccessEnabled;
        }
        if (
          prev.settings.activeProfileId &&
          safePatch.activeProfileId !== undefined &&
          safePatch.activeProfileId !== prev.settings.activeProfileId
        ) {
          delete safePatch.activeProfileId;
        }
        if (isTempShieldActive) {
          delete safePatch.nightCurfewStart;
          delete safePatch.nightCurfewEnd;
        }
      }
      return { ...prev, settings: { ...prev.settings, ...safePatch } };
    });
  }, []);

  const startQuickBlock = useCallback(
    (minutes: number) => {
      const safeMin = Math.max(1, minutes);
      const now = Date.now();
      const prevUntil = dbRef.current.settings.quickBlockUntil ?? 0;
      const until = Math.max(prevUntil, now + safeMin * 60 * 1000);
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          quickBlockActive: true,
          quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, until),
        },
      }));
      PeakNative.setQuickBlock(until);
      clearQuickBlockNotif();
      scheduleCountdownNotification(
        'Quick Block Finished',
        'Your quick focus block has ended.',
        Math.max(1, Math.ceil((until - now) / 1000))
      )
        .then((id) => {
          quickBlockNotifIdRef.current = id;
        })
        .catch(() => {});
      hapticTap('success');
    },
    [hapticTap, clearQuickBlockNotif]
  );

  const stopQuickBlock = useCallback(() => {
    const s = dbRef.current.settings;
    if (s.lockdownActive && !!s.lockdownUntil && s.lockdownUntil > Date.now()) {
      hapticTap('warning');
      return;
    }
    clearQuickBlockNotif();
    setDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, quickBlockActive: false, quickBlockUntil: null },
    }));
    PeakNative.setQuickBlock(0);
    hapticTap('medium');
  }, [hapticTap, clearQuickBlockNotif]);

  const startLockdown = useCallback(
    (minutes: number) => {
      const safeMin = Math.max(1, minutes);
      const now = Date.now();
      const until = Math.max(dbRef.current.settings.lockdownUntil ?? 0, now + safeMin * 60 * 1000);
      const quickUntil = Math.max(dbRef.current.settings.quickBlockUntil ?? 0, until);
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          lockdownActive: true,
          lockdownUntil: Math.max(prev.settings.lockdownUntil ?? 0, until),
          quickBlockActive: true,
          quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, quickUntil),
        },
      }));
      PeakNative.setQuickBlock(quickUntil);
      scheduleCountdownNotification(
        'Lockdown Complete',
        'Your lockdown commitment has ended.',
        Math.max(1, Math.ceil((until - now) / 1000))
      ).catch(() => {});
      hapticTap('warning');
    },
    [hapticTap]
  );

  const useStreakFreeze = useCallback((): boolean => {
    const today = todayKey();
    if (dbRef.current.settings.streakFreezesRemaining <= 0) return false;
    setDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        streakFreezesRemaining: Math.max(0, prev.settings.streakFreezesRemaining - 1),
      },
      streak: {
        ...prev.streak,
        frozenDates: prev.streak.frozenDates.includes(today)
          ? prev.streak.frozenDates
          : [...prev.streak.frozenDates, today],
      },
    }));
    hapticTap('success');
    return true;
  }, [hapticTap]);

  const queueDelayedChange = useCallback(
    (
      change: Omit<DelayedChange, 'id' | 'applied' | 'cancelled' | 'createdAt' | 'executeAfter'> & {
        delayHours?: number;
      }
    ) => {
      const hours = change.delayHours ?? 24;
      const entry: DelayedChange = {
        id: generateId('dly'),
        description: change.description,
        actionType: change.actionType,
        payloadJson: change.payloadJson,
        executeAfter: Date.now() + hours * 60 * 60 * 1000,
        applied: false,
        cancelled: false,
        createdAt: Date.now(),
      };
      setDb((prev) => ({ ...prev, delayedChanges: [entry, ...prev.delayedChanges] }));
      hapticTap('warning');
    },
    [hapticTap]
  );

  const cancelDelayedChange = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      delayedChanges: prev.delayedChanges.map((c) => (c.id === id ? { ...c, cancelled: true } : c)),
    }));
  }, []);

  const addBlockedItem = useCallback(
    (input: {
      type: BlockedItemType;
      name: string;
      identifier: string;
      category?: string;
      dailyLimitMin?: number;
      launchLimit?: number;
      sessionCapMin?: number;
      blockReels?: boolean;
      blockExplore?: boolean;
      isWhitelisted?: boolean;
    }): BlockedItem => {
      const normalizedId =
        input.type === 'website' ? normalizeDomain(input.identifier) : input.identifier.trim();
      const item: BlockedItem = {
        id: generateId('item'),
        type: input.type,
        name: input.name.trim() || normalizedId,
        identifier: normalizedId,
        category: input.category ?? (input.type === 'website' ? 'Website' : input.type === 'keyword' ? 'Keyword' : 'App'),
        dailyLimitMin: input.dailyLimitMin ?? 0,
        usedTodaySec: 0,
        lastUsageDate: todayKey(),
        launchLimit: input.launchLimit ?? 0,
        launchesToday: 0,
        sessionCapMin: input.sessionCapMin ?? 0,
        isWhitelisted: input.isWhitelisted ?? false,
        blockReels: input.blockReels ?? false,
        blockExplore: input.blockExplore ?? false,
        swipeBudget: 0,
        pauseSec: 10,
        taperPercent: 0,
        taperStartDay: Math.floor(Date.now() / 86400000),
        isEnabled: true,
        tempUnlockUntil: null,
        installedAt: null,
        createdAt: Date.now(),
      };
      setDb((prev) => {
        const exists = prev.blockedItems.some(
          (b) => b.type === item.type && b.identifier.toLowerCase() === item.identifier.toLowerCase()
        );
        if (exists) return prev;
        return { ...prev, blockedItems: [item, ...prev.blockedItems] };
      });
      hapticTap('light');
      return item;
    },
    [hapticTap]
  );

  const isStrictRuleProtected = (
    prev: FocusDatabaseSnapshot,
    target: BlockedItem | undefined,
    now: number
  ): boolean => {
    const isLockdown =
      prev.settings.lockdownActive &&
      !!prev.settings.lockdownUntil &&
      prev.settings.lockdownUntil > now;
    const isQuick =
      prev.settings.quickBlockActive &&
      !!prev.settings.quickBlockUntil &&
      prev.settings.quickBlockUntil > now;
    const isFocusRunning = timerRef.current.isRunning && timerRef.current.phase === 'focus';
    const isNightCurfew =
      !!prev.settings.nightCurfewEnabled &&
      isTimeWithinWindow(prev.settings.nightCurfewStart ?? '23:00', prev.settings.nightCurfewEnd ?? '07:00', new Date(now));
    const todayDt = new Date(now);
    const todayStr = todayKey(todayDt);
    const todayDow = todayDt.getDay();
    const nowMin = todayDt.getHours() * 60 + todayDt.getMinutes();
    const isMorningGate =
      !!prev.settings.morningDopamineGateEnabled &&
      !prev.sessions.some((s) => s.completed && todayKey(new Date(s.startTime)) === todayStr) &&
      !prev.timetableBlocks.some(
        (b) =>
          (b.autoBlock || b.autoPomodoro) &&
          b.day === todayDow &&
          parseHHMM(b.startTime) < parseHHMM(b.endTime) &&
          parseHHMM(b.endTime) <= nowMin
      );
    const hasActiveStrictSchedule = prev.schedules.some(
      (sch) =>
        sch.enabled &&
        sch.strict &&
        sch.days.includes(todayDow) &&
        isTimeWithinWindow(sch.startTime, sch.endTime, todayDt)
    );
    const hasActiveTimetableBlock = prev.timetableBlocks.some(
      (b) =>
        b.autoBlock &&
        b.day === todayDow &&
        !b.completedDates?.includes(todayStr) &&
        isTimeWithinWindow(b.startTime, b.endTime, todayDt)
    );
    const isStrictBlocked =
      isLockdown ||
      isFocusRunning ||
      isNightCurfew ||
      isMorningGate ||
      hasActiveStrictSchedule ||
      hasActiveTimetableBlock ||
      !!prev.settings.earnedOnlyAccessEnabled ||
      isQuick;
    if (isStrictBlocked && (!target || target.isEnabled)) return true;

    const sharedBudgetMin = prev.settings.sharedDailyBudgetMin ?? 0;
    const sharedUsedSec =
      sharedBudgetMin > 0
        ? prev.blockedItems
            .filter((it) => it.type === 'app' && it.isEnabled && !it.isWhitelisted)
            .reduce((acc, it) => acc + it.usedTodaySec, 0)
        : 0;
    if (
      target &&
      target.isEnabled &&
      !target.isWhitelisted &&
      ((target.dailyLimitMin > 0 && target.usedTodaySec >= target.dailyLimitMin * 60) ||
        (target.launchLimit > 0 && target.launchesToday >= target.launchLimit) ||
        (sharedBudgetMin > 0 && sharedUsedSec >= sharedBudgetMin * 60) ||
        (prev.settings.newAppAutoBlock &&
          !!target.installedAt &&
          now - target.installedAt < 24 * 60 * 60 * 1000))
    ) {
      return true;
    }
    return false;
  };

  const updateBlockedItem = useCallback((id: string, patch: Partial<BlockedItem>) => {
    setDb((prev) => {
      const now = Date.now();
      const target = prev.blockedItems.find((it) => it.id === id);
      const looseningLimit =
        !!target &&
        ((patch.isEnabled === false && target.isEnabled) ||
          (patch.isWhitelisted === true && !target.isWhitelisted) ||
          (patch.blockReels === false && target.blockReels) ||
          (patch.blockExplore === false && target.blockExplore) ||
          (typeof patch.dailyLimitMin === 'number' &&
            patch.dailyLimitMin > target.dailyLimitMin &&
            (target.dailyLimitMin === 0 || patch.dailyLimitMin > 0)) ||
          (typeof patch.launchLimit === 'number' &&
            ((target.launchLimit > 0 && patch.launchLimit === 0) || patch.launchLimit > target.launchLimit)) ||
          (typeof patch.sessionCapMin === 'number' &&
            ((target.sessionCapMin > 0 && patch.sessionCapMin === 0) || patch.sessionCapMin > target.sessionCapMin)) ||
          (typeof patch.swipeBudget === 'number' &&
            ((target.swipeBudget > 0 && patch.swipeBudget === 0) || patch.swipeBudget > target.swipeBudget)));
      if (looseningLimit && isStrictRuleProtected(prev, target, now)) {
        return prev;
      }
      return {
        ...prev,
        blockedItems: prev.blockedItems.map((it) => (it.id === id ? { ...it, ...patch } : it)),
      };
    });
  }, []);

  const removeBlockedItem = useCallback((id: string) => {
    setDb((prev) => {
      const now = Date.now();
      const target = prev.blockedItems.find((it) => it.id === id);
      if (isStrictRuleProtected(prev, target, now)) {
        return prev;
      }
      return {
        ...prev,
        blockedItems: prev.blockedItems.filter((it) => it.id !== id),
      };
    });
  }, []);

  const logBlockEvent = useCallback((event: Omit<BlockEvent, 'id' | 'timestamp'>) => {
    const entry: BlockEvent = {
      id: generateId('ev'),
      timestamp: Date.now(),
      ...event,
    };
    setDb((prev) => ({ ...prev, blockEvents: [entry, ...prev.blockEvents].slice(0, 500) }));
  }, []);

  const grantTempUnlock = useCallback(
    (id: string, minutes: number, method: UnlockMethod, reason: string) => {
      const now = Date.now();
      const curSettings = dbRef.current.settings;
      const today = todayKey(new Date(now));
      const curfewActive =
        !!curSettings.nightCurfewEnabled &&
        isTimeWithinWindow(curSettings.nightCurfewStart ?? '23:00', curSettings.nightCurfewEnd ?? '07:00', new Date(now));
      if (curfewActive) {
        hapticTap('warning');
        return;
      }
      const morningGateBlocked =
        !!curSettings.morningDopamineGateEnabled &&
        !hasMorningGateCleared(dbRef.current.sessions, dbRef.current.timetableBlocks, new Date(now));
      if (morningGateBlocked && method !== 'pin') {
        hapticTap('warning');
        return;
      }
      const lockdownOn =
        curSettings.lockdownActive && !!curSettings.lockdownUntil && curSettings.lockdownUntil > now;
      if (lockdownOn && method !== 'pin') {
        hapticTap('warning');
        return;
      }
      if (curSettings.earnedOnlyAccessEnabled && method !== 'wallet' && method !== 'pin') {
        hapticTap('warning');
        return;
      }
      const until = now + minutes * 60 * 1000;
      setDb((prev) => {
        const target = prev.blockedItems.find((b) => b.id === id);
        const event: BlockEvent = {
          id: generateId('ev'),
          itemId: target?.id ?? null,
          itemName: target?.name ?? 'Blocked App',
          itemType: target?.type ?? 'app',
          timestamp: Date.now(),
          unlocked: true,
          unlockMethod: method,
          reason,
          durationSec: minutes * 60,
        };
        const relapsePenalty =
          method === 'emergency' && !!prev.settings.relapseLockdownEnabled;
        const penaltyUntil = Date.now() + 30 * 60 * 1000;
        return {
          ...prev,
          settings: {
            ...prev.settings,
            risingFrictionCountToday:
              prev.settings.risingFrictionLastDate === today
                ? prev.settings.risingFrictionCountToday + 1
                : 1,
            risingFrictionLastDate: today,
            focusDebtMin: (prev.settings.focusDebtMin ?? 0) + Math.max(5, Math.round(minutes)),
            ...(relapsePenalty
              ? {
                  quickBlockActive: true,
                  quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, penaltyUntil),
                  walletBalanceSec: Math.max(0, prev.settings.walletBalanceSec - 600),
                }
              : {}),
          },
          blockedItems: prev.blockedItems.map((it) =>
            it.id === id
              ? { ...it, tempUnlockUntil: until, launchesToday: it.launchesToday + 1 }
              : it
          ),
          blockEvents: [event, ...prev.blockEvents],
        };
      });
      if (method === 'emergency' && dbRef.current.settings.relapseLockdownEnabled) {
        const penaltyUntil = Math.max(dbRef.current.settings.quickBlockUntil ?? 0, Date.now() + 30 * 60 * 1000);
        PeakNative.setQuickBlock(penaltyUntil);
      }
      hapticTap('warning');
    },
    [hapticTap]
  );

  // Profiles, Schedules, Automation
  const addProfile = useCallback((profile: Omit<FocusProfile, 'id' | 'createdAt' | 'isSystem'>) => {
    const p: FocusProfile = { ...profile, id: generateId('prof'), isSystem: false, createdAt: Date.now() };
    setDb((prev) => ({ ...prev, profiles: [...prev.profiles, p] }));
  }, []);

  const updateProfile = useCallback((id: string, patch: Partial<FocusProfile>) => {
    setDb((prev) => {
      const now = Date.now();
      const isProtected =
        prev.settings.activeProfileId === id && isStrictRuleProtected(prev, undefined, now);
      if (isProtected && (patch.itemIds !== undefined || patch.mode !== undefined || patch.strict === false)) {
        return prev;
      }
      return {
        ...prev,
        profiles: prev.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      };
    });
  }, []);

  const deleteProfile = useCallback((id: string) => {
    setDb((prev) => {
      const now = Date.now();
      if (prev.settings.activeProfileId === id && isStrictRuleProtected(prev, undefined, now)) {
        return prev;
      }
      return {
        ...prev,
        profiles: prev.profiles.filter((p) => p.id !== id || p.isSystem),
      };
    });
  }, []);

  const isScheduleCurrentlyActive = (s: ScheduleRecord, nowDt: Date): boolean => {
    if (!s.enabled) return false;
    const dow = nowDt.getDay();
    const prevDow = (dow + 6) % 7;
    const curMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const sMin = parseHHMM(s.startTime);
    const eMin = parseHHMM(s.endTime);
    const overnight = sMin > eMin;
    const dayMatch = s.days.includes(dow) || (overnight && curMin < eMin && s.days.includes(prevDow));
    return dayMatch && isTimeWithinWindow(s.startTime, s.endTime, nowDt);
  };

  const addSchedule = useCallback((sch: Omit<ScheduleRecord, 'id' | 'createdAt'>) => {
    const entry: ScheduleRecord = { ...sch, id: generateId('sch'), createdAt: Date.now() };
    setDb((prev) => ({ ...prev, schedules: [entry, ...prev.schedules] }));
    hapticTap('light');
  }, [hapticTap]);

  const updateSchedule = useCallback((id: string, patch: Partial<ScheduleRecord>) => {
    setDb((prev) => {
      const nowDt = new Date();
      const target = prev.schedules.find((s) => s.id === id);
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowDt.getTime();
      if (
        target &&
        (isLockdown || (target.strict && isScheduleCurrentlyActive(target, nowDt))) &&
        (patch.enabled === false || patch.startTime !== undefined || patch.endTime !== undefined || patch.days !== undefined)
      ) {
        return prev;
      }
      return {
        ...prev,
        schedules: prev.schedules.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
    });
  }, []);

  const deleteSchedule = useCallback((id: string) => {
    setDb((prev) => {
      const nowDt = new Date();
      const target = prev.schedules.find((s) => s.id === id);
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowDt.getTime();
      if (target && (isLockdown || (target.strict && isScheduleCurrentlyActive(target, nowDt)))) {
        return prev;
      }
      return { ...prev, schedules: prev.schedules.filter((s) => s.id !== id) };
    });
  }, []);

  const addAutomationRule = useCallback((rule: Omit<AutomationRule, 'id' | 'createdAt' | 'lastTriggeredAt'>) => {
    const primaryCond = rule.conditions && rule.conditions.length > 0 ? rule.conditions[0] : null;
    const entry: AutomationRule = {
      ...rule,
      triggerType: primaryCond ? primaryCond.type : rule.triggerType,
      triggerValue: primaryCond ? primaryCond.value : rule.triggerValue,
      latitude: primaryCond?.latitude ?? rule.latitude,
      longitude: primaryCond?.longitude ?? rule.longitude,
      radiusMeters: primaryCond?.radiusMeters ?? rule.radiusMeters,
      profileId: rule.actions?.profileId || rule.profileId,
      priority: rule.priority ?? 'normal',
      id: generateId('rule'),
      lastTriggeredAt: null,
      createdAt: Date.now(),
    };
    setDb((prev) => ({ ...prev, automationRules: [entry, ...prev.automationRules] }));
    hapticTap('light');
  }, [hapticTap]);

  const updateAutomationRule = useCallback((id: string, patch: Partial<AutomationRule>) => {
    setDb((prev) => {
      const now = Date.now();
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > now;
      if (isLockdown && (patch.enabled === false || patch.conditions !== undefined || patch.actions !== undefined)) {
        return prev;
      }
      return {
        ...prev,
        automationRules: prev.automationRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      };
    });
  }, []);

  const deleteAutomationRule = useCallback((id: string) => {
    setDb((prev) => {
      const now = Date.now();
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > now;
      if (isLockdown) return prev;
      return {
        ...prev,
        automationRules: prev.automationRules.filter((r) => r.id !== id),
      };
    });
  }, []);

  // Focus timer
  const startFocusSession = useCallback(
    (opts: {
      label: string;
      mode: 'custom' | 'pomodoro';
      focusMin: number;
      breakMin?: number;
      cyclesTarget?: number;
      taskId?: string | null;
      profileId?: string | null;
      timetableEndMs?: number | null;
      source?: 'task' | 'timetable' | 'planner' | 'manual';
    }) => {
      // Guard: never overwrite an active running timer with a new/shorter session
      if (timerRef.current.isRunning) {
        hapticTap('warning');
        return;
      }
      const now = Date.now();
      const totalSec = Math.max(60, Math.round(opts.focusMin * 60));
      const endAtMs = opts.timetableEndMs
        ? Math.min(now + totalSec * 1000, opts.timetableEndMs)
        : now + totalSec * 1000;
      const initialRemainingSec = Math.max(1, Math.ceil((endAtMs - now) / 1000));
      setTimer({
        sessionId: generateId('sess'),
        label: opts.label.trim() || 'Deep Focus',
        mode: opts.mode,
        phase: 'focus',
        isRunning: true,
        isPaused: false,
        taskId: opts.taskId ?? null,
        profileId: opts.profileId ?? null,
        totalSec,
        remainingSec: initialRemainingSec,
        focusCycleMin: opts.focusMin,
        breakCycleMin: opts.breakMin ?? 5,
        cyclesTarget: opts.cyclesTarget ?? (opts.mode === 'pomodoro' ? 4 : 1),
        cyclesCompleted: 0,
        startedAt: now,
        accumulatedFocusSec: 0,
        endAtMs,
        timetableEndMs: opts.timetableEndMs ?? null,
        source: opts.source ?? (opts.taskId ? 'task' : opts.timetableEndMs ? 'timetable' : 'manual'),
      });
      clearScheduledFinishNotif();
      scheduleCountdownNotification('Focus Complete!', `${opts.label} finished.`, initialRemainingSec)
        .then((id) => {
          scheduledFinishNotifIdRef.current = id;
        })
        .catch(() => {});
      if (db.settings.liveLockTimerEnabled && Platform.OS !== 'web') {
        showLiveFocusNotification(opts.label.trim() || 'Deep Focus', endAtMs).catch(() => {});
      }
      hapticTap('success');
    },
    [hapticTap, db.settings.liveLockTimerEnabled, clearScheduledFinishNotif]
  );

  useEffect(() => {
    startFocusSessionRef.current = startFocusSession;
  }, [startFocusSession]);

  const pauseFocusSession = useCallback(() => {
    const now = Date.now();
    if (isSessionLocked(timerRef.current, dbRef.current, now)) {
      hapticTap('warning');
      return;
    }
    clearScheduledFinishNotif();
    setTimer((prev) => ({
      ...prev,
      isPaused: true,
      remainingSec:
        prev.endAtMs != null ? Math.max(1, Math.ceil((prev.endAtMs - now) / 1000)) : prev.remainingSec,
      endAtMs: null,
    }));
    hapticTap('light');
  }, [hapticTap, clearScheduledFinishNotif]);

  const resumeFocusSession = useCallback(() => {
    const now = Date.now();
    const cur = timerRef.current;
    if (cur.isRunning && cur.remainingSec >= 2) {
      clearScheduledFinishNotif();
      scheduleCountdownNotification(
        cur.phase === 'break' ? 'Break Over' : 'Focus Complete!',
        cur.phase === 'break' ? 'Back to focus!' : `${cur.label} finished.`,
        cur.remainingSec
      )
        .then((id) => {
          scheduledFinishNotifIdRef.current = id;
        })
        .catch(() => {});
      if (dbRef.current.settings.liveLockTimerEnabled && Platform.OS !== 'web' && cur.phase === 'focus') {
        showLiveFocusNotification(cur.label, now + cur.remainingSec * 1000).catch(() => {});
      }
    }
    setTimer((prev) => ({
      ...prev,
      isPaused: false,
      endAtMs: prev.isRunning ? now + prev.remainingSec * 1000 : prev.endAtMs,
    }));
    hapticTap('light');
  }, [hapticTap, clearScheduledFinishNotif]);

  const extendFocusSession = useCallback(
    (minutes: number) => {
      const addSec = Math.max(1, Math.round(minutes * 60));
      const cur = timerRef.current;
      if (!cur.isRunning) return;
      const nextRemaining = cur.remainingSec + addSec;
      if (!cur.isPaused && nextRemaining >= 2) {
        clearScheduledFinishNotif();
        scheduleCountdownNotification(
          cur.phase === 'break' ? 'Break Over' : 'Focus Complete!',
          cur.phase === 'break' ? 'Back to focus!' : `${cur.label} finished.`,
          nextRemaining
        )
          .then((id) => {
            scheduledFinishNotifIdRef.current = id;
          })
          .catch(() => {});
        if (dbRef.current.settings.liveLockTimerEnabled && Platform.OS !== 'web') {
          const nextEnd = (cur.endAtMs ?? Date.now() + cur.remainingSec * 1000) + addSec * 1000;
          showLiveFocusNotification(cur.label, nextEnd).catch(() => {});
        }
      }
      setTimer((prev) =>
        prev.isRunning
          ? {
              ...prev,
              totalSec: prev.totalSec + addSec,
              remainingSec: prev.remainingSec + addSec,
              endAtMs: prev.endAtMs ? prev.endAtMs + addSec * 1000 : prev.endAtMs,
              timetableEndMs: prev.timetableEndMs ? prev.timetableEndMs + addSec * 1000 : prev.timetableEndMs,
            }
          : prev
      );
      hapticTap('medium');
    },
    [hapticTap, clearScheduledFinishNotif]
  );

  const completeFocusSession = useCallback(() => {
    const cur = timerRef.current;
    if (cur.isRunning && cur.remainingSec > 0) {
      hapticTap('warning');
      return;
    }
    clearScheduledFinishNotif();
    const minCompleteSec = Math.min(cur.totalSec, Math.max(60, Math.floor(cur.totalSec * 0.5)));
    const genuineCompletion = cur.accumulatedFocusSec >= minCompleteSec;
    if (cur.isRunning && cur.accumulatedFocusSec >= 5) {
      recordFocusCompletion(cur, cur.accumulatedFocusSec, genuineCompletion);
    }
    if (!genuineCompletion && cur.isRunning && cur.phase === 'focus' && dbRef.current.settings.relapseLockdownEnabled) {
      const penaltyUntil = Math.max(dbRef.current.settings.quickBlockUntil ?? 0, Date.now() + 30 * 60 * 1000);
      PeakNative.setQuickBlock(penaltyUntil);
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          quickBlockActive: true,
          quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, penaltyUntil),
          walletBalanceSec: Math.max(0, prev.settings.walletBalanceSec - 600),
        },
      }));
    }
    setTimer({
      ...IDLE_TIMER,
      focusCycleMin: cur.focusCycleMin,
      breakCycleMin: cur.breakCycleMin,
      totalSec: cur.focusCycleMin * 60,
      remainingSec: cur.focusCycleMin * 60,
    });
    hapticTap(genuineCompletion ? 'success' : 'warning');
  }, [hapticTap, recordFocusCompletion, clearScheduledFinishNotif]);

  const cancelFocusSession = useCallback(() => {
    if (isSessionLocked(timerRef.current, dbRef.current, Date.now())) {
      hapticTap('warning');
      return;
    }
    clearScheduledFinishNotif();
    const cur = timerRef.current;
    if (cur.isRunning && cur.accumulatedFocusSec >= 30) {
      recordFocusCompletion(cur, cur.accumulatedFocusSec, false);
    }
    if (cur.isRunning && cur.phase === 'focus' && dbRef.current.settings.relapseLockdownEnabled) {
      const penaltyUntil = Math.max(dbRef.current.settings.quickBlockUntil ?? 0, Date.now() + 30 * 60 * 1000);
      PeakNative.setQuickBlock(penaltyUntil);
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          quickBlockActive: true,
          quickBlockUntil: Math.max(prev.settings.quickBlockUntil ?? 0, penaltyUntil),
          walletBalanceSec: Math.max(0, prev.settings.walletBalanceSec - 600),
        },
      }));
    }
    setTimer({
      ...IDLE_TIMER,
      focusCycleMin: cur.focusCycleMin,
      breakCycleMin: cur.breakCycleMin,
      totalSec: cur.focusCycleMin * 60,
      remainingSec: cur.focusCycleMin * 60,
    });
    hapticTap('medium');
  }, [hapticTap, recordFocusCompletion, clearScheduledFinishNotif]);

  // Tasks (synced two-way with Study Hub plannerTasks by shared id)
  const addTask = useCallback((title: string, estimatedMinutes = 25, lockedToSession = false): TaskRecord => {
    const id = generateId('task');
    const cleanTitle = title.trim();
    const nowMs = Date.now();
    const t: TaskRecord = {
      id,
      title: cleanTitle,
      done: false,
      estimatedMinutes,
      lockedToSession,
      createdAt: nowMs,
      completedAt: null,
    };
    const pt: PlannerTask = {
      id,
      title: cleanTitle,
      dueDate: todayKey(new Date(nowMs)),
      priority: 'medium',
      status: 'todo',
      area: 'personal',
      isTopThree: false,
      recurring: 'none',
      estimatedMin: estimatedMinutes,
      focusSecondsSpent: 0,
      subtasks: [],
      scheduledSlot: null,
      createdAt: nowMs,
    };
    setDb((prev) => ({
      ...prev,
      tasks: [t, ...prev.tasks],
      plannerTasks: [pt, ...prev.plannerTasks],
    }));
    hapticTap('light');
    return t;
  }, [hapticTap]);

  const toggleTask = useCallback((id: string) => {
    const nowMs = Date.now();
    const existing = dbRef.current.tasks.find((t) => t.id === id);
    const willBeDone = existing ? !existing.done : true;
    setDb((prev) => {
      const target = prev.tasks.find((t) => t.id === id);
      const nextDone = target ? !target.done : true;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === id ? { ...t, done: nextDone, completedAt: nextDone ? nowMs : null } : t
        ),
        plannerTasks: prev.plannerTasks.map((pt) =>
          pt.id === id ? { ...pt, status: nextDone ? 'done' : 'todo' } : pt
        ),
      };
    });
    hapticTap('success');
  }, [hapticTap]);

  const deleteTask = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
      plannerTasks: prev.plannerTasks.filter((pt) => pt.id !== id),
    }));
  }, []);

  // Habits & Time Blocks
  const addHabit = useCallback((name: string, color = '#6366F1') => {
    const h: HabitRecord = {
      id: generateId('hab'),
      name: name.trim(),
      color,
      targetPerDay: 1,
      completedDates: [],
      createdAt: Date.now(),
    };
    setDb((prev) => ({ ...prev, habits: [h, ...prev.habits] }));
  }, []);

  const toggleHabitToday = useCallback((id: string) => {
    const today = todayKey();
    setDb((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== id) return h;
        const done = h.completedDates.includes(today);
        return {
          ...h,
          completedDates: done
            ? h.completedDates.filter((d) => d !== today)
            : [...h.completedDates, today],
        };
      }),
    }));
    hapticTap('success');
  }, [hapticTap]);

  const deleteHabit = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== id) }));
  }, []);

  const addTimeBlock = useCallback((block: Omit<TimeBlockRecord, 'id' | 'createdAt' | 'done'>) => {
    const tb: TimeBlockRecord = {
      ...block,
      id: generateId('tb'),
      done: false,
      createdAt: Date.now(),
    };
    setDb((prev) => ({
      ...prev,
      timeBlocks: [...prev.timeBlocks, tb].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    }));
  }, []);

  const toggleTimeBlock = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      timeBlocks: prev.timeBlocks.map((b) => (b.id === id ? { ...b, done: !b.done } : b)),
    }));
  }, []);

  const deleteTimeBlock = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, timeBlocks: prev.timeBlocks.filter((b) => b.id !== id) }));
  }, []);

  // Wallet & Vault
  const addWalletSeconds = useCallback((deltaSec: number, reason: string) => {
    setDb((prev) => {
      const maxSec = prev.settings.dailyWalletCapMin * 60;
      const next = Math.max(0, Math.min(maxSec, prev.settings.walletBalanceSec + deltaSec));
      return {
        ...prev,
        settings: { ...prev.settings, walletBalanceSec: next },
        walletTransactions: [
          { id: generateId('wtx'), deltaSec, reason, timestamp: Date.now() },
          ...prev.walletTransactions,
        ].slice(0, 300),
      };
    });
  }, []);

  const spendWalletSeconds = useCallback((seconds: number, reason: string): boolean => {
    if (dbRef.current.settings.walletBalanceSec < seconds) return false;
    setDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, walletBalanceSec: Math.max(0, prev.settings.walletBalanceSec - seconds) },
      walletTransactions: [
        { id: generateId('wtx'), deltaSec: -seconds, reason, timestamp: Date.now() },
        ...prev.walletTransactions,
      ].slice(0, 300),
    }));
    return true;
  }, []);

  const releaseVaultNotifications = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      vaultNotifications: prev.vaultNotifications.map((v) => ({ ...v, released: true })),
    }));
    hapticTap('success');
  }, [hapticTap]);

  const clearVaultNotifications = useCallback(() => {
    setDb((prev) => ({ ...prev, vaultNotifications: [] }));
  }, []);

  const pushVaultNotification = useCallback((n: Omit<VaultNotification, 'id' | 'timestamp' | 'released'>) => {
    const entry: VaultNotification = {
      ...n,
      id: generateId('vn'),
      timestamp: Date.now(),
      released: false,
    };
    setDb((prev) => ({ ...prev, vaultNotifications: [entry, ...prev.vaultNotifications].slice(0, 200) }));
  }, []);

  // Real-time Pickup Counter via AppState foreground resumes + Battery-Saver flag
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const isActive = next === 'active';
      appActiveRef.current = isActive;
      setAppActive(isActive);
      if (isActive) {
        PeakNative.hideStudyPill();
        const now = Date.now();
        const elapsedBgSec = Math.max(0, Math.floor((now - lastTickWallRef.current) / 1000));
        lastTickWallRef.current = now;
        lastNativeDrainRef.current = 0; // drain queued events immediately on return
        lastUsagePollRef.current = 0; // refresh Android UsageStats & opens/day immediately on return
        const resumeDay = todayKey(new Date(now));
        if (resumeDay !== lastSyncedDayRef.current) {
          lastSyncedDayRef.current = resumeDay;
          lastNativeSyncJsonRef.current = '';
          const rolled = applyDailyRolloverToDb(dbRef.current, resumeDay);
          setDb((prev) => applyDailyRolloverToDb(prev, resumeDay));
          PeakNative.syncRules(buildNativeRulesPayload(rolled, timerRef.current, systemSchemeRef.current));
        }
        const nativeQuickUntil = PeakNative.isAvailable() ? PeakNative.getQuickBlockUntil() : null;
        if (nativeQuickUntil !== null) {
          const curQActive = !!dbRef.current.settings.quickBlockActive;
          const curQUntil = dbRef.current.settings.quickBlockUntil ?? 0;
          const shouldBeActive = nativeQuickUntil > now;
          if (shouldBeActive !== curQActive || (shouldBeActive && nativeQuickUntil !== curQUntil)) {
            setDb((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                quickBlockActive: shouldBeActive,
                quickBlockUntil: shouldBeActive ? nativeQuickUntil : null,
              },
            }));
          }
        }
        setNowMs(now);

        // Fast-forward active focus timer by exact wall-clock elapsed time
        if (timerRef.current.isRunning && !timerRef.current.isPaused) {
          setTimer((prev) => {
            if (!prev.isRunning || prev.isPaused) return prev;
            const ttExpired = !!prev.timetableEndMs && now >= prev.timetableEndMs;
            const nextRem =
              prev.endAtMs != null
                ? Math.max(0, Math.ceil((prev.endAtMs - now) / 1000))
                : Math.max(0, prev.remainingSec - elapsedBgSec);
            const step = Math.max(0, prev.remainingSec - nextRem);
            if (nextRem > 0 && !ttExpired) {
              return {
                ...prev,
                remainingSec: nextRem,
                endAtMs: prev.endAtMs ?? now + nextRem * 1000,
                accumulatedFocusSec:
                  prev.phase === 'focus'
                    ? prev.accumulatedFocusSec + step
                    : prev.accumulatedFocusSec,
              };
            }
            // Fast-forward multi-cycle Pomodoro across completed focus/break phases in background
            if (!ttExpired && prev.mode === 'pomodoro') {
              let phase: 'focus' | 'break' = prev.phase;
              let cyclesCompleted = prev.cyclesCompleted;
              let overshootSec =
                prev.endAtMs != null
                  ? Math.max(0, Math.floor((now - prev.endAtMs) / 1000))
                  : Math.max(0, elapsedBgSec - prev.remainingSec);
              let totalFocused =
                prev.accumulatedFocusSec + (phase === 'focus' ? prev.remainingSec : 0);
              const focusSec = Math.max(60, prev.focusCycleMin * 60);
              const breakSec = Math.max(60, prev.breakCycleMin * 60);

              let guard = 0;
              while (guard++ < 48) {
                if (phase === 'focus') {
                  cyclesCompleted += 1;
                  if (cyclesCompleted >= prev.cyclesTarget) {
                    const finalFocused = totalFocused;
                    setTimeout(() => {
                      clearScheduledFinishNotif();
                      if (finalFocused >= 5) recordFocusCompletion(prev, finalFocused, true);
                      sendInstantNotification('Focus Session Complete', 'All Pomodoro cycles finished!');
                    }, 0);
                    return {
                      ...IDLE_TIMER,
                      focusCycleMin: prev.focusCycleMin,
                      breakCycleMin: prev.breakCycleMin,
                      cyclesTarget: prev.cyclesTarget,
                      totalSec: focusSec,
                      remainingSec: focusSec,
                    };
                  }
                  if (overshootSec < breakSec) {
                    const rem = Math.max(1, breakSec - overshootSec);
                    const doneFocus = totalFocused;
                    setTimeout(() => {
                      clearScheduledFinishNotif();
                      if (doneFocus >= 5) recordFocusCompletion(prev, doneFocus, true);
                      scheduleCountdownNotification(
                        'Break Over',
                        `Time to start focus cycle ${cyclesCompleted + 1} of ${prev.cyclesTarget}.`,
                        rem
                      )
                        .then((id) => {
                          scheduledFinishNotifIdRef.current = id;
                        })
                        .catch(() => {});
                    }, 0);
                    return {
                      ...prev,
                      phase: 'break',
                      cyclesCompleted,
                      totalSec: breakSec,
                      remainingSec: rem,
                      endAtMs: now + rem * 1000,
                      accumulatedFocusSec: 0,
                    };
                  }
                  overshootSec -= breakSec;
                  phase = 'break';
                } else {
                  if (overshootSec < focusSec) {
                    const rem = Math.max(1, focusSec - overshootSec);
                    const doneFocus = totalFocused;
                    setTimeout(() => {
                      clearScheduledFinishNotif();
                      if (doneFocus >= 5) recordFocusCompletion(prev, doneFocus, true);
                      scheduleCountdownNotification(
                        'Focus Cycle Complete!',
                        `${prev.label} — take a break.`,
                        rem
                      )
                        .then((id) => {
                          scheduledFinishNotifIdRef.current = id;
                        })
                        .catch(() => {});
                    }, 0);
                    return {
                      ...prev,
                      phase: 'focus',
                      cyclesCompleted,
                      totalSec: focusSec,
                      remainingSec: rem,
                      endAtMs: now + rem * 1000,
                      accumulatedFocusSec: overshootSec,
                    };
                  }
                  overshootSec -= focusSec;
                  totalFocused += focusSec;
                  phase = 'focus';
                }
              }
            }

            const usedSec = prev.remainingSec;
            const totalFocused =
              prev.accumulatedFocusSec + (prev.phase === 'focus' ? usedSec : 0);
            setTimeout(() => {
              clearScheduledFinishNotif();
              recordFocusCompletion(prev, totalFocused, true);
              sendInstantNotification('Focus Session Complete', 'Great work! Screen time earned.');
            }, 0);
            return {
              ...IDLE_TIMER,
              focusCycleMin: prev.focusCycleMin,
              breakCycleMin: prev.breakCycleMin,
              cyclesTarget: prev.cyclesTarget,
              totalSec: prev.focusCycleMin * 60,
              remainingSec: prev.focusCycleMin * 60,
            };
          });
        }

        const today = todayKey();
        setDb((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            pickupsToday: prev.settings.pickupsLastDate === today ? prev.settings.pickupsToday + 1 : 1,
            pickupsLastDate: today,
          },
        }));
      } else {
        // Flush latest DB snapshot & exact timer state immediately when leaving foreground
        saveDatabaseSnapshot(dbRef.current).catch(() => {});
        const curTimer = timerRef.current;
        saveRuntimeTimerState({
          timer: curTimer.isRunning ? curTimer : null,
          savedAtMs: Date.now(),
          lastAutoTtDate: todayKey(),
          lastAutoTtBlockId: lastNotifiedTtBlockRef.current,
        }).catch(() => {});
        const curDb = dbRef.current;
        if (
          next === 'background' &&
          curTimer.isRunning &&
          !curTimer.isPaused &&
          curTimer.remainingSec > 1 &&
          curDb.settings.floatingStudyPillEnabled !== false
        ) {
          const isDark =
            curDb.settings.theme === 'dark' ||
            (curDb.settings.theme === 'system' && systemSchemeRef.current !== 'light');
          PeakNative.showStudyPill(
            curTimer.label,
            Date.now() + curTimer.remainingSec * 1000,
            isDark,
            curDb.settings.accentPreset ?? 'white',
            curTimer.totalSec * 1000
          );
        }
      }
    });
    return () => sub.remove();
  }, []);

  const restoreSnapshot = useCallback(async (snapshot: FocusDatabaseSnapshot) => {
    const now = Date.now();
    const hasActiveLock = isStrictRuleProtected(dbRef.current, undefined, now);
    if (hasActiveLock) {
      hapticTap('warning');
      throw new Error('Backups cannot be restored while a focus timer, shield, or strict mode is active.');
    }
    const base = createInitialSnapshot();
    const merged: FocusDatabaseSnapshot = {
      ...base,
      ...snapshot,
      settings: { ...base.settings, ...(snapshot.settings ?? {}) },
      streak: { ...base.streak, ...(snapshot.streak ?? {}) },
    };
    setDb(merged);
    await saveDatabaseSnapshot(merged);
    setActiveNotificationSound(merged.settings.notificationSound ?? 'default');
    const qUntil =
      merged.settings.quickBlockActive && merged.settings.quickBlockUntil && merged.settings.quickBlockUntil > now
        ? merged.settings.quickBlockUntil
        : 0;
    PeakNative.setQuickBlock(qUntil);
    lastNativeSyncJsonRef.current = '';
    PeakNative.syncRules(buildNativeRulesPayload(merged, timerRef.current, systemSchemeRef.current));
    hapticTap('success');
  }, [hapticTap]);

  const resetAllData = useCallback(async () => {
    const now = Date.now();
    const hasActiveLock = isStrictRuleProtected(dbRef.current, undefined, now);
    if (hasActiveLock) {
      hapticTap('warning');
      return;
    }
    soundEngine.stop();
    setSoundPresetState('off');
    setTimer(IDLE_TIMER);
    lastAutoBlockIdRef.current = null;
    lastNativeSyncJsonRef.current = '';
    saveRuntimeTimerState({
      timer: null,
      savedAtMs: Date.now(),
      lastAutoTtDate: null,
      lastAutoTtBlockId: null,
    }).catch(() => {});
    // Drain & discard any queued native events/notifications so pre-reset data never leaks back
    PeakNative.drainPendingBlockEvents();
    PeakNative.drainPendingVaultNotifications();
    PeakNative.drainPendingScrollEvents();
    const fresh = await clearDatabase();
    setDb(fresh);
    PeakNative.setQuickBlock(0);
    PeakNative.syncRules(buildNativeRulesPayload(fresh, IDLE_TIMER, systemScheme));
    hapticTap('warning');
  }, [hapticTap, buildNativeRulesPayload, systemScheme]);

  const addProject = useCallback((name: string) => {
    if (!name.trim()) return;
    const proj: ProjectRecord = { id: generateId('prj'), name: name.trim(), totalFocusSec: 0, createdAt: Date.now() };
    setDb((prev) => ({ ...prev, projects: [proj, ...prev.projects] }));
    hapticTap('light');
  }, [hapticTap]);

  const addProjectFocusSeconds = useCallback((id: string, deltaSec: number) => {
    setDb((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === id ? { ...p, totalFocusSec: Math.max(0, p.totalFocusSec + deltaSec) } : p)),
    }));
  }, []);

  const deleteProject = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, projects: prev.projects.filter((p) => p.id !== id) }));
  }, []);

  const addDistractionNote = useCallback((text: string) => {
    if (!text.trim()) return;
    const note: DistractionNote = { id: generateId('note'), text: text.trim(), resolved: false, createdAt: Date.now() };
    setDb((prev) => ({ ...prev, distractionNotes: [note, ...prev.distractionNotes] }));
    hapticTap('light');
  }, [hapticTap]);

  const toggleDistractionNote = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      distractionNotes: prev.distractionNotes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n)),
    }));
  }, []);

  const deleteDistractionNote = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, distractionNotes: prev.distractionNotes.filter((n) => n.id !== id) }));
  }, []);

  const saveDailyReview = useCallback((review: Omit<DailyReview, 'updatedAt'>) => {
    const entry: DailyReview = { ...review, updatedAt: Date.now() };
    setDb((prev) => ({
      ...prev,
      dailyReviews: [entry, ...prev.dailyReviews.filter((r) => r.date !== review.date)],
    }));
    hapticTap('success');
  }, [hapticTap]);

  // ---------- Section 6 Futuristic & Productive Actions ----------
  const addFlashcard = useCallback((front: string, back: string) => {
    if (!front.trim() || !back.trim()) return;
    const card: FlashcardRecord = {
      id: generateId('fc'),
      front: front.trim(),
      back: back.trim(),
      intervalDays: 1,
      nextReviewDate: todayKey(),
      repetitions: 0,
      createdAt: Date.now(),
    };
    setDb((prev) => ({ ...prev, flashcards: [card, ...prev.flashcards] }));
    hapticTap('light');
  }, [hapticTap]);

  const reviewFlashcard = useCallback((id: string, remembered: boolean) => {
    const LADDER = [1, 3, 7, 14];
    const today = todayKey();
    setDb((prev) => ({
      ...prev,
      flashcards: prev.flashcards.map((c) => {
        if (c.id !== id) return c;
        const nextReps = remembered ? Math.min(LADDER.length - 1, c.repetitions + 1) : 0;
        const nextInterval = remembered ? LADDER[nextReps] : 1;
        return {
          ...c,
          repetitions: nextReps,
          intervalDays: nextInterval,
          nextReviewDate: addDaysKey(today, nextInterval),
        };
      }),
    }));
    hapticTap(remembered ? 'success' : 'light');
  }, [hapticTap]);

  const deleteFlashcard = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, flashcards: prev.flashcards.filter((c) => c.id !== id) }));
  }, []);

  const addTimeCapsule = useCallback((title: string, message: string, targetFocusHours: number) => {
    if (!title.trim() || !message.trim()) return;
    const cap: TimeCapsuleRecord = {
      id: generateId('cap'),
      title: title.trim(),
      message: message.trim(),
      targetFocusHours: Math.max(1, targetFocusHours),
      createdAt: Date.now(),
      unlockedAt: null,
    };
    setDb((prev) => ({ ...prev, timeCapsules: [cap, ...prev.timeCapsules] }));
    hapticTap('success');
  }, [hapticTap]);

  const unlockTimeCapsule = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      timeCapsules: prev.timeCapsules.map((c) => (c.id === id ? { ...c, unlockedAt: Date.now() } : c)),
    }));
    hapticTap('success');
  }, [hapticTap]);

  const deleteTimeCapsule = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, timeCapsules: prev.timeCapsules.filter((c) => c.id !== id) }));
  }, []);

  const addSummitGoal = useCallback((title: string, campTitles: string[]) => {
    if (!title.trim()) return;
    const camps = campTitles
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => ({ id: generateId('cmp'), title: t, done: false }));
    const goal: SummitGoalRecord = {
      id: generateId('sum'),
      title: title.trim(),
      camps: camps.length > 0 ? camps : [{ id: generateId('cmp'), title: 'Base Camp', done: false }, { id: generateId('cmp'), title: 'Ridge Camp', done: false }, { id: generateId('cmp'), title: 'Summit', done: false }],
      createdAt: Date.now(),
    };
    setDb((prev) => ({ ...prev, summitGoals: [goal, ...prev.summitGoals] }));
    hapticTap('success');
  }, [hapticTap]);

  const toggleSummitCamp = useCallback((goalId: string, campId: string) => {
    setDb((prev) => ({
      ...prev,
      summitGoals: prev.summitGoals.map((g) =>
        g.id !== goalId
          ? g
          : { ...g, camps: g.camps.map((c) => (c.id === campId ? { ...c, done: !c.done } : c)) }
      ),
    }));
    hapticTap('light');
  }, [hapticTap]);

  const deleteSummitGoal = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, summitGoals: prev.summitGoals.filter((g) => g.id !== id) }));
  }, []);

  const addLaunchpad = useCallback((input: Omit<LaunchpadRecord, 'id' | 'createdAt'>) => {
    const lp: LaunchpadRecord = { ...input, id: generateId('lp'), createdAt: Date.now() };
    setDb((prev) => ({ ...prev, launchpads: [lp, ...prev.launchpads] }));
    hapticTap('light');
  }, [hapticTap]);

  const runLaunchpad = useCallback((id: string) => {
    const lp = dbRef.current.launchpads.find((l) => l.id === id);
    if (!lp) return;
    if (lp.profileId) updateSettings({ activeProfileId: lp.profileId });
    startFocusSession({
      label: lp.title,
      mode: 'custom',
      focusMin: Math.max(2, lp.focusMin),
      taskId: lp.taskId,
      profileId: lp.profileId,
    });
    if (lp.targetUrl && /^https?:\/\//i.test(lp.targetUrl.trim())) {
      Linking.openURL(lp.targetUrl.trim()).catch(() => {});
    }
    hapticTap('success');
  }, [updateSettings, startFocusSession, hapticTap]);

  const deleteLaunchpad = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, launchpads: prev.launchpads.filter((l) => l.id !== id) }));
  }, []);

  const addNfcStation = useCallback((input: Omit<NfcStationRecord, 'id' | 'createdAt'>) => {
    const st: NfcStationRecord = { ...input, id: generateId('nfc'), createdAt: Date.now() };
    setDb((prev) => ({ ...prev, nfcStations: [st, ...prev.nfcStations] }));
    hapticTap('light');
  }, [hapticTap]);

  const deleteNfcStation = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, nfcStations: prev.nfcStations.filter((s) => s.id !== id) }));
  }, []);

  const rateSessionEnergy = useCallback((rating: number, sessionId: string | null = null) => {
    const clamped = Math.max(1, Math.min(5, Math.round(rating)));
    const entry: EnergyLogRecord = {
      id: generateId('en'),
      sessionId,
      hour: new Date().getHours(),
      rating: clamped,
      timestamp: Date.now(),
    };
    setDb((prev) => ({
      ...prev,
      energyLogs: [entry, ...prev.energyLogs],
      sessions: sessionId
        ? prev.sessions.map((s) => (s.id === sessionId ? { ...s, energyRating: clamped } : s))
        : prev.sessions,
    }));
    hapticTap('success');
  }, [hapticTap]);

  const saveShutdownRitual = useCallback((topThree: string[]): number => {
    const today = todayKey();
    const tomorrow = addDaysKey(today, 1);
    const cleaned = topThree.map((t) => t.trim()).filter(Boolean).slice(0, 3);
    const unfinished = dbRef.current.tasks.filter((t) => !t.done).length;
    const record: ShutdownRecord = {
      id: generateId('sd'),
      date: today,
      movedCount: unfinished,
      topThree: cleaned,
      completedAt: Date.now(),
    };
    setDb((prev) => {
      const nextBlocks = [...prev.timeBlocks];
      cleaned.forEach((title, idx) => {
        const startH = 9 + idx * 2;
        nextBlocks.unshift({
          id: generateId('tb'),
          date: tomorrow,
          startTime: `${String(startH).padStart(2, '0')}:00`,
          endTime: `${String(startH + 1).padStart(2, '0')}:30`,
          title,
          profileId: prev.settings.activeProfileId,
          color: '#FFFFFF',
          done: false,
          createdAt: Date.now(),
        });
      });
      return {
        ...prev,
        timeBlocks: nextBlocks,
        shutdownRecords: [record, ...prev.shutdownRecords.filter((r) => r.date !== today)],
      };
    });
    hapticTap('success');
    return cleaned.length;
  }, [hapticTap]);

  const autoScheduleTimeBlocks = useCallback((): number => {
    const curDb = dbRef.current;
    const nowDt = new Date();
    const today = todayKey(nowDt);
    const todayDow = nowDt.getDay();
    const openTasks = curDb.tasks
      .filter((t) => !t.done)
      .sort((a, b) => {
        const order = { q1: 0, q2: 1, q3: 2, q4: 3 };
        return (order[a.priority ?? 'q1'] ?? 4) - (order[b.priority ?? 'q1'] ?? 4);
      });
    if (openTasks.length === 0) return 0;

    const existingTitles = new Set(curDb.timeBlocks.filter((b) => b.date === today).map((b) => b.title.toLowerCase()));
    const candidates = openTasks.filter((t) => !existingTitles.has(t.title.toLowerCase())).slice(0, 5);
    if (candidates.length === 0) return 0;

    // Collect all occupied windows today from BOTH Timetable & Planner TimeBlocks to avoid 3-way conflicts
    const occupied: { start: number; end: number }[] = [
      ...curDb.timetableBlocks
        .filter((b) => b.day === todayDow)
        .map((b) => {
          const s = parseHHMM(b.startTime);
          const e = parseHHMM(b.endTime);
          return { start: s, end: e > s ? e : 1440 };
        }),
      ...curDb.timeBlocks
        .filter((b) => b.date === today && !b.done)
        .map((b) => {
          const s = parseHHMM(b.startTime);
          const e = parseHHMM(b.endTime);
          return { start: s, end: e > s ? e : 1440 };
        }),
    ].sort((a, b) => a.start - b.start);

    const curHour = Math.min(20, Math.max(8, nowDt.getHours() + 1));
    let cursorMin = curHour * 60;
    const created: TimeBlockRecord[] = [];
    for (const task of candidates) {
      const dur = Math.max(25, Math.min(120, task.estimatedMinutes || 45));
      // Advance cursor past any overlapping Timetable or Planner block
      for (const occ of occupied) {
        if (cursorMin < occ.end && cursorMin + dur > occ.start) {
          cursorMin = occ.end + 10;
        }
      }
      if (cursorMin + dur > 23 * 60 + 30) break;
      const sh = Math.floor(cursorMin / 60) % 24;
      const sm = cursorMin % 60;
      const endMin = cursorMin + dur;
      const eh = Math.floor(endMin / 60) % 24;
      const em = endMin % 60;
      occupied.push({ start: cursorMin, end: endMin });
      occupied.sort((a, b) => a.start - b.start);
      cursorMin = endMin + 15;
      created.push({
        id: generateId('tb'),
        date: today,
        startTime: `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`,
        endTime: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
        title: task.title,
        profileId: curDb.settings.activeProfileId,
        color: '#FFFFFF',
        done: false,
        createdAt: Date.now(),
      });
    }
    if (created.length === 0) return 0;
    setDb((prev) => ({ ...prev, timeBlocks: [...created, ...prev.timeBlocks] }));
    hapticTap('success');
    return created.length;
  }, [hapticTap]);

  const incrementScrollEvents = useCallback((delta = 1) => {
    const scrollDay = todayKey();
    setDb((prev) => {
      const todayBase =
        prev.settings.todayScrollEventsDate === scrollDay
          ? (prev.settings.todayScrollEvents || 0)
          : 0;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          totalScrollEvents: Math.max(0, (prev.settings.totalScrollEvents || 0) + delta),
          todayScrollEvents: Math.max(0, todayBase + delta),
          todayScrollEventsDate: scrollDay,
        },
      };
    });
  }, []);

  const startTwoMinuteFocus = useCallback((label = 'Two-Minute Start') => {
    startFocusSession({ label, mode: 'custom', focusMin: 2, breakMin: 1, cyclesTarget: 1 });
  }, [startFocusSession]);

  // Real-time Walk Guard step detector (paused in background to save battery)
  useEffect(() => {
    if (!db.settings.walkGuardEnabled || !appActive || Platform.OS === 'web') {
      queueMicrotask(() => {
        setEnv((prev) => (prev.isWalking ? { ...prev, isWalking: false } : prev));
      });
      return;
    }
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        const avail = await Sensors.Pedometer.isAvailableAsync();
        if (cancelled || !avail) return;
        sub = Sensors.Pedometer.watchStepCount(() => {
          setEnv((prev) => (prev.isWalking ? prev : { ...prev, isWalking: true }));
          if (resetTimer) clearTimeout(resetTimer);
          resetTimer = setTimeout(() => {
            setEnv((prev) => (prev.isWalking ? { ...prev, isWalking: false } : prev));
          }, 8000);
        });
      } catch {
        // pedometer unavailable
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [db.settings.walkGuardEnabled, appActive]);

  // Real-time Ambient Light Sensor for Bed Guard & Sunrise Gate (paused in background)
  useEffect(() => {
    const needLight = db.settings.bedGuardEnabled || db.settings.sunriseGateEnabled;
    if (!needLight || !appActive || Platform.OS === 'web') {
      queueMicrotask(() => {
        setEnv((prev) => (prev.ambientLux !== null ? { ...prev, ambientLux: null } : prev));
      });
      return;
    }
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        const avail = await Sensors.LightSensor.isAvailableAsync();
        if (cancelled || !avail) return;
        Sensors.LightSensor.setUpdateInterval(5000);
        sub = Sensors.LightSensor.addListener(({ illuminance }) => {
          const rounded = Math.round(illuminance);
          setEnv((prev) => (prev.ambientLux === rounded ? prev : { ...prev, ambientLux: rounded }));
        });
      } catch {
        // light sensor unavailable on this device
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [db.settings.bedGuardEnabled, db.settings.sunriseGateEnabled, appActive]);

  // Real-time Gesture Start (double-flip accelerometer trigger, paused in background)
  const flipTimestampsRef = useRef<number[]>([]);
  useEffect(() => {
    if (!db.settings.gestureStartEnabled || !appActive || Platform.OS === 'web' || timer.isRunning) return;
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    let lastDown = false;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        if (cancelled) return;
        Sensors.Accelerometer.setUpdateInterval(600);
        sub = Sensors.Accelerometer.addListener(({ z }) => {
          const isDown = z > 0.78;
          if (isDown && !lastDown) {
            const now = Date.now();
            flipTimestampsRef.current = [...flipTimestampsRef.current.filter((t) => now - t < 4000), now];
            if (flipTimestampsRef.current.length >= 2) {
              flipTimestampsRef.current = [];
              startFocusSession({ label: 'Gesture Focus', mode: 'pomodoro', focusMin: 25, breakMin: 5, cyclesTarget: 4 });
            }
          }
          lastDown = isDown;
        });
      } catch {
        // sensors unavailable
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [db.settings.gestureStartEnabled, appActive, timer.isRunning, startFocusSession]);

  // ---------- Section 7: Graduate Student Planner Actions ----------
  const addTimetableBlock = useCallback((block: Omit<TimetableBlock, 'id' | 'createdAt'>) => {
    const entry: TimetableBlock = { ...block, id: generateId('tt'), createdAt: Date.now() };
    setDb((prev) => ({ ...prev, timetableBlocks: [...prev.timetableBlocks, entry] }));
    hapticTap('light');
  }, [hapticTap]);

  const importTimetableBlocks = useCallback(
    (
      blocks: Omit<TimetableBlock, 'id' | 'createdAt'>[],
      opts?: { replaceExisting?: boolean }
    ): number => {
      if (blocks.length === 0) return 0;
      const nowTs = Date.now();
      const entries: TimetableBlock[] = blocks.map((b, idx) => ({
        ...b,
        id: `${generateId('tt')}_${idx}`,
        createdAt: nowTs + idx,
      }));
      setDb((prev) => {
        const nowDt = new Date();
        const isLockdown =
          prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowDt.getTime();
        const preservedActive = opts?.replaceExisting
          ? prev.timetableBlocks.filter((b) => isLockdown || isTimetableBlockActiveNow(b, nowDt))
          : [];
        const base = opts?.replaceExisting ? preservedActive : prev.timetableBlocks;
        const existingKeys = new Set(
          base.map((x) => `${x.day}|${x.startTime}|${x.endTime}|${x.title.toLowerCase()}`)
        );
        const deduped = entries.filter(
          (x) => !existingKeys.has(`${x.day}|${x.startTime}|${x.endTime}|${x.title.toLowerCase()}`)
        );
        return { ...prev, timetableBlocks: [...base, ...deduped] };
      });
      hapticTap('success');
      return entries.length;
    },
    [hapticTap]
  );

  const toggleTimetableBlockDone = useCallback((id: string, dateKey?: string) => {
    const key = dateKey || todayKey(new Date());
    setDb((prev) => ({
      ...prev,
      timetableBlocks: prev.timetableBlocks.map((b) => {
        if (b.id !== id) return b;
        const list = b.completedDates ?? [];
        const has = list.includes(key);
        return {
          ...b,
          completedDates: has ? list.filter((d) => d !== key) : [...list, key],
        };
      }),
    }));
  }, []);

  const shiftTodayTimetable = useCallback((shiftMin: number): number => {
    const dt = new Date();
    const dow = dt.getDay();
    const nowMin = dt.getHours() * 60 + dt.getMinutes();
    const todayStr = todayKey(dt);
    const { nextBlocks, shiftedCount } = shiftRemainingDayBlocks(
      dbRef.current.timetableBlocks,
      dow,
      shiftMin,
      nowMin,
      todayStr
    );
    if (shiftedCount > 0) {
      setDb((prev) => ({ ...prev, timetableBlocks: nextBlocks }));
      hapticTap('success');
    }
    return shiftedCount;
  }, [hapticTap]);

  const saveTimetablePreset = useCallback((name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const nowTs = Date.now();
    const snapshotBlocks = dbRef.current.timetableBlocks.map(({ id: _id, createdAt: _c, completedDates: _d, ...rest }) => rest);
    setDb((prev) => {
      const existing = prev.timetablePresets ?? [];
      const found = existing.find((p) => p.name.toLowerCase() === clean.toLowerCase());
      const next = found
        ? existing.map((p) => (p.id === found.id ? { ...p, blocks: snapshotBlocks, updatedAt: nowTs } : p))
        : [{ id: generateId('ttpreset'), name: clean, blocks: snapshotBlocks, updatedAt: nowTs }, ...existing];
      return { ...prev, timetablePresets: next };
    });
    hapticTap('success');
  }, [hapticTap]);

  const applyTimetablePreset = useCallback((presetId: string): number => {
    const preset = (dbRef.current.timetablePresets ?? []).find((p) => p.id === presetId);
    if (!preset) return 0;
    const nowDt = new Date();
    const nowTs = nowDt.getTime();
    const rebuilt = preset.blocks.map((b, idx) => ({
      ...b,
      id: `${generateId('tt')}_${idx}`,
      createdAt: nowTs + idx,
    }));
    setDb((prev) => {
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowTs;
      const preserved = prev.timetableBlocks.filter((b) => isLockdown || isTimetableBlockActiveNow(b, nowDt));
      const preservedKeys = new Set(
        preserved.map((x) => `${x.day}|${x.startTime}|${x.endTime}|${x.title.toLowerCase()}`)
      );
      const filteredRebuilt = rebuilt.filter(
        (x) => !preservedKeys.has(`${x.day}|${x.startTime}|${x.endTime}|${x.title.toLowerCase()}`)
      );
      return { ...prev, timetableBlocks: [...preserved, ...filteredRebuilt] };
    });
    hapticTap('success');
    return rebuilt.length;
  }, [hapticTap]);

  const deleteTimetablePreset = useCallback((presetId: string) => {
    setDb((prev) => ({
      ...prev,
      timetablePresets: (prev.timetablePresets ?? []).filter((p) => p.id !== presetId),
    }));
    hapticTap('light');
  }, [hapticTap]);

  const isTimetableBlockActiveNow = (b: TimetableBlock, nowDt: Date): boolean => {
    if (!b.autoBlock) return false;
    const dow = nowDt.getDay();
    const prevDow = (dow + 6) % 7;
    const curMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const sMin = parseHHMM(b.startTime);
    const eMin = parseHHMM(b.endTime);
    const overnight = sMin > eMin;
    const dayMatch = b.day === dow || (overnight && curMin < eMin && b.day === prevDow);
    return dayMatch && isTimeWithinWindow(b.startTime, b.endTime, nowDt);
  };

  const updateTimetableBlock = useCallback((id: string, patch: Partial<TimetableBlock>) => {
    setDb((prev) => {
      const nowDt = new Date();
      const target = prev.timetableBlocks.find((b) => b.id === id);
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowDt.getTime();
      if (
        target &&
        (isLockdown || isTimetableBlockActiveNow(target, nowDt)) &&
        (patch.autoBlock === false || patch.day !== undefined || patch.startTime !== undefined || patch.endTime !== undefined)
      ) {
        return prev;
      }
      return {
        ...prev,
        timetableBlocks: prev.timetableBlocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      };
    });
  }, []);

  const deleteTimetableBlock = useCallback((id: string) => {
    setDb((prev) => {
      const nowDt = new Date();
      const target = prev.timetableBlocks.find((b) => b.id === id);
      const isLockdown =
        prev.settings.lockdownActive && !!prev.settings.lockdownUntil && prev.settings.lockdownUntil > nowDt.getTime();
      if (target && (isLockdown || isTimetableBlockActiveNow(target, nowDt))) {
        return prev;
      }
      return { ...prev, timetableBlocks: prev.timetableBlocks.filter((b) => b.id !== id) };
    });
  }, []);

  const updateSemesterConfig = useCallback((patch: Partial<SemesterConfig>) => {
    setDb((prev) => ({ ...prev, semesterConfig: { ...prev.semesterConfig, ...patch } }));
  }, []);

  const addPlannerTask = useCallback(
    (task: Omit<PlannerTask, 'id' | 'createdAt' | 'focusSecondsSpent'>): PlannerTask => {
      const id = generateId('ptask');
      const nowMs = Date.now();
      const entry: PlannerTask = {
        ...task,
        id,
        focusSecondsSpent: 0,
        createdAt: nowMs,
      };
      const syncedTask: TaskRecord = {
        id,
        title: entry.title,
        done: entry.status === 'done',
        estimatedMinutes: entry.estimatedMin || 25,
        lockedToSession: false,
        createdAt: nowMs,
        completedAt: entry.status === 'done' ? nowMs : null,
      };
      setDb((prev) => ({
        ...prev,
        plannerTasks: [entry, ...prev.plannerTasks],
        tasks: [syncedTask, ...prev.tasks],
      }));
      hapticTap('light');
      return entry;
    },
    [hapticTap]
  );

  const updatePlannerTask = useCallback((id: string, patch: Partial<PlannerTask>) => {
    const nowMs = Date.now();
    setDb((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      tasks: prev.tasks.map((t) => {
        if (t.id !== id) return t;
        const nextDone = patch.status !== undefined ? patch.status === 'done' : t.done;
        return {
          ...t,
          title: patch.title !== undefined ? patch.title : t.title,
          estimatedMinutes: patch.estimatedMin !== undefined ? patch.estimatedMin : t.estimatedMinutes,
          done: nextDone,
          completedAt: patch.status !== undefined ? (nextDone ? nowMs : null) : t.completedAt,
        };
      }),
    }));
  }, []);

  const deletePlannerTask = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.filter((t) => t.id !== id),
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  }, []);

  const togglePlannerSubtask = useCallback((taskId: string, subtaskId: string) => {
    setDb((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
            }
          : t
      ),
    }));
  }, []);

  const rescueMissedPlannerTasks = useCallback((): number => {
    const today = todayKey();
    const tomorrow = addDaysKey(today, 1);
    const moved = dbRef.current.plannerTasks.filter((t) => t.status !== 'done' && t.dueDate < today).length;
    if (moved === 0) return 0;
    setDb((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.status !== 'done' && t.dueDate < today
          ? { ...t, dueDate: tomorrow, scheduledSlot: 'Rescheduled' }
          : t
      ),
    }));
    hapticTap('success');
    return moved;
  }, [hapticTap]);

  const addThesisChapter = useCallback((input: Omit<ThesisChapter, 'id'>) => {
    setDb((prev) => ({
      ...prev,
      thesisChapters: [...prev.thesisChapters, { ...input, id: generateId('chap') }],
    }));
    hapticTap('light');
  }, [hapticTap]);

  const updateThesisChapter = useCallback((id: string, patch: Partial<ThesisChapter>) => {
    setDb((prev) => ({
      ...prev,
      thesisChapters: prev.thesisChapters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }, []);

  const deleteThesisChapter = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, thesisChapters: prev.thesisChapters.filter((c) => c.id !== id) }));
  }, []);

  const addMeetingNote = useCallback((note: Omit<MeetingNote, 'id' | 'createdAt'>) => {
    setDb((prev) => ({
      ...prev,
      meetingNotes: [{ ...note, id: generateId('meet'), createdAt: Date.now() }, ...prev.meetingNotes],
    }));
    hapticTap('light');
  }, [hapticTap]);

  const convertMeetingActionToTask = useCallback((noteId: string, actionId: string) => {
    const taskId = generateId('ptask');
    setDb((prev) => {
      const note = prev.meetingNotes.find((n) => n.id === noteId);
      const action = note?.actions.find((a) => a.id === actionId);
      if (!note || !action || action.convertedTaskId) return prev;
      const newPlannerTask: PlannerTask = {
        id: taskId,
        title: action.text,
        dueDate: addDaysKey(todayKey(), 1),
        priority: 'high',
        status: 'todo',
        area: 'research',
        isTopThree: false,
        recurring: 'none',
        estimatedMin: 30,
        focusSecondsSpent: 0,
        subtasks: [],
        createdAt: Date.now(),
      };
      const newTaskRecord: TaskRecord = {
        id: taskId,
        title: action.text,
        estimatedMinutes: 30,
        done: false,
        lockedToSession: false,
        createdAt: newPlannerTask.createdAt,
        completedAt: null,
      };
      return {
        ...prev,
        tasks: [newTaskRecord, ...prev.tasks],
        plannerTasks: [newPlannerTask, ...prev.plannerTasks],
        meetingNotes: prev.meetingNotes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                actions: n.actions.map((a) =>
                  a.id === actionId ? { ...a, convertedTaskId: taskId } : a
                ),
              }
            : n
        ),
      };
    });
    hapticTap('success');
  }, [hapticTap]);

  const deleteMeetingNote = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, meetingNotes: prev.meetingNotes.filter((n) => n.id !== id) }));
  }, []);

  const addReadingItem = useCallback((item: Omit<ReadingItem, 'id' | 'createdAt'>) => {
    setDb((prev) => ({
      ...prev,
      readingList: [{ ...item, id: generateId('read'), createdAt: Date.now() }, ...prev.readingList],
    }));
    hapticTap('light');
  }, [hapticTap]);

  const updateReadingItem = useCallback((id: string, patch: Partial<ReadingItem>) => {
    setDb((prev) => ({
      ...prev,
      readingList: prev.readingList.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }, []);

  const deleteReadingItem = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, readingList: prev.readingList.filter((r) => r.id !== id) }));
  }, []);

  const addApplicationEntry = useCallback((entry: Omit<ApplicationEntry, 'id' | 'createdAt'>) => {
    setDb((prev) => ({
      ...prev,
      applications: [{ ...entry, id: generateId('app'), createdAt: Date.now() }, ...prev.applications],
    }));
    hapticTap('light');
  }, [hapticTap]);

  const updateApplicationEntry = useCallback((id: string, patch: Partial<ApplicationEntry>) => {
    setDb((prev) => ({
      ...prev,
      applications: prev.applications.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  }, []);

  const deleteApplicationEntry = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, applications: prev.applications.filter((a) => a.id !== id) }));
  }, []);

  const addSkillEntry = useCallback((name: string, goalMin = 600) => {
    if (!name.trim()) return;
    setDb((prev) => ({
      ...prev,
      skills: [
        ...prev.skills,
        { id: generateId('skill'), name: name.trim(), minutesLogged: 0, goalMin, createdAt: Date.now() },
      ],
    }));
    hapticTap('light');
  }, [hapticTap]);

  const logSkillMinutes = useCallback((id: string, deltaMin: number) => {
    setDb((prev) => ({
      ...prev,
      skills: prev.skills.map((s) =>
        s.id === id ? { ...s, minutesLogged: Math.max(0, s.minutesLogged + deltaMin) } : s
      ),
    }));
    hapticTap('light');
  }, [hapticTap]);

  const deleteSkillEntry = useCallback((id: string) => {
    setDb((prev) => ({ ...prev, skills: prev.skills.filter((s) => s.id !== id) }));
  }, []);

  const setVaultVerifierHash = useCallback((hash: string | null) => {
    setDb((prev) => ({ ...prev, vaultVerifierHash: hash }));
  }, []);

  const upsertEncryptedVaultItem = useCallback((item: EncryptedVaultItem) => {
    setDb((prev) => {
      const existing = prev.encryptedVaultItems ?? [];
      const idx = existing.findIndex((x) => x.id === item.id);
      const next =
        idx >= 0
          ? existing.map((x, i) => (i === idx ? item : x))
          : [item, ...existing];
      return { ...prev, encryptedVaultItems: next };
    });
  }, []);

  const deleteEncryptedVaultItem = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      encryptedVaultItems: (prev.encryptedVaultItems ?? []).filter((x) => x.id !== id),
    }));
  }, []);

  const resetEncryptedVault = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      vaultVerifierHash: null,
      encryptedVaultItems: [],
    }));
  }, []);

  const isTimerLocked = timer.isRunning;
  const isFocusPhaseRunning = timer.isRunning && timer.phase === 'focus';
  const liveFocusMinBucket =
    isFocusPhaseRunning ? Math.floor(timer.accumulatedFocusSec / 60) : 0;

  const value = useMemo<PeakContextValue>(
    () => ({
      hydrated,
      theme,
      db,
      isTimerLocked,
      isFocusPhaseRunning,
      liveFocusMinBucket,
      env,
      celebration,
      dismissCelebration,
      soundPreset,
      setSoundPreset,
      hapticTap,
      updateSettings,
      startQuickBlock,
      stopQuickBlock,
      startLockdown,
      useStreakFreeze,
      queueDelayedChange,
      cancelDelayedChange,
      addBlockedItem,
      updateBlockedItem,
      removeBlockedItem,
      grantTempUnlock,
      logBlockEvent,
      addProfile,
      updateProfile,
      deleteProfile,
      addSchedule,
      updateSchedule,
      deleteSchedule,
      addAutomationRule,
      updateAutomationRule,
      deleteAutomationRule,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      completeFocusSession,
      cancelFocusSession,
      extendFocusSession,
      addTask,
      toggleTask,
      deleteTask,
      addHabit,
      toggleHabitToday,
      deleteHabit,
      addTimeBlock,
      toggleTimeBlock,
      deleteTimeBlock,
      addWalletSeconds,
      spendWalletSeconds,
      releaseVaultNotifications,
      clearVaultNotifications,
      pushVaultNotification,
      addProject,
      addProjectFocusSeconds,
      deleteProject,
      addDistractionNote,
      toggleDistractionNote,
      deleteDistractionNote,
      saveDailyReview,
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
      addTimetableBlock,
      importTimetableBlocks,
      toggleTimetableBlockDone,
      shiftTodayTimetable,
      saveTimetablePreset,
      applyTimetablePreset,
      deleteTimetablePreset,
      updateTimetableBlock,
      deleteTimetableBlock,
      updateSemesterConfig,
      addPlannerTask,
      updatePlannerTask,
      deletePlannerTask,
      togglePlannerSubtask,
      rescueMissedPlannerTasks,
      addThesisChapter,
      updateThesisChapter,
      deleteThesisChapter,
      addMeetingNote,
      convertMeetingActionToTask,
      deleteMeetingNote,
      addReadingItem,
      updateReadingItem,
      deleteReadingItem,
      addApplicationEntry,
      updateApplicationEntry,
      deleteApplicationEntry,
      addSkillEntry,
      logSkillMinutes,
      deleteSkillEntry,
      setVaultVerifierHash,
      upsertEncryptedVaultItem,
      deleteEncryptedVaultItem,
      resetEncryptedVault,
      restoreSnapshot,
      resetAllData,
    }),
    [
      hydrated,
      theme,
      db,
      isTimerLocked,
      isFocusPhaseRunning,
      liveFocusMinBucket,
      env,
      celebration,
      dismissCelebration,
      soundPreset,
      setSoundPreset,
      hapticTap,
      updateSettings,
      startQuickBlock,
      stopQuickBlock,
      startLockdown,
      useStreakFreeze,
      queueDelayedChange,
      cancelDelayedChange,
      addBlockedItem,
      updateBlockedItem,
      removeBlockedItem,
      grantTempUnlock,
      logBlockEvent,
      addProfile,
      updateProfile,
      deleteProfile,
      addSchedule,
      updateSchedule,
      deleteSchedule,
      addAutomationRule,
      updateAutomationRule,
      deleteAutomationRule,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      completeFocusSession,
      cancelFocusSession,
      extendFocusSession,
      addTask,
      toggleTask,
      deleteTask,
      addHabit,
      toggleHabitToday,
      deleteHabit,
      addTimeBlock,
      toggleTimeBlock,
      deleteTimeBlock,
      addWalletSeconds,
      spendWalletSeconds,
      releaseVaultNotifications,
      clearVaultNotifications,
      pushVaultNotification,
      addProject,
      addProjectFocusSeconds,
      deleteProject,
      addDistractionNote,
      toggleDistractionNote,
      deleteDistractionNote,
      saveDailyReview,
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
      addTimetableBlock,
      importTimetableBlocks,
      toggleTimetableBlockDone,
      shiftTodayTimetable,
      saveTimetablePreset,
      applyTimetablePreset,
      deleteTimetablePreset,
      updateTimetableBlock,
      deleteTimetableBlock,
      updateSemesterConfig,
      addPlannerTask,
      updatePlannerTask,
      deletePlannerTask,
      togglePlannerSubtask,
      rescueMissedPlannerTasks,
      addThesisChapter,
      updateThesisChapter,
      deleteThesisChapter,
      addMeetingNote,
      convertMeetingActionToTask,
      deleteMeetingNote,
      addReadingItem,
      updateReadingItem,
      deleteReadingItem,
      addApplicationEntry,
      updateApplicationEntry,
      deleteApplicationEntry,
      addSkillEntry,
      logSkillMinutes,
      deleteSkillEntry,
      setVaultVerifierHash,
      upsertEncryptedVaultItem,
      deleteEncryptedVaultItem,
      resetEncryptedVault,
      restoreSnapshot,
      resetAllData,
    ]
  );

  const timeFormat: TimeFormatPref = db.settings.timeFormat === '24h' ? '24h' : '12h';
  useEffect(() => {
    setTimeFormatPref(timeFormat);
  }, [timeFormat]);

  const themeValue = useMemo<PeakThemeContextValue>(
    () => ({
      theme,
      cardDensity: db.settings.cardDensity,
      timeFormat,
      hapticTap,
    }),
    [theme, db.settings.cardDensity, timeFormat, hapticTap]
  );

  const nowMinBucket = Math.floor(nowMs / 60_000);
  const nowHourBucket = Math.floor(nowMs / 3_600_000);
  const focusStatsValue = useMemo(
    () =>
      computeFocusStatsValue({
        sessions: db.sessions,
        blockEvents: db.blockEvents,
        blockedItems: db.blockedItems,
        vaultNotifications: db.vaultNotifications,
        delayedChanges: db.delayedChanges,
        flashcards: db.flashcards,
        energyLogs: db.energyLogs,
        dailyGoalMinutes: db.settings.dailyGoalMinutes,
        examDate: db.settings.examDate,
        pickupsToday: db.settings.pickupsToday,
        totalScrollEvents: db.settings.totalScrollEvents,
        dangerHourShieldEnabled: db.settings.dangerHourShieldEnabled,
        liveFocusMinBucket,
        nowHourBucket,
      }),
    [
      db.sessions,
      db.blockEvents,
      db.blockedItems,
      db.vaultNotifications,
      db.delayedChanges,
      db.flashcards,
      db.energyLogs,
      db.settings.dailyGoalMinutes,
      db.settings.examDate,
      db.settings.pickupsToday,
      db.settings.totalScrollEvents,
      db.settings.dangerHourShieldEnabled,
      liveFocusMinBucket,
      nowHourBucket,
    ]
  );

  const timerRemMin = timer.isRunning ? Math.max(1, Math.ceil(timer.remainingSec / 60)) : 0;
  const timerElapsedMin = timer.isRunning
    ? Math.max(0, Math.floor((timer.totalSec - timer.remainingSec) / 60))
    : 0;
  const timerStatusValue = useMemo<PeakTimerStatusValue>(
    () => ({
      isRunning: timer.isRunning,
      isPaused: timer.isPaused,
      phase: timer.phase,
      label: timer.label,
      totalSec: timer.totalSec,
      remMin: timerRemMin,
      elapsedMin: timerElapsedMin,
    }),
    [timer.isRunning, timer.isPaused, timer.phase, timer.label, timer.totalSec, timerRemMin, timerElapsedMin]
  );

  return (
    <PeakThemeContext.Provider value={themeValue}>
      <PeakContext.Provider value={value}>
        <PeakStatsContext.Provider value={focusStatsValue}>
          <PeakTimerStatusContext.Provider value={timerStatusValue}>
            <PeakTimerContext.Provider value={timer}>
              <PeakNowMinContext.Provider value={nowMinBucket}>
                <PeakNowContext.Provider value={nowMs}>{children}</PeakNowContext.Provider>
              </PeakNowMinContext.Provider>
            </PeakTimerContext.Provider>
          </PeakTimerStatusContext.Provider>
        </PeakStatsContext.Provider>
      </PeakContext.Provider>
    </PeakThemeContext.Provider>
  );
};

export function usePeak(): PeakContextValue {
  const ctx = useContext(PeakContext);
  if (!ctx) throw new Error('usePeak must be used inside PeakProvider');
  return ctx;
}

export function usePeakTheme(): PeakThemeContextValue {
  const ctx = useContext(PeakThemeContext);
  if (!ctx) throw new Error('usePeakTheme must be used inside PeakProvider');
  return ctx;
}

export function usePeakTimer(): ActiveTimerState {
  return useContext(PeakTimerContext);
}

export function usePeakTimerStatus(): PeakTimerStatusValue {
  return useContext(PeakTimerStatusContext);
}

export function useNowMs(): number {
  return useContext(PeakNowContext);
}

export function useNowMinBucket(): number {
  return useContext(PeakNowMinContext);
}

function computeFocusStatsValue(params: {
  sessions: FocusDatabaseSnapshot['sessions'];
  blockEvents: FocusDatabaseSnapshot['blockEvents'];
  blockedItems: FocusDatabaseSnapshot['blockedItems'];
  vaultNotifications: FocusDatabaseSnapshot['vaultNotifications'];
  delayedChanges: FocusDatabaseSnapshot['delayedChanges'];
  flashcards: FocusDatabaseSnapshot['flashcards'];
  energyLogs: FocusDatabaseSnapshot['energyLogs'];
  dailyGoalMinutes: number;
  examDate: string | null;
  pickupsToday: number;
  totalScrollEvents?: number;
  dangerHourShieldEnabled?: boolean;
  liveFocusMinBucket: number;
  nowHourBucket?: number;
}) {
  const {
    sessions,
    blockEvents,
    blockedItems,
    vaultNotifications,
    delayedChanges,
    flashcards,
    energyLogs,
    dailyGoalMinutes,
    examDate,
    pickupsToday,
    totalScrollEvents,
    dangerHourShieldEnabled,
    liveFocusMinBucket,
  } = params;
  const today = todayKey();
  const nowDt = new Date();
  const curMonth = nowDt.getMonth();
  const curYear = nowDt.getFullYear();

  // Prepare 7-day lookup buckets so we never re-scan sessions/events 7×
  const weekKeys = Array.from({ length: 7 }, (_, idx) => addDaysKey(today, idx - 6));
  const weekFocusSecMap: Record<string, number> = {};
  const weekBlocksMap: Record<string, number> = {};
  for (const k of weekKeys) {
    weekFocusSecMap[k] = 0;
    weekBlocksMap[k] = 0;
  }

  // Single-pass aggregation over all sessions
  let todayFocusBaseSec = 0;
  let totalFocusBaseSec = 0;
  let totalCompletedSessions = 0;
  let monthlyFocusSec = 0;
  let yearlyFocusSec = 0;
  for (const s of sessions) {
    const dt = new Date(s.startTime);
    const dk = todayKey(dt);
    const el = s.elapsedSec;
    totalFocusBaseSec += el;
    if (s.completed) totalCompletedSessions += 1;
    if (dk === today) todayFocusBaseSec += el;
    if (dk in weekFocusSecMap) weekFocusSecMap[dk] += el;
    if (dt.getFullYear() === curYear) {
      yearlyFocusSec += el;
      if (dt.getMonth() === curMonth) monthlyFocusSec += el;
    }
  }
  const todayFocusSec = todayFocusBaseSec + liveFocusMinBucket * 60;
  const totalFocusSec = totalFocusBaseSec + liveFocusMinBucket * 60;
  const monthlyFocusMin = Math.round(monthlyFocusSec / 60);
  const yearlyFocusMin = Math.round(yearlyFocusSec / 60);

  // Single-pass aggregation over all block events
  let todayDeflected = 0;
  let todayUnlocked = 0;
  let totalDeflected = 0;
  const heatmap: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  let heatmapMax = 1;
  const reasonCounts: Record<string, number> = {};
  const appCounts: Record<string, number> = {};
  const hourCounts: number[] = Array(24).fill(0);
  for (const ev of blockEvents) {
    const dt = new Date(ev.timestamp);
    const dk = todayKey(dt);
    const dow = dt.getDay();
    const hr = dt.getHours();
    if (dk in weekBlocksMap) weekBlocksMap[dk] += 1;
    if (dk === today) {
      if (ev.unlocked) todayUnlocked += 1;
      else todayDeflected += 1;
    }
    if (ev.unlocked) {
      const key = ev.reason || 'Other';
      reasonCounts[key] = (reasonCounts[key] ?? 0) + 1;
    } else {
      totalDeflected += 1;
    }
    heatmap[dow][hr] += 1;
    if (heatmap[dow][hr] > heatmapMax) heatmapMax = heatmap[dow][hr];
    appCounts[ev.itemName] = (appCounts[ev.itemName] ?? 0) + 1;
    hourCounts[hr] += 1;
  }

  const totalSavedMin = totalDeflected * 5;
  const weeklyDays = weekKeys.map((dateKey) => ({
    dateKey,
    focusMin: Math.round(weekFocusSecMap[dateKey] / 60),
    blocks: weekBlocksMap[dateKey],
  }));

  const unlockReasons = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  // XP & Level (100 XP per 25 min of focus + 20 XP per deflected distraction)
  const xp = Math.round((totalFocusSec / 60) * 4 + totalDeflected * 20);
  const level = Math.max(1, Math.floor(xp / 250) + 1);
  const levelProgress = (xp % 250) / 250;

  const examDaysLeft = daysUntilDate(examDate);
  let pendingVaultCount = 0;
  for (const v of vaultNotifications) {
    if (!v.released) pendingVaultCount += 1;
  }
  let pendingDelayedCount = 0;
  for (const c of delayedChanges) {
    if (!c.applied && !c.cancelled) pendingDelayedCount += 1;
  }

  let activeTodayScreenTimeSec = 0;
  for (const it of blockedItems) {
    activeTodayScreenTimeSec += it.usedTodaySec;
  }

  // Focus Score (0..100): weighted goal progress + deflection discipline - unlocks
  const goalRatio = Math.min(1, todayFocusSec / Math.max(60, dailyGoalMinutes * 60));
  const focusScore = Math.max(
    0,
    Math.min(100, Math.round(goalRatio * 75 + Math.min(25, todayDeflected * 5) - todayUnlocked * 8))
  );

  let topTriggerName: string | null = null;
  let topTriggerCount = 0;
  for (const name in appCounts) {
    if (appCounts[name] > topTriggerCount) {
      topTriggerCount = appCounts[name];
      topTriggerName = name;
    }
  }
  const peakHourIdx = hourCounts.reduce((best, val, idx) => (val > hourCounts[best] ? idx : best), 0);
  const peakTriggerHour = hourCounts[peakHourIdx] > 0 ? peakHourIdx : null;

  // Section 6 computed telemetry
  const scrollAltitudeMeters = Number(((totalScrollEvents || 0) * 0.14).toFixed(1));
  let dueFlashcardsCount = 0;
  for (const c of flashcards) {
    if (c.nextReviewDate <= today) dueFlashcardsCount += 1;
  }
  const energyBuckets: { sum: number; count: number }[] = Array.from({ length: 24 }, () => ({ sum: 0, count: 0 }));
  for (const el of energyLogs) {
    if (el.hour >= 0 && el.hour < 24) {
      energyBuckets[el.hour].sum += el.rating;
      energyBuckets[el.hour].count += 1;
    }
  }
  let bestEnergyHour: number | null = null;
  let bestEnergyAvg = -1;
  const energyByHour = energyBuckets.map((b, h) => {
    const avg = b.count > 0 ? Number((b.sum / b.count).toFixed(1)) : 0;
    if (b.count > 0 && avg > bestEnergyAvg) {
      bestEnergyAvg = avg;
      bestEnergyHour = h;
    }
    return { hour: h, avg, count: b.count };
  });
  const currentHour = nowDt.getHours();
  const dangerHourWarning =
    dangerHourShieldEnabled &&
    peakTriggerHour !== null &&
    (currentHour === peakTriggerHour || (currentHour + 1) % 24 === peakTriggerHour)
      ? { hour: peakTriggerHour, count: hourCounts[peakTriggerHour] }
      : null;

  return {
    todayFocusMin: Math.round(todayFocusSec / 60),
    todayFocusSec,
    todayDeflected,
    todayUnlocked,
    todayBlocksTotal: todayDeflected + todayUnlocked,
    activeTodayScreenTimeMin: Math.round(activeTodayScreenTimeSec / 60),
    totalFocusMin: Math.round(totalFocusSec / 60),
    totalCompletedSessions,
    totalDeflected,
    totalSavedMin,
    weeklyDays,
    heatmap,
    heatmapMax,
    unlockReasons,
    xp,
    level,
    levelProgress,
    examDaysLeft,
    pendingVaultCount,
    pendingDelayedCount,
    focusScore,
    monthlyFocusMin,
    yearlyFocusMin,
    topTriggerApp: topTriggerName ? { name: topTriggerName, count: topTriggerCount } : null,
    peakTriggerHour,
    pickupsToday,
    scrollAltitudeMeters,
    dueFlashcardsCount,
    energyByHour,
    bestEnergyHour,
    dangerHourWarning,
  };
}

export function useFocusStats() {
  const ctx = useContext(PeakStatsContext);
  if (!ctx) throw new Error('useFocusStats must be used inside PeakProvider');
  return ctx;
}
