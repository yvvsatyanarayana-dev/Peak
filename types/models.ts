import { ThemeMode } from '@/constants/theme';

export type BlockedItemType = 'app' | 'website' | 'keyword' | 'url_path' | 'regex';
export type ProfileMode = 'block' | 'allow_only';
export type UnlockMethod = 'timer' | 'qr' | 'nfc' | 'steps' | 'typing' | 'pin' | 'emergency' | 'wallet' | 'hold' | 'flashcard';

export interface SettingsRecord {
  id: number;
  onboardingDone: boolean;
  dailyGoalMinutes: number;
  theme: ThemeMode;
  soundsEnabled: boolean;
  hapticsEnabled: boolean;
  pinHash: string | null;
  quickBlockActive: boolean;
  quickBlockUntil: number | null;
  lockdownActive: boolean;
  lockdownUntil: number | null;
  allowOnlyMode: boolean;
  newAppAutoBlock: boolean;
  chargerLockEnabled: boolean;
  chargerLockStart: string; // "22:00"
  chargerLockEnd: string;   // "07:00"
  faceDownFocusEnabled: boolean;
  uninstallProtection: boolean;
  risingFrictionEnabled: boolean;
  risingFrictionCountToday: number;
  risingFrictionLastDate: string;
  delayedChangesEnabled: boolean;
  intentPromptEnabled: boolean;
  earnRatioFocusMin: number;  // default 30
  earnRatioRewardMin: number; // default 5
  dailyWalletCapMin: number;  // default 60
  walletBalanceSec: number;
  walletLastResetDate: string;
  qrKeySecret: string | null;
  nfcKeyId: string | null;
  stepTarget: number;         // default 200
  stepRewardMin: number;      // default 5
  examTitle: string | null;
  examDate: string | null;    // ISO YYYY-MM-DD
  examStrictnessAuto: boolean;
  streakFreezesRemaining: number;
  activeProfileId: string | null;
  // Section 4 Professional features
  rebootResume: boolean;
  clockTamperGuard: boolean;
  settingsGuard: boolean;
  splitScreenBlock: boolean;
  inAppBrowserBlock: boolean;
  autoDndEnabled: boolean;
  calendarBlockingEnabled: boolean;
  bluetoothTriggerEnabled: boolean;
  bluetoothDeviceName: string | null;
  windDownEnabled: boolean;
  windDownStart: string; // "22:00"
  breakCoachEnabled: boolean;
  breakCoachIntervalMin: number;
  parentModeEnabled: boolean;
  biometricLockEnabled: boolean;
  minimalLauncherApps: string[];
  pickupsToday: number;
  pickupsLastDate: string;
  // Section 5 Standout features
  personalMessage: string | null;
  reclaimedGoalTitle: string | null;
  reclaimedGoalHours: number;
  buddyName: string | null;
  buddyFocusMin: number;
  buddyStreakDays: number;
  // Section 6 Futuristic & Productive features (24)
  walkGuardEnabled: boolean;
  bedGuardEnabled: boolean;
  sunriseGateEnabled: boolean;
  gestureStartEnabled: boolean;
  dangerHourShieldEnabled: boolean;
  deskModeEnabled: boolean;
  liveLockTimerEnabled: boolean;
  holdToUnlockSec: number;        // default 60
  totalScrollEvents: number;      // live counter for Scroll Altitude
  bookKeyBarcode: string | null;  // bound textbook barcode
  focusRoomCode: string | null;   // offline study room code
  focusRoomLabel: string | null;
  dailyIntentText?: string | null; // Morning Top 1 check-in
  dailyIntentDate?: string | null; // YYYY-MM-DD
  streakRecoveryActive?: boolean;
  streakRecoveryBest?: number;
  examTargetTitle?: string | null; // Exam / Deadline Countdown Lock
  examTargetDate?: string | null;  // YYYY-MM-DD
  focusBankEnabled?: boolean;      // Rollover unused earned minutes
  focusBankCapMin?: number;        // Max rollover minutes (default 120)
  focusBankBalanceMin?: number;    // Live saved reward minutes
  focusDebtMin?: number;           // Owed focus minutes accrued from bypasses/temp unlocks
  contractSignaturePath?: string | null; // SVG path of finger-signed commitment contract
  contractSignedAt?: number | null;
  autoBlockCategories?: ('Social' | 'Video' | 'Games' | 'Shopping' | 'News')[];
  batterySaverShieldEnabled?: boolean; // Lower optional polling/sensors on low battery
  batterySaverThresholdPct?: number;   // Default 20%
  focusTemplates?: FocusTemplate[];    // Reusable one-tap deep-work workflows
  hourlyValue?: number;                // Distraction Cost Calculator rate
  currencySymbol?: string;             // e.g. '₹', '$', '€', '£'
  switchPenaltyMin?: number;           // Context-Switch Penalty minutes per switch
  breakGlassWaitMin?: number;          // Emergency Break Glass cooldown (2/5/10m)
  breakGlassUnlockAt?: number | null;  // Timestamp when Break Glass unlocks
  strictnessScheduleEnabled?: boolean; // Auto-escalate Morning -> Afternoon -> Night
  strictnessAfternoonHour?: number;    // Default 13 (1 PM)
  strictnessNightHour?: number;        // Default 21 (9 PM)
  notificationSound?: 'default' | 'tuturu' | 'pulse' | 'alert'; // Custom notification chime
  customTracks?: CustomAudioTrack[];   // User-uploaded study songs for Sound Studio
  accentPreset?:
    | 'white'
    | 'crimson'
    | 'coral'
    | 'amber'
    | 'lime'
    | 'emerald'
    | 'teal'
    | 'cyan'
    | 'cobalt'
    | 'indigo'
    | 'violet'
    | 'magenta'
    | 'rose'
    | 'slate'
    | 'custom'; // UI feature #6
  customAccentHex?: string | null;
  minimalHomeMode?: boolean;           // UI feature #3: Minimal 3-tile Home mode
  sharedDailyBudgetMin?: number;       // Combined daily limit across all blocked apps (0 = off)
  morningDopamineGateEnabled?: boolean; // Lock blocked apps until first focus session today
  nightCurfewEnabled?: boolean;        // Hard blackout window (e.g. 23:00 - 07:00)
  nightCurfewStart?: string;           // HH:MM
  nightCurfewEnd?: string;             // HH:MM
  nightCurfewLastSetDate?: string | null; // YYYY-MM-DD — once set today, locked until tomorrow
  earnedOnlyAccessEnabled?: boolean;   // Blocked apps locked unless unlocked via Focus Wallet
  relapseLockdownEnabled?: boolean;    // Auto 30m lockdown + wallet penalty on session cancel / emergency unlock
  regretReplayEnabled?: boolean;       // Show last 3 sessions + 5s reflection gate before unlock
  silentRedirectEnabled?: boolean;     // Automatically open substitute app instead of block overlay
  antiHoppingCooldownEnabled?: boolean; // 90s cool-off across all blocked apps after any block
  boredomDeckEnabled?: boolean;        // Show 30s micro-task alternative on block screens
  homeTileOrder?: string[];            // UI feature #1: Custom Bento section order
  hiddenHomeTiles?: string[];          // UI feature #1: Hidden Bento sections
  homeTileSizes?: Record<string, '1x1' | '2x1'>; // UI feature #5: 1x1 vs 2x1 Bento tile sizes
  cardDensity?: 'compact' | 'standard' | 'spacious'; // UI density switcher
  timeFormat?: '12h' | '24h'; // Global 12-hour vs 24-hour clock preference
  appSwitchLoopBreakerEnabled?: boolean; // Trigger 30s Pattern-Interrupt on rapid app-switching
  semanticFirewallEnabled?: boolean;     // Allow study-matching YouTube/Web content, block off-topic
  semanticSubjectKeywords?: string[];    // Custom study keywords for Semantic Content Firewall
  relapseAutoShieldEnabled?: boolean;    // Auto-arm 25m Quick Block 5m before predicted relapse hour
  floatingStudyPillEnabled?: boolean;    // Always-on-top study timer pill over allowed apps
  cognitiveTwinEnabled?: boolean;        // Real-time OS-level Cognitive Digital Twin
  todayScrollEvents?: number;            // Daily scroll event counter (resets at midnight)
  todayScrollEventsDate?: string;        // YYYY-MM-DD key for todayScrollEvents
  lastBackupAt?: number | null;          // Timestamp of last exported .peak backup
  oneiricSeed?: {
    title: string;
    plantedDate: string;
    sleepHours: number;
    deepSleepPct: number;
  } | null;
}

export interface CustomAudioTrack {
  id: string;
  name: string;
  uri: string;
  addedAt: number;
}

export interface FocusTemplate {
  id: string;
  name: string;
  mode: 'pomodoro' | 'custom';
  focusMin: number;
  breakMin: number;
  cycles: number;
  soundPreset: 'off' | 'lofi' | 'piano' | 'pad' | 'acoustic' | 'ambient';
  enableDnd: boolean;
  projectId?: string | null;
  profileId?: string | null;
  createdAt: number;
}

export interface BlockedItem {
  id: string;
  type: BlockedItemType;
  name: string;
  identifier: string; // package name, domain, or keyword
  category: string;
  dailyLimitMin: number;     // 0 = blocked / unlimited based on rule
  usedTodaySec: number;
  lastUsageDate: string;
  launchLimit: number;       // 0 = unlimited
  launchesToday: number;
  sessionCapMin: number;     // 0 = no cap
  isWhitelisted: boolean;
  blockReels: boolean;
  blockExplore: boolean;
  swipeBudget: number;   // 0 = unlimited swipes
  redirectPackage?: string; // Productive substitute app opened from block screen
  redirectName?: string;
  pauseSec: number;      // breathing pause before opening
  taperPercent: number;  // weekly shrinking limit %
  taperStartDay: number; // epoch day when taper began
  isEnabled: boolean;
  tempUnlockUntil: number | null;
  installedAt: number | null;
  createdAt: number;
}

export interface FocusProfile {
  id: string;
  name: string;
  mode: ProfileMode;
  icon: string;
  color: string;
  isSystem: boolean;
  strict: boolean;
  itemIds: string[];
  entangledProfileIds?: string[]; // Quantum Focus Superposition entanglement
  createdAt: number;
}

export interface ScheduleRecord {
  id: string;
  name: string;
  profileId: string;
  days: number[]; // 0=Sun..6=Sat
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  strict: boolean;
  reminderMinutesBefore: number;
  enabled: boolean;
  createdAt: number;
}

export type AutomationTriggerType = 'time' | 'location' | 'wifi' | 'battery' | 'charging';

export type AutomationRulePriority = 'high' | 'normal' | 'low';

export type AutomationSoundPreset = 'lofi' | 'piano' | 'pad' | 'acoustic' | 'ambient';

export interface AutomationCondition {
  type: AutomationTriggerType;
  value: string; // e.g. "09:00-12:00", "20", "true", wifi SSID, geofence label
  latitude?: number | null;
  longitude?: number | null;
  radiusMeters?: number;
}

export interface AutomationRuleActions {
  profileId: string;
  startLockdownMinutes?: number | null;
  enableDnd?: boolean;
  soundPreset?: AutomationSoundPreset | null;
}

export interface AutomationRule {
  id: string;
  name: string;
  /** Primary condition (kept in sync with conditions[0] for backward compatibility). */
  triggerType: AutomationTriggerType;
  triggerValue: string; // e.g. "09:00-12:00", "20", "true", wifi SSID, geofence label
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  profileId: string;
  /** Multi-condition AND list. If omitted/empty, falls back to triggerType/triggerValue. */
  conditions?: AutomationCondition[];
  /** Multi-action THEN list. If omitted, falls back to activating profileId. */
  actions?: AutomationRuleActions;
  /** Conflict resolution order when multiple rules match at once. Default: 'normal'. */
  priority?: AutomationRulePriority;
  enabled: boolean;
  lastTriggeredAt: number | null;
  createdAt: number;
}

export interface TaskRecord {
  id: string;
  title: string;
  done: boolean;
  estimatedMinutes: number;
  lockedToSession: boolean;
  priority?: 'q1' | 'q2' | 'q3' | 'q4';
  recurring?: boolean;
  subtasks?: { id: string; title: string; done: boolean }[];
  projectId?: string | null;
  actualMinutes?: number;
  createdAt: number;
  completedAt: number | null;
}

export interface ProjectRecord {
  id: string;
  name: string;
  totalFocusSec: number;
  createdAt: number;
}

export interface DistractionNote {
  id: string;
  text: string;
  resolved: boolean;
  createdAt: number;
}

export interface DailyReview {
  date: string; // YYYY-MM-DD
  morningPlan: string;
  eveningReflection: string;
  rating: number; // 1..5
  updatedAt: number;
}

export interface SessionRecord {
  id: string;
  profileId: string | null;
  taskId: string | null;
  label: string;
  mode: 'custom' | 'pomodoro';
  plannedMinutes: number;
  focusCycleMin: number;
  breakCycleMin: number;
  cyclesTarget: number;
  cyclesCompleted: number;
  startTime: number;
  endTime: number | null;
  elapsedSec: number;
  completed: boolean;
  earnedWalletSec: number;
  energyRating?: number; // 1..5 for Energy Map
}

export interface BlockEvent {
  id: string;
  itemId: string | null;
  itemName: string;
  itemType: BlockedItemType;
  timestamp: number;
  unlocked: boolean;
  unlockMethod: UnlockMethod | null;
  reason: string;
  durationSec: number;
}

export interface StreakRecord {
  id: number;
  current: number;
  best: number;
  lastDate: string | null; // YYYY-MM-DD
  frozenDates: string[];
}

export interface VaultNotification {
  id: string;
  packageName: string;
  appName: string;
  title: string;
  body: string;
  timestamp: number;
  released: boolean;
}

export interface HabitRecord {
  id: string;
  name: string;
  color: string;
  targetPerDay: number;
  completedDates: string[]; // YYYY-MM-DD[]
  createdAt: number;
}

export interface TimeBlockRecord {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  title: string;
  profileId: string | null;
  color: string;
  done: boolean;
  createdAt: number;
}

export interface DelayedChange {
  id: string;
  description: string;
  actionType: 'disable_item' | 'delete_item' | 'disable_lockdown' | 'update_limit' | 'reset_friction' | 'update_settings';
  payloadJson: string;
  executeAfter: number; // epoch ms (24h later)
  applied: boolean;
  cancelled: boolean;
  createdAt: number;
}

export interface WalletTransaction {
  id: string;
  deltaSec: number;
  reason: string;
  timestamp: number;
}

// Section 6 Futuristic & Productive data models
export interface FlashcardRecord {
  id: string;
  front: string;
  back: string;
  intervalDays: number;   // 1, 3, 7, 14
  nextReviewDate: string; // YYYY-MM-DD
  repetitions: number;
  createdAt: number;
}

export interface TimeCapsuleRecord {
  id: string;
  title: string;
  message: string;
  targetFocusHours: number;
  createdAt: number;
  unlockedAt: number | null;
}

export interface SummitCamp {
  id: string;
  title: string;
  done: boolean;
}

export interface SummitGoalRecord {
  id: string;
  title: string;
  camps: SummitCamp[];
  createdAt: number;
}

export interface LaunchpadRecord {
  id: string;
  title: string;
  profileId: string | null;
  taskId: string | null;
  focusMin: number;
  targetUrl: string | null;
  createdAt: number;
}

export interface NfcStationRecord {
  id: string;
  name: string;
  zone: 'desk' | 'gym' | 'bedside' | 'custom';
  tagId: string;
  profileId: string | null;
  focusMin: number;
  createdAt: number;
}

export interface EnergyLogRecord {
  id: string;
  sessionId: string | null;
  hour: number; // 0..23
  rating: number; // 1..5
  timestamp: number;
}

export interface ShutdownRecord {
  id: string;
  date: string; // YYYY-MM-DD
  movedCount: number;
  topThree: string[];
  completedAt: number;
}

// ---------- Section 7: Graduate Student Planner ----------
export type PlannerBlockCategory = 'class' | 'lab' | 'study' | 'work' | 'personal';
export type PlannerTaskStatus = 'todo' | 'doing' | 'waiting' | 'done';
export type PlannerPriority = 'high' | 'medium' | 'low';
export type PlannerArea = 'classes' | 'research' | 'career' | 'personal';

export interface TimetableBlock {
  id: string;
  title: string;
  day: number; // 0=Sun..6=Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  category: PlannerBlockCategory;
  location?: string;
  autoBlock: boolean;
  autoPomodoro?: boolean;
  notifyStart?: boolean;
  /** Feature #2: Pre-block prep reminder in minutes (0/null = off, 5/10/15 = active). */
  prepMinutes?: number | null;
  /** Feature #5: Per-block Focus Profile, Auto-DND & Lo-Fi track binding. */
  profileId?: string | null;
  enableDnd?: boolean;
  soundPreset?: AutomationSoundPreset | null;
  completedDates?: string[]; // YYYY-MM-DD dates completed for daily tracking
  createdAt: number;
}

export interface TimetablePreset {
  id: string;
  name: string;
  blocks: Omit<TimetableBlock, 'id' | 'createdAt' | 'completedDates'>[];
  updatedAt: number;
}

export interface SemesterConfig {
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  examWeeksLabel: string;
  holidaysLabel: string;
}

export interface PlannerSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface PlannerTask {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  priority: PlannerPriority;
  status: PlannerTaskStatus;
  area: PlannerArea;
  isTopThree: boolean;
  recurring: 'none' | 'daily' | 'weekly';
  estimatedMin: number;
  focusSecondsSpent: number;
  subtasks: PlannerSubtask[];
  scheduledSlot?: string | null; // e.g. "Mon 14:00"
  createdAt: number;
}

export interface ThesisChapter {
  id: string;
  title: string;
  milestone: string;
  targetDate: string; // YYYY-MM-DD
  progress: number; // 0..100
  done: boolean;
}

export interface MeetingAction {
  id: string;
  text: string;
  convertedTaskId: string | null;
}

export interface MeetingNote {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  summary: string;
  actions: MeetingAction[];
  createdAt: number;
}

export interface ReadingItem {
  id: string;
  title: string;
  author: string;
  kind: 'paper' | 'book';
  status: 'queued' | 'reading' | 'done';
  notes: string;
  createdAt: number;
}

export interface ApplicationEntry {
  id: string;
  org: string;
  role: string;
  kind: 'job' | 'internship' | 'higher_studies';
  status: 'applied' | 'interview' | 'offer' | 'rejected';
  deadline: string; // YYYY-MM-DD
  notes: string;
  createdAt: number;
}

export interface SkillEntry {
  id: string;
  name: string;
  minutesLogged: number;
  goalMin: number;
  createdAt: number;
}

export type EncryptedVaultCategory = 'note' | 'goal' | 'key' | 'journal';

export interface EncryptedVaultItem {
  id: string;
  category: EncryptedVaultCategory;
  /** Encrypted JSON payload containing { title, body } using v3 Encrypt-then-MAC. */
  ciphertext: string;
  /** SHA-256 checksum of plaintext JSON for integrity verification after decrypt. */
  checksum: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppBackupPayload {
  version: number;
  exportedAt: number;
  encrypted: boolean;
  checksum: string;
  data: {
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
  };
}
