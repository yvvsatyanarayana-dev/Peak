import { Platform } from 'react-native';
import { getNativeSqliteDb } from '@/services/sqliteClient';
import { todayKey } from '@/utils/time';
import {
  ApplicationEntry,
  AutomationRule,
  BlockedItem,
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
  SkillEntry,
  StreakRecord,
  SummitGoalRecord,
  TaskRecord,
  ThesisChapter,
  TimeBlockRecord,
  TimeCapsuleRecord,
  TimetableBlock,
  TimetablePreset,
  VaultNotification,
  WalletTransaction,
} from '@/types/models';

export interface FocusDatabaseSnapshot {
  settings: SettingsRecord;
  blockedItems: BlockedItem[];
  profiles: FocusProfile[];
  schedules: ScheduleRecord[];
  automationRules: AutomationRule[];
  tasks: TaskRecord[];
  sessions: SessionRecord[];
  blockEvents: BlockEvent[];
  streak: StreakRecord;
  vaultNotifications: VaultNotification[];
  habits: HabitRecord[];
  timeBlocks: TimeBlockRecord[];
  delayedChanges: DelayedChange[];
  walletTransactions: WalletTransaction[];
  projects: ProjectRecord[];
  distractionNotes: DistractionNote[];
  dailyReviews: DailyReview[];
  // Section 6 Futuristic collections
  flashcards: FlashcardRecord[];
  timeCapsules: TimeCapsuleRecord[];
  summitGoals: SummitGoalRecord[];
  launchpads: LaunchpadRecord[];
  nfcStations: NfcStationRecord[];
  energyLogs: EnergyLogRecord[];
  shutdownRecords: ShutdownRecord[];
  // Section 7 Graduate Student Planner collections
  timetableBlocks: TimetableBlock[];
  timetablePresets?: TimetablePreset[];
  semesterConfig: SemesterConfig;
  plannerTasks: PlannerTask[];
  thesisChapters: ThesisChapter[];
  meetingNotes: MeetingNote[];
  readingList: ReadingItem[];
  applications: ApplicationEntry[];
  skills: SkillEntry[];
  // Zero-Knowledge Encrypted Vault (passphrase is NEVER stored)
  vaultVerifierHash: string | null;
  encryptedVaultItems: EncryptedVaultItem[];
}

export function createDefaultSettings(): SettingsRecord {
  const today = todayKey();
  return {
    id: 1,
    onboardingDone: false,
    dailyGoalMinutes: 120,
    theme: 'system',
    soundsEnabled: true,
    hapticsEnabled: true,
    pinHash: null,
    quickBlockActive: false,
    quickBlockUntil: null,
    lockdownActive: false,
    lockdownUntil: null,
    allowOnlyMode: false,
    newAppAutoBlock: false,
    chargerLockEnabled: false,
    chargerLockStart: '22:00',
    chargerLockEnd: '07:00',
    faceDownFocusEnabled: false,
    uninstallProtection: false,
    risingFrictionEnabled: true,
    risingFrictionCountToday: 0,
    risingFrictionLastDate: today,
    delayedChangesEnabled: false,
    intentPromptEnabled: true,
    earnRatioFocusMin: 30,
    earnRatioRewardMin: 5,
    dailyWalletCapMin: 60,
    walletBalanceSec: 0,
    walletLastResetDate: today,
    qrKeySecret: null,
    nfcKeyId: null,
    stepTarget: 200,
    stepRewardMin: 5,
    examTitle: null,
    examDate: null,
    examStrictnessAuto: false,
    streakFreezesRemaining: 2,
    activeProfileId: null,
    rebootResume: true,
    clockTamperGuard: true,
    settingsGuard: false,
    splitScreenBlock: true,
    inAppBrowserBlock: true,
    autoDndEnabled: false,
    calendarBlockingEnabled: false,
    bluetoothTriggerEnabled: false,
    bluetoothDeviceName: null,
    windDownEnabled: false,
    windDownStart: '22:00',
    breakCoachEnabled: true,
    breakCoachIntervalMin: 20,
    parentModeEnabled: false,
    biometricLockEnabled: false,
    minimalLauncherApps: [],
    pickupsToday: 0,
    pickupsLastDate: today,
    personalMessage: null,
    reclaimedGoalTitle: null,
    reclaimedGoalHours: 10,
    buddyName: null,
    buddyFocusMin: 0,
    buddyStreakDays: 0,
    walkGuardEnabled: false,
    appSwitchLoopBreakerEnabled: false,
    semanticFirewallEnabled: false,
    semanticSubjectKeywords: ['programming', 'lecture', 'tutorial', 'course', 'documentation', 'english'],
    relapseAutoShieldEnabled: false,
    floatingStudyPillEnabled: true,
    cognitiveTwinEnabled: true,
    bedGuardEnabled: false,
    sunriseGateEnabled: false,
    gestureStartEnabled: false,
    dangerHourShieldEnabled: true,
    deskModeEnabled: false,
    liveLockTimerEnabled: true,
    holdToUnlockSec: 60,
    totalScrollEvents: 0,
    todayScrollEvents: 0,
    todayScrollEventsDate: '',
    bookKeyBarcode: null,
    focusRoomCode: null,
    focusRoomLabel: null,
    dailyIntentText: null,
    dailyIntentDate: null,
    streakRecoveryActive: false,
    streakRecoveryBest: 0,
    minimalHomeMode: true,
    sharedDailyBudgetMin: 0,
    morningDopamineGateEnabled: false,
    nightCurfewEnabled: false,
    nightCurfewStart: '23:00',
    nightCurfewEnd: '07:00',
    nightCurfewLastSetDate: null,
    earnedOnlyAccessEnabled: false,
    relapseLockdownEnabled: false,
    regretReplayEnabled: true,
    silentRedirectEnabled: false,
    antiHoppingCooldownEnabled: false,
    boredomDeckEnabled: true,
  };
}

export function createDefaultProfiles(): FocusProfile[] {
  const now = Date.now();
  return [
    { id: 'prof_study', name: 'Study', mode: 'block', icon: 'book', color: '#FFFFFF', isSystem: true, strict: false, itemIds: [], createdAt: now },
    { id: 'prof_work', name: 'Work', mode: 'block', icon: 'briefcase', color: '#E4E4E7', isSystem: true, strict: false, itemIds: [], createdAt: now },
    { id: 'prof_sleep', name: 'Sleep', mode: 'allow_only', icon: 'moon', color: '#A1A1AA', isSystem: true, strict: true, itemIds: [], createdAt: now },
    { id: 'prof_exam', name: 'Exam', mode: 'block', icon: 'shield', color: '#E5484D', isSystem: true, strict: true, itemIds: [], createdAt: now },
  ];
}

export function createInitialSnapshot(): FocusDatabaseSnapshot {
  return {
    settings: createDefaultSettings(),
    blockedItems: [],
    profiles: createDefaultProfiles(),
    schedules: [],
    automationRules: [],
    tasks: [],
    sessions: [],
    blockEvents: [],
    streak: { id: 1, current: 0, best: 0, lastDate: null, frozenDates: [] },
    vaultNotifications: [],
    habits: [],
    timeBlocks: [],
    delayedChanges: [],
    walletTransactions: [],
    projects: [],
    distractionNotes: [],
    dailyReviews: [],
    flashcards: [],
    timeCapsules: [],
    summitGoals: [],
    launchpads: [],
    nfcStations: [],
    energyLogs: [],
    shutdownRecords: [],
    timetableBlocks: [],
    timetablePresets: [],
    semesterConfig: {
      name: 'Current Semester',
      startDate: todayKey(),
      endDate: todayKey(),
      examWeeksLabel: '',
      holidaysLabel: '',
    },
    plannerTasks: [],
    thesisChapters: [],
    meetingNotes: [],
    readingList: [],
    applications: [],
    skills: [],
    vaultVerifierHash: null,
    encryptedVaultItems: [],
  };
}

const WEB_STORAGE_KEY = 'peak_sqlite_snapshot_v1';

const getSqliteDb = getNativeSqliteDb;

export async function loadDatabaseSnapshot(): Promise<FocusDatabaseSnapshot> {
  const initial = createInitialSnapshot();
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(WEB_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<FocusDatabaseSnapshot>;
          return {
            ...initial,
            ...parsed,
            settings: { ...initial.settings, ...(parsed.settings ?? {}) },
            streak: { ...initial.streak, ...(parsed.streak ?? {}) },
            profiles: parsed.profiles && parsed.profiles.length > 0 ? parsed.profiles : initial.profiles,
          };
        }
      }
    } catch {
      // fall through
    }
    return initial;
  }

  const db = await getSqliteDb();
  if (!db) return initial;

  try {
    const [
      kvRows,
      settingsRows,
      streakRows,
      itemRows,
      profileRows,
      scheduleRows,
      taskRows,
      sessionRows,
      eventRows,
    ] = await Promise.all([
      db.getAllAsync<{ key: string; value: string }>(
        "SELECT key, value FROM kv_store WHERE key = 'snapshot_collections' OR key LIKE 'col_%'"
      ),
      db.getAllAsync<{ data: string }>('SELECT data FROM settings WHERE id = 1'),
      db.getAllAsync<{ data: string }>('SELECT data FROM streak WHERE id = 1'),
      db.getAllAsync<{ data: string }>('SELECT data FROM blocked_items'),
      db.getAllAsync<{ data: string }>('SELECT data FROM profiles'),
      db.getAllAsync<{ data: string }>('SELECT data FROM schedules'),
      db.getAllAsync<{ data: string }>('SELECT data FROM tasks'),
      db.getAllAsync<{ data: string }>('SELECT data FROM sessions ORDER BY start_time DESC'),
      db.getAllAsync<{ data: string }>('SELECT data FROM block_events ORDER BY timestamp DESC LIMIT 500'),
    ]);

    const safeParse = <T,>(raw: string | undefined, fallback: T): T => {
      if (!raw) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };
    const safeParseRows = <T,>(rows: { data: string }[]): T[] => {
      const out: T[] = [];
      for (const r of rows) {
        try {
          out.push(JSON.parse(r.data) as T);
        } catch {
          // Skip corrupted row rather than crashing app startup
        }
      }
      return out;
    };

    const legacyKvRow = kvRows.find((r) => r.key === 'snapshot_collections');
    const extra: Record<string, unknown> = {
      ...safeParse<Record<string, unknown>>(legacyKvRow?.value, {}),
    };
    for (const r of kvRows) {
      if (r.key.startsWith('col_')) {
        const colName = r.key.slice(4);
        extra[colName] = safeParse<unknown>(r.value, extra[colName]);
      }
    }
    const col = <T,>(k: keyof FocusDatabaseSnapshot, fb: T): T =>
      (extra[k as string] !== undefined ? extra[k as string] : fb) as T;
    const parsedProfiles = safeParseRows<FocusProfile>(profileRows);

    const loadedSnapshot: FocusDatabaseSnapshot = {
      settings: settingsRows[0]?.data
        ? { ...initial.settings, ...safeParse<Partial<FocusDatabaseSnapshot['settings']>>(settingsRows[0].data, {}) }
        : initial.settings,
      streak: streakRows[0]?.data
        ? { ...initial.streak, ...safeParse<Partial<FocusDatabaseSnapshot['streak']>>(streakRows[0].data, {}) }
        : initial.streak,
      blockedItems: safeParseRows<BlockedItem>(itemRows),
      profiles: parsedProfiles.length > 0 ? parsedProfiles : initial.profiles,
      schedules: safeParseRows<ScheduleRecord>(scheduleRows),
      tasks: safeParseRows<TaskRecord>(taskRows),
      sessions: safeParseRows<SessionRecord>(sessionRows),
      blockEvents: safeParseRows<BlockEvent>(eventRows),
      automationRules: col('automationRules', []),
      vaultNotifications: col('vaultNotifications', []),
      habits: col('habits', []),
      timeBlocks: col('timeBlocks', []),
      delayedChanges: col('delayedChanges', []),
      walletTransactions: col('walletTransactions', []),
      projects: col('projects', []),
      distractionNotes: col('distractionNotes', []),
      dailyReviews: col('dailyReviews', []),
      flashcards: col('flashcards', []),
      timeCapsules: col('timeCapsules', []),
      summitGoals: col('summitGoals', []),
      launchpads: col('launchpads', []),
      nfcStations: col('nfcStations', []),
      energyLogs: col('energyLogs', []),
      shutdownRecords: col('shutdownRecords', []),
      timetableBlocks: col('timetableBlocks', []),
      timetablePresets: col('timetablePresets', []),
      semesterConfig: (() => {
        const sc = col<Partial<SemesterConfig> | undefined>('semesterConfig', undefined);
        return sc ? { ...initial.semesterConfig, ...sc } : initial.semesterConfig;
      })(),
      plannerTasks: col('plannerTasks', []),
      thesisChapters: col('thesisChapters', []),
      meetingNotes: col('meetingNotes', []),
      readingList: col('readingList', []),
      applications: col('applications', []),
      skills: col('skills', []),
      vaultVerifierHash: col<string | null>('vaultVerifierHash', null),
      encryptedVaultItems: col('encryptedVaultItems', []),
    };
    lastSavedSnapshot = loadedSnapshot;
    return loadedSnapshot;
  } catch {
    return initial;
  }
}

let lastSavedSnapshot: FocusDatabaseSnapshot | null = null;
const KV_COLLECTION_SPECS: { key: keyof FocusDatabaseSnapshot; sliceMax?: number }[] = [
  { key: 'automationRules' },
  { key: 'vaultNotifications', sliceMax: 200 },
  { key: 'habits' },
  { key: 'timeBlocks' },
  { key: 'delayedChanges' },
  { key: 'walletTransactions', sliceMax: 300 },
  { key: 'projects' },
  { key: 'distractionNotes', sliceMax: 200 },
  { key: 'dailyReviews', sliceMax: 120 },
  { key: 'flashcards', sliceMax: 500 },
  { key: 'timeCapsules', sliceMax: 100 },
  { key: 'summitGoals', sliceMax: 50 },
  { key: 'launchpads', sliceMax: 50 },
  { key: 'nfcStations', sliceMax: 50 },
  { key: 'energyLogs', sliceMax: 500 },
  { key: 'shutdownRecords', sliceMax: 120 },
  { key: 'timetableBlocks', sliceMax: 200 },
  { key: 'timetablePresets', sliceMax: 20 },
  { key: 'semesterConfig' },
  { key: 'plannerTasks', sliceMax: 500 },
  { key: 'thesisChapters', sliceMax: 100 },
  { key: 'meetingNotes', sliceMax: 200 },
  { key: 'readingList', sliceMax: 300 },
  { key: 'applications', sliceMax: 200 },
  { key: 'skills', sliceMax: 100 },
  { key: 'vaultVerifierHash' },
  { key: 'encryptedVaultItems', sliceMax: 300 },
];
let dbWriteQueue: Promise<void> = Promise.resolve();

export function enqueueDbWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = dbWriteQueue.then(task, task);
  dbWriteQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function saveDatabaseSnapshot(snapshot: FocusDatabaseSnapshot): Promise<void> {
  return enqueueDbWrite(() => saveDatabaseSnapshotInternal(snapshot));
}

async function saveDatabaseSnapshotInternal(snapshot: FocusDatabaseSnapshot): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(snapshot));
      }
    } catch {
      // ignore quota errors
    }
    return;
  }

  const db = await getSqliteDb();
  if (!db) return;

  const prev = lastSavedSnapshot;
  const changedKvEntries: [string, string][] = [];
  for (const spec of KV_COLLECTION_SPECS) {
    if (!prev || prev[spec.key] !== snapshot[spec.key]) {
      const rawVal = snapshot[spec.key];
      const val =
        spec.sliceMax && Array.isArray(rawVal)
          ? rawVal.slice(0, spec.sliceMax)
          : rawVal ?? (spec.key === 'vaultVerifierHash' ? null : []);
      changedKvEntries.push([`col_${String(spec.key)}`, JSON.stringify(val)]);
    }
  }

  const settingsChanged = !prev || prev.settings !== snapshot.settings;
  const streakChanged = !prev || prev.streak !== snapshot.streak;
  const itemsChanged = !prev || prev.blockedItems !== snapshot.blockedItems;
  const profilesChanged = !prev || prev.profiles !== snapshot.profiles;
  const schedulesChanged = !prev || prev.schedules !== snapshot.schedules;
  const tasksChanged = !prev || prev.tasks !== snapshot.tasks;
  const sessionsChanged = !prev || prev.sessions !== snapshot.sessions;
  const eventsChanged = !prev || prev.blockEvents !== snapshot.blockEvents;
  const kvChanged = changedKvEntries.length > 0;

  if (
    !settingsChanged &&
    !streakChanged &&
    !itemsChanged &&
    !profilesChanged &&
    !schedulesChanged &&
    !tasksChanged &&
    !sessionsChanged &&
    !eventsChanged &&
    !kvChanged
  ) {
    return;
  }

  try {
    const bulkUpsert = async (
      table: string,
      columns: string,
      rows: (string | number)[][]
    ) => {
      if (rows.length === 0) return;
      const colCount = rows[0].length;
      const placeholderGroup = `(${Array(colCount).fill('?').join(',')})`;
      const chunkSize = 50;
      const fullChunkSql =
        rows.length >= chunkSize
          ? `INSERT OR REPLACE INTO ${table} (${columns}) VALUES ${Array(chunkSize).fill(placeholderGroup).join(',')}`
          : '';
      for (let i = 0; i < rows.length; i += chunkSize) {
        const end = Math.min(i + chunkSize, rows.length);
        const count = end - i;
        const sql =
          count === chunkSize
            ? fullChunkSql
            : `INSERT OR REPLACE INTO ${table} (${columns}) VALUES ${Array(count).fill(placeholderGroup).join(',')}`;
        const params: (string | number)[] = [];
        for (let j = i; j < end; j++) {
          const r = rows[j];
          for (let k = 0; k < colCount; k++) params.push(r[k]);
        }
        await db.runAsync(sql, params);
      }
    };

    const syncTableDiff = async <T extends { id: string }>(
      table: string,
      columns: string,
      prevArr: T[] | undefined,
      nextArr: T[],
      mapRow: (r: T) => (string | number)[]
    ) => {
      if (!prevArr) {
        await db.execAsync(`DELETE FROM ${table};`);
        await bulkUpsert(table, columns, nextArr.map(mapRow));
        return;
      }
      const prevById = new Map<string, T>();
      for (const r of prevArr) prevById.set(r.id, r);
      const nextIds = new Set<string>();
      const upserts: (string | number)[][] = [];
      for (const r of nextArr) {
        nextIds.add(r.id);
        if (prevById.get(r.id) !== r) {
          upserts.push(mapRow(r));
        }
      }
      const deletedIds: string[] = [];
      for (const oldId of prevById.keys()) {
        if (!nextIds.has(oldId)) deletedIds.push(oldId);
      }
      if (deletedIds.length > 0) {
        const chunk = 50;
        for (let i = 0; i < deletedIds.length; i += chunk) {
          const slice = deletedIds.slice(i, i + chunk);
          await db.runAsync(
            `DELETE FROM ${table} WHERE id IN (${slice.map(() => '?').join(',')})`,
            slice
          );
        }
      }
      if (upserts.length > 0) {
        await bulkUpsert(table, columns, upserts);
      }
    };

    await db.execAsync('BEGIN TRANSACTION;');
    try {
      if (settingsChanged) {
        await db.runAsync('INSERT OR REPLACE INTO settings (id, data) VALUES (1, ?)', [
          JSON.stringify(snapshot.settings),
        ]);
      }
      if (streakChanged) {
        await db.runAsync('INSERT OR REPLACE INTO streak (id, data) VALUES (1, ?)', [
          JSON.stringify(snapshot.streak),
        ]);
      }
      if (itemsChanged) {
        await syncTableDiff(
          'blocked_items',
          'id, type, identifier, data',
          prev?.blockedItems,
          snapshot.blockedItems,
          (it) => [it.id, it.type, it.identifier, JSON.stringify(it)]
        );
      }
      if (profilesChanged) {
        await syncTableDiff(
          'profiles',
          'id, name, mode, data',
          prev?.profiles,
          snapshot.profiles,
          (p) => [p.id, p.name, p.mode, JSON.stringify(p)]
        );
      }
      if (schedulesChanged) {
        await syncTableDiff(
          'schedules',
          'id, profile_id, data',
          prev?.schedules,
          snapshot.schedules,
          (s) => [s.id, s.profileId, JSON.stringify(s)]
        );
      }
      if (tasksChanged) {
        await syncTableDiff(
          'tasks',
          'id, done, data',
          prev?.tasks,
          snapshot.tasks,
          (t) => [t.id, t.done ? 1 : 0, JSON.stringify(t)]
        );
      }
      if (sessionsChanged) {
        await syncTableDiff(
          'sessions',
          'id, start_time, completed, data',
          prev?.sessions,
          snapshot.sessions,
          (s) => [s.id, s.startTime, s.completed ? 1 : 0, JSON.stringify(s)]
        );
      }
      if (eventsChanged) {
        await syncTableDiff(
          'block_events',
          'id, timestamp, unlocked, data',
          prev?.blockEvents.slice(0, 500),
          snapshot.blockEvents.slice(0, 500),
          (ev) => [ev.id, ev.timestamp, ev.unlocked ? 1 : 0, JSON.stringify(ev)]
        );
      }
      if (kvChanged) {
        const nowTs = Date.now();
        for (const [k, v] of changedKvEntries) {
          await db.runAsync(
            'INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)',
            [k, v, nowTs]
          );
        }
      }
      await db.execAsync('COMMIT;');
      lastSavedSnapshot = snapshot;
    } catch (txErr) {
      await db.execAsync('ROLLBACK;').catch(() => {});
      throw txErr;
    }
  } catch {
    // non-fatal persistence guard
  }
}

export function clearDatabase(): Promise<FocusDatabaseSnapshot> {
  return enqueueDbWrite(async () => {
    lastSavedSnapshot = null;
    if (Platform.OS !== 'web') {
      const db = await getSqliteDb();
      if (db) {
        await db.runAsync("DELETE FROM kv_store WHERE key = 'snapshot_collections' OR key LIKE 'col_%'").catch(() => {});
      }
    }
    const fresh = createInitialSnapshot();
    await saveDatabaseSnapshotInternal(fresh);
    return fresh;
  });
}

export interface PersistedRuntimeTimerState<T = unknown> {
  timer: T | null;
  savedAtMs: number;
  lastAutoTtDate: string | null;
  lastAutoTtBlockId: string | null;
}

const RUNTIME_TIMER_KEY = 'peak_runtime_timer_v1';

export async function saveRuntimeTimerState<T>(state: PersistedRuntimeTimerState<T>): Promise<void> {
  try {
    const raw = JSON.stringify(state);
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(RUNTIME_TIMER_KEY, raw);
      return;
    }
    await enqueueDbWrite(async () => {
      const db = await getNativeSqliteDb();
      if (!db) return;
      await db.runAsync(
        'INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)',
        [RUNTIME_TIMER_KEY, raw, Date.now()]
      );
    });
  } catch {
    // non-fatal
  }
}

export async function loadRuntimeTimerState<T>(): Promise<PersistedRuntimeTimerState<T> | null> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') raw = localStorage.getItem(RUNTIME_TIMER_KEY);
    } else {
      const db = await getNativeSqliteDb();
      if (!db) return null;
      const rows = await db.getAllAsync<{ value: string }>(
        'SELECT value FROM kv_store WHERE key = ? LIMIT 1',
        [RUNTIME_TIMER_KEY]
      );
      raw = rows[0]?.value ?? null;
    }
    if (!raw) return null;
    return JSON.parse(raw) as PersistedRuntimeTimerState<T>;
  } catch {
    return null;
  }
}
