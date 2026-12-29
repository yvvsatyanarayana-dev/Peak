import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { format12h } from '@/utils/time';

export type NotificationSoundId = 'default' | 'tuturu' | 'pulse' | 'alert';

export type NotificationRoute = '/(tabs)' | '/(tabs)/block' | '/(tabs)/focus' | '/(tabs)/rules' | '/planner';

export interface NotificationSoundOption {
  id: NotificationSoundId;
  label: string;
  subtitle: string;
  channelId: string;
  soundFile: string; // 'default' or bundled filename in res/raw/
}

export const TIMETABLE_CHANNEL_ID = 'peak-timetable-reminders';
export const SHIELD_CHANNEL_ID = 'peak-shield-live';

/**
 * Each custom sound gets its own Android 8+ NotificationChannel because Android
 * locks a channel's sound once created. Changing selection switches channels live.
 */
export const NOTIFICATION_SOUND_OPTIONS: NotificationSoundOption[] = [
  {
    id: 'default',
    label: 'System Default',
    subtitle: 'Your phone’s standard notification tone',
    channelId: 'peak-focus-alerts',
    soundFile: 'default',
  },
  {
    id: 'tuturu',
    label: 'Tuturu Chime',
    subtitle: 'Bright, friendly completion chime',
    channelId: 'peak-sound-tuturu-v2',
    soundFile: 'peak_chime_tuturu.mp3',
  },
  {
    id: 'pulse',
    label: 'Deep Pulse',
    subtitle: 'Calm, rhythmic focus-end pulse',
    channelId: 'peak-sound-pulse-v2',
    soundFile: 'peak_chime_pulse.mp3',
  },
  {
    id: 'alert',
    label: 'Summit Alert',
    subtitle: 'Bold trumpet alert so you never miss it',
    channelId: 'peak-sound-alert-v2',
    soundFile: 'peak_chime_alert.mp3',
  },
];

let activeSoundId: NotificationSoundId = 'default';
let readyPromise: Promise<boolean> | null = null;
let channelsConfigured = false;

function getOption(id?: NotificationSoundId): NotificationSoundOption {
  const target = id ?? activeSoundId;
  return NOTIFICATION_SOUND_OPTIONS.find((o) => o.id === target) ?? NOTIFICATION_SOUND_OPTIONS[0];
}

export function setActiveNotificationSound(id: NotificationSoundId): void {
  activeSoundId = id;
}

function fmtTime12h(hhmm: string): string {
  return format12h(hhmm);
}

// Peak is 100% offline (local notifications only).
// In Expo Go (StoreClient), importing expo-notifications triggers an SDK warning about remote push.
export function canUseLocalNotifications(): boolean {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return false;
  }
  return true;
}

export async function configureNotifications(): Promise<boolean> {
  if (!canUseLocalNotifications()) return false;
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    try {
      const Notifications = await import('expo-notifications');
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      if (Platform.OS === 'android') {
        // Delete legacy v1 channels (Android 8+ locks a channel's sound forever once created)
        for (const legacyId of ['peak-sound-tuturu', 'peak-sound-pulse', 'peak-sound-alert']) {
          try {
            await Notifications.deleteNotificationChannelAsync(legacyId);
          } catch {
            // ignore if absent
          }
        }
        await Promise.all([
          ...NOTIFICATION_SOUND_OPTIONS.map((opt) =>
            Notifications.setNotificationChannelAsync(opt.channelId, {
              name: opt.id === 'default' ? 'Focus & Timer Alerts' : `Peak · ${opt.label}`,
              description: 'Completion alerts for Pomodoro cycles, focus sessions, and countdowns.',
              importance: Notifications.AndroidImportance.MAX,
              lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
              vibrationPattern: [0, 220, 110, 220],
              enableVibrate: true,
              showBadge: true,
              lightColor: '#FFFFFF',
              sound: opt.soundFile,
            })
          ),
          Notifications.setNotificationChannelAsync(TIMETABLE_CHANNEL_ID, {
            name: 'Timetable & Schedule Reminders',
            description: 'Class starts, prep reminders, and scheduled focus blocks.',
            importance: Notifications.AndroidImportance.HIGH,
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            vibrationPattern: [0, 160, 90, 160],
            enableVibrate: true,
            showBadge: true,
            lightColor: '#10B981',
            sound: 'default',
          }),
          Notifications.setNotificationChannelAsync(SHIELD_CHANNEL_ID, {
            name: 'Shield & Curfew Status',
            description: 'Bedtime Wind-Down, Night Curfew, and Quick Block shield alerts.',
            importance: Notifications.AndroidImportance.DEFAULT,
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            enableVibrate: true,
            showBadge: false,
            lightColor: '#EF4444',
            sound: 'default',
          }),
        ]);
        channelsConfigured = true;
      }
      await Promise.all([
        Notifications.setNotificationCategoryAsync('peak-timetable', [
          {
            identifier: 'open_timetable',
            buttonTitle: 'View Timetable',
            options: { opensAppToForeground: true },
          },
          {
            identifier: 'start_focus_25',
            buttonTitle: 'Start 25m Focus',
            options: { opensAppToForeground: true },
          },
        ]),
        Notifications.setNotificationCategoryAsync('peak-focus', [
          {
            identifier: 'open_focus',
            buttonTitle: 'Open Timer',
            options: { opensAppToForeground: true },
          },
          {
            identifier: 'extend_focus_5',
            buttonTitle: '+5m Extend',
            options: { opensAppToForeground: true },
          },
        ]),
      ]).catch(() => {});
      const perms = await Notifications.getPermissionsAsync();
      if (perms.status !== 'granted') {
        const req = await Notifications.requestPermissionsAsync();
        return req.status === 'granted';
      }
      return true;
    } catch {
      readyPromise = null;
      return false;
    }
  })();
  return readyPromise;
}

async function ensureChannelAndPermission(): Promise<boolean> {
  if (!canUseLocalNotifications()) return false;
  const Notifications = await import('expo-notifications');
  if ((Platform.OS === 'android' && !channelsConfigured) || !readyPromise) {
    await configureNotifications();
  }
  const perms = await Notifications.getPermissionsAsync();
  if (perms.status === 'granted') return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.status === 'granted';
}

export async function sendInstantNotification(
  title: string,
  body: string,
  soundOverride?: NotificationSoundId,
  route: NotificationRoute = '/(tabs)/focus'
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return;
    const Notifications = await import('expo-notifications');
    const opt = getOption(soundOverride);
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.MAX,
        color: '#10B981',
        data: { kind: 'instant', route },
      },
      trigger: Platform.OS === 'android' ? { channelId: opt.channelId } : null,
    });
  } catch {
    // non-fatal
  }
}

let liveFocusNotifId: string | null = null;
let liveFocusSeq = 0;

export async function showLiveFocusNotification(label: string, endAtMs: number): Promise<void> {
  if (!canUseLocalNotifications()) return;
  const seq = ++liveFocusSeq;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted || seq !== liveFocusSeq) return;
    const Notifications = await import('expo-notifications');
    if (liveFocusNotifId) {
      await Notifications.dismissNotificationAsync(liveFocusNotifId).catch(() => {});
      liveFocusNotifId = null;
    }
    if (seq !== liveFocusSeq) return;
    const dt = new Date(endAtMs);
    const h24 = dt.getHours();
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const endsStr = `${h24 % 12 || 12}:${mm} ${h24 >= 12 ? 'PM' : 'AM'}`;
    const scheduledId = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Focus Live · ${label}`,
        body: `Locked until ${endsStr} · Stay in flow.`,
        sticky: true,
        autoDismiss: false,
        priority: Notifications.AndroidNotificationPriority.DEFAULT,
        categoryIdentifier: 'peak-focus',
        color: '#10B981',
        data: { kind: 'live_focus', route: '/(tabs)/focus' },
      },
      trigger: Platform.OS === 'android' ? { channelId: SHIELD_CHANNEL_ID } : null,
    });
    if (seq !== liveFocusSeq) {
      await Notifications.dismissNotificationAsync(scheduledId).catch(() => {});
      return;
    }
    liveFocusNotifId = scheduledId;
  } catch {
    // non-fatal
  }
}

export async function dismissLiveFocusNotification(): Promise<void> {
  liveFocusSeq += 1;
  if (!canUseLocalNotifications() || !liveFocusNotifId) return;
  try {
    const id = liveFocusNotifId;
    liveFocusNotifId = null;
    const Notifications = await import('expo-notifications');
    await Notifications.dismissNotificationAsync(id).catch(() => {});
  } catch {
    // non-fatal
  }
}

export async function sendTestNotification(soundId: NotificationSoundId): Promise<boolean> {
  if (!canUseLocalNotifications()) return false;
  const opt = getOption(soundId);
  await sendInstantNotification(
    `Peak · ${opt.label}`,
    'Notification sound, channel priority, and status-bar preview.',
    soundId,
    '/(tabs)'
  );
  return true;
}

export async function scheduleCountdownNotification(
  title: string,
  body: string,
  seconds: number,
  soundOverride?: NotificationSoundId,
  route: NotificationRoute = '/(tabs)/focus'
): Promise<string | null> {
  if (!canUseLocalNotifications() || seconds < 2) return null;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return null;
    const Notifications = await import('expo-notifications');
    const opt = getOption(soundOverride);
    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.MAX,
        color: '#10B981',
        data: { kind: 'countdown', route },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(seconds)),
        repeats: false,
        ...(Platform.OS === 'android' ? { channelId: opt.channelId } : {}),
      },
    });
  } catch {
    return null;
  }
}

export async function scheduleWeeklyReminderNotification(
  title: string,
  body: string,
  weekday: number, // 1=Sun..7=Sat (expo-notifications)
  hour: number,
  minute: number,
  route: NotificationRoute = '/planner'
): Promise<string | null> {
  if (!canUseLocalNotifications()) return null;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return null;
    const Notifications = await import('expo-notifications');
    const opt = getOption();
    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: { kind: 'weekly', route },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: opt.channelId } : {}),
      },
    });
  } catch {
    return null;
  }
}

export async function cancelScheduledNotification(id: string | null | undefined): Promise<void> {
  if (!id || !canUseLocalNotifications()) return;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // non-fatal
  }
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  if (!canUseLocalNotifications()) return;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // non-fatal
  }
}

let scheduledTimetableNotifIds: string[] = [];

let timetableSyncSeq = 0;
let scheduleSyncSeq = 0;

export async function syncTimetableNotifications(
  blocks: {
    id: string;
    title: string;
    day: number;
    startTime: string;
    endTime: string;
    autoBlock: boolean;
    notifyStart?: boolean | null;
    prepMinutes?: number | null;
    location?: string | null;
  }[]
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  const seq = ++timetableSyncSeq;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted || seq !== timetableSyncSeq) return;
    const Notifications = await import('expo-notifications');
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    if (seq !== timetableSyncSeq) return;
    const toCancel = new Set<string>(scheduledTimetableNotifIds);
    for (const req of all) {
      const kind = (req.content.data as { kind?: string } | undefined)?.kind;
      if (kind === 'timetable' || kind === 'timetable_prep') {
        toCancel.add(req.identifier);
      }
    }
    await Promise.all(
      Array.from(toCancel).map((id) =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
      )
    );

    const opt = getOption();
    const channelId = Platform.OS === 'android' ? (activeSoundId === 'default' ? TIMETABLE_CHANNEL_ID : opt.channelId) : undefined;
    const scheduleJobs: Promise<string>[] = [];

    for (const b of blocks) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(b.startTime.trim());
      if (!m) continue;
      const hour = Math.max(0, Math.min(23, Number(m[1])));
      const minute = Math.max(0, Math.min(59, Number(m[2])));
      const niceRange = `${fmtTime12h(b.startTime)} – ${fmtTime12h(b.endTime)}`;
      const locSuffix = b.location ? ` · ${b.location}` : '';

      if (b.notifyStart !== false) {
        const suffix = b.autoBlock ? ' · App Shield ON' : '';
        scheduleJobs.push(
          Notifications.scheduleNotificationAsync({
            content: {
              title: b.title,
              body: `${niceRange}${suffix}${locSuffix}`,
              sound: opt.soundFile,
              priority: Notifications.AndroidNotificationPriority.MAX,
              categoryIdentifier: 'peak-timetable',
              color: b.autoBlock ? '#10B981' : '#3B82F6',
              data: { kind: 'timetable', blockId: b.id, route: '/planner' },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: (b.day % 7) + 1,
              hour,
              minute,
              ...(channelId ? { channelId } : {}),
            },
          })
        );
      }

      if (b.prepMinutes && b.prepMinutes > 0) {
        const rawStartMin = hour * 60 + minute - b.prepMinutes;
        const dayShift = rawStartMin < 0 ? -1 : 0;
        const prepMinOfDay = ((rawStartMin % 1440) + 1440) % 1440;
        const prepDay = ((b.day + dayShift) % 7 + 7) % 7;
        scheduleJobs.push(
          Notifications.scheduleNotificationAsync({
            content: {
              title: `Up Next in ${b.prepMinutes}m · ${b.title}`,
              body: `Starts at ${fmtTime12h(b.startTime)}${locSuffix}`,
              sound: opt.soundFile,
              priority: Notifications.AndroidNotificationPriority.HIGH,
              categoryIdentifier: 'peak-timetable',
              color: '#F59E0B',
              data: { kind: 'timetable_prep', blockId: b.id, route: '/planner' },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: (prepDay % 7) + 1,
              hour: Math.floor(prepMinOfDay / 60),
              minute: prepMinOfDay % 60,
              ...(channelId ? { channelId } : {}),
            },
          })
        );
      }
    }

    scheduledTimetableNotifIds = await Promise.all(scheduleJobs);
  } catch {
    // non-fatal
  }
}

export async function syncScheduleNotifications(
  schedules: {
    id: string;
    name: string;
    days: number[];
    startTime: string;
    reminderMinutesBefore: number;
    enabled: boolean;
  }[]
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  const seq = ++scheduleSyncSeq;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted || seq !== scheduleSyncSeq) return;
    const Notifications = await import('expo-notifications');
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    if (seq !== scheduleSyncSeq) return;
    await Promise.all(
      all
        .filter((req) => (req.content.data as { kind?: string } | undefined)?.kind === 'schedule')
        .map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {}))
    );

    const opt = getOption();
    const channelId = Platform.OS === 'android' ? (activeSoundId === 'default' ? TIMETABLE_CHANNEL_ID : opt.channelId) : undefined;
    const jobs: Promise<string>[] = [];

    for (const sch of schedules) {
      if (!sch.enabled || sch.reminderMinutesBefore <= 0) continue;
      const m = /^(\d{1,2}):(\d{2})$/.exec(sch.startTime.trim());
      if (!m) continue;
      const rawMin = Number(m[1]) * 60 + Number(m[2]) - sch.reminderMinutesBefore;
      const dayShift = rawMin < 0 ? -1 : 0;
      const startTotal = ((rawMin % 1440) + 1440) % 1440;
      const hour = Math.floor(startTotal / 60);
      const minute = startTotal % 60;
      for (const day of sch.days) {
        const adjDay = ((day + dayShift) % 7 + 7) % 7;
        jobs.push(
          Notifications.scheduleNotificationAsync({
            content: {
              title: `Starting soon · ${sch.name}`,
              body: `Focus schedule begins at ${fmtTime12h(sch.startTime)} (in ${sch.reminderMinutesBefore}m).`,
              sound: opt.soundFile,
              priority: Notifications.AndroidNotificationPriority.HIGH,
              color: '#10B981',
              data: { kind: 'schedule', scheduleId: sch.id, route: '/(tabs)/rules' },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: (adjDay % 7) + 1,
              hour,
              minute,
              ...(channelId ? { channelId } : {}),
            },
          })
        );
      }
    }
    await Promise.all(jobs);
  } catch {
    // non-fatal
  }
}

export async function syncWindDownNotification(
  enabled: boolean,
  windDownStart: string
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return;
    const Notifications = await import('expo-notifications');
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(
      all
        .filter((req) => (req.content.data as { kind?: string } | undefined)?.kind === 'winddown')
        .map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {}))
    );
    if (!enabled) return;
    const m = /^(\d{1,2}):(\d{2})$/.exec(windDownStart.trim());
    if (!m) return;
    const hour = Math.max(0, Math.min(23, Number(m[1])));
    const minute = Math.max(0, Math.min(59, Number(m[2])));
    const opt = getOption();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Bedtime Wind-Down Active',
        body: `Distracting apps are locking for the night (${fmtTime12h(windDownStart)}).`,
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        color: '#6366F1',
        data: { kind: 'winddown', route: '/(tabs)/block' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: SHIELD_CHANNEL_ID } : {}),
      },
    });
  } catch {
    // non-fatal
  }
}

export async function syncNightCurfewNotification(
  enabled: boolean,
  curfewStart: string,
  curfewEnd: string
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return;
    const Notifications = await import('expo-notifications');
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(
      all
        .filter((req) => (req.content.data as { kind?: string } | undefined)?.kind === 'curfew')
        .map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {}))
    );
    if (!enabled) return;
    const m = /^(\d{1,2}):(\d{2})$/.exec(curfewStart.trim());
    if (!m) return;
    const hour = Math.max(0, Math.min(23, Number(m[1])));
    const minute = Math.max(0, Math.min(59, Number(m[2])));
    const opt = getOption();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Night Curfew Locked In',
        body: `Hard blackout active ${fmtTime12h(curfewStart)} – ${fmtTime12h(curfewEnd)}.`,
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        color: '#EF4444',
        data: { kind: 'curfew', route: '/(tabs)/block' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: SHIELD_CHANNEL_ID } : {}),
      },
    });
  } catch {
    // non-fatal
  }
}
