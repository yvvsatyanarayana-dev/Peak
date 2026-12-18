import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export type NotificationSoundId = 'default' | 'tuturu' | 'pulse' | 'alert';

export interface NotificationSoundOption {
  id: NotificationSoundId;
  label: string;
  subtitle: string;
  channelId: string;
  soundFile: string; // 'default' or bundled filename in res/raw/
}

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

// FocusLock is 100% offline (local notifications only).
// In Expo Go (StoreClient), importing expo-notifications triggers an SDK warning about remote push.
function canUseLocalNotifications(): boolean {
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
        for (const opt of NOTIFICATION_SOUND_OPTIONS) {
          await Notifications.setNotificationChannelAsync(opt.channelId, {
            name: opt.id === 'default' ? 'Focus & Timer Alerts' : `Peak · ${opt.label}`,
            description: 'Completion alerts for Pomodoro cycles, focus sessions, and reminders.',
            importance: Notifications.AndroidImportance.MAX,
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            vibrationPattern: [0, 250, 120, 250],
            enableVibrate: true,
            showBadge: true,
            lightColor: '#FFFFFF',
            sound: opt.soundFile,
          });
        }
        channelsConfigured = true;
      }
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
  soundOverride?: NotificationSoundId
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
      },
      trigger: Platform.OS === 'android' ? { channelId: opt.channelId } : null,
    });
  } catch {
    // non-fatal
  }
}

export async function sendTestNotification(soundId: NotificationSoundId): Promise<boolean> {
  if (!canUseLocalNotifications()) return false;
  const opt = getOption(soundId);
  await sendInstantNotification(
    `Peak · ${opt.label}`,
    'Notification sound and top status-bar icon preview.',
    soundId
  );
  return true;
}

export async function scheduleCountdownNotification(
  title: string,
  body: string,
  seconds: number,
  soundOverride?: NotificationSoundId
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
  minute: number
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

export async function syncTimetableNotifications(
  blocks: {
    id: string;
    title: string;
    day: number;
    startTime: string;
    endTime: string;
    autoBlock: boolean;
    notifyStart?: boolean;
  }[]
): Promise<void> {
  if (!canUseLocalNotifications()) return;
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return;
    const Notifications = await import('expo-notifications');
    // Cancel previously scheduled timetable notifications before re-syncing
    for (const prevId of scheduledTimetableNotifIds) {
      await Notifications.cancelScheduledNotificationAsync(prevId).catch(() => {});
    }
    // Also clean up any orphaned timetable notifications from prior app sessions
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    for (const req of all) {
      if ((req.content.data as { kind?: string } | undefined)?.kind === 'timetable') {
        await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {});
      }
    }
    const nextIds: string[] = [];
    const opt = getOption();
    for (const b of blocks) {
      if (b.notifyStart === false) continue;
      const m = /^(\d{1,2}):(\d{2})$/.exec(b.startTime.trim());
      if (!m) continue;
      const hour = Math.max(0, Math.min(23, Number(m[1])));
      const minute = Math.max(0, Math.min(59, Number(m[2])));
      const suffix = b.autoBlock ? ' · App blocking ON' : '';
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: b.title,
          body: `${b.startTime}–${b.endTime}${suffix}`,
          sound: opt.soundFile,
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { kind: 'timetable', blockId: b.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: (b.day % 7) + 1,
          hour,
          minute,
          ...(Platform.OS === 'android' ? { channelId: opt.channelId } : {}),
        },
      });
      nextIds.push(id);
    }
    scheduledTimetableNotifIds = nextIds;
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
  try {
    const granted = await ensureChannelAndPermission();
    if (!granted) return;
    const Notifications = await import('expo-notifications');
    const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    for (const req of all) {
      if ((req.content.data as { kind?: string } | undefined)?.kind === 'schedule') {
        await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {});
      }
    }
    const opt = getOption();
    for (const sch of schedules) {
      if (!sch.enabled || sch.reminderMinutesBefore <= 0) continue;
      const m = /^(\d{1,2}):(\d{2})$/.exec(sch.startTime.trim());
      if (!m) continue;
      const rawMin = Number(m[1]) * 60 + Number(m[2]) - sch.reminderMinutesBefore;
      const startTotal = ((rawMin % 1440) + 1440) % 1440;
      const hour = Math.floor(startTotal / 60);
      const minute = startTotal % 60;
      for (const day of sch.days) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Starting soon: ${sch.name}`,
            body: `Focus schedule begins in ${sch.reminderMinutesBefore} min.`,
            sound: opt.soundFile,
            priority: Notifications.AndroidNotificationPriority.HIGH,
            data: { kind: 'schedule', scheduleId: sch.id },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: (day % 7) + 1,
            hour,
            minute,
            ...(Platform.OS === 'android' ? { channelId: opt.channelId } : {}),
          },
        });
      }
    }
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
    for (const req of all) {
      if ((req.content.data as { kind?: string } | undefined)?.kind === 'winddown') {
        await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {});
      }
    }
    if (!enabled) return;
    const m = /^(\d{1,2}):(\d{2})$/.exec(windDownStart.trim());
    if (!m) return;
    const hour = Math.max(0, Math.min(23, Number(m[1])));
    const minute = Math.max(0, Math.min(59, Number(m[2])));
    const opt = getOption();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Bedtime Wind-Down',
        body: 'Distracting apps are locking for the night. Time to rest.',
        sound: opt.soundFile,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: { kind: 'winddown' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: opt.channelId } : {}),
      },
    });
  } catch {
    // non-fatal
  }
}
