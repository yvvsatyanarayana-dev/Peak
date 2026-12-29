import type { BlockEvent } from '@/types/models';

export interface UrgeForecast {
  /** 24-bin array (index 0 = 12 AM, 23 = 11 PM) of urge/block counts */
  hourlyCounts: number[];
  peakHour: number;
  peakHourLabel: string;
  peakHourCount: number;
  peakDayLabel: string;
  totalUrges7d: number;
  hasData: boolean;
}

export interface StreakMultiplierInfo {
  multiplier: number;
  tierLabel: string;
  nextTierDays: number | null;
  progressToNext: number; // 0..1
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatHourShort(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

/**
 * Pure real-time analytics: computes the user's 24-hour Urge Heatmap
 * and #1 Danger Hour from actual logged BlockEvent timestamps.
 */
export function computeUrgeForecast(events: BlockEvent[], nowMs: number = Date.now()): UrgeForecast {
  const hourlyCounts = new Array<number>(24).fill(0);
  const dayCounts = new Array<number>(7).fill(0);
  const sevenDaysAgo = nowMs - 7 * 86_400_000;
  let totalUrges7d = 0;

  const dt = new Date(0);
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    dt.setTime(ev.timestamp);
    hourlyCounts[dt.getHours()] += 1;
    dayCounts[dt.getDay()] += 1;
    if (ev.timestamp >= sevenDaysAgo) {
      totalUrges7d += 1;
    }
  }

  let peakHour = 0;
  let peakHourCount = 0;
  for (let h = 0; h < 24; h++) {
    if (hourlyCounts[h] > peakHourCount) {
      peakHourCount = hourlyCounts[h];
      peakHour = h;
    }
  }

  let peakDay = 0;
  let peakDayCount = 0;
  for (let d = 0; d < 7; d++) {
    if (dayCounts[d] > peakDayCount) {
      peakDayCount = dayCounts[d];
      peakDay = d;
    }
  }

  return {
    hourlyCounts,
    peakHour,
    peakHourLabel: peakHourCount > 0 ? formatHourShort(peakHour) : 'None yet',
    peakHourCount,
    peakDayLabel: peakDayCount > 0 ? DAY_NAMES[peakDay] : '—',
    totalUrges7d,
    hasData: peakHourCount > 0,
  };
}

/**
 * Dopamine Detox Streak Multipliers:
 * 0-2d -> 1.0x | 3-6d -> 1.5x | 7-13d -> 2.0x | 14+d -> 3.0x
 */
export function getStreakMultiplier(streakDays: number): StreakMultiplierInfo {
  const d = Math.max(0, Math.floor(streakDays));
  if (d >= 14) {
    return { multiplier: 3.0, tierLabel: 'APEX', nextTierDays: null, progressToNext: 1 };
  }
  if (d >= 7) {
    return {
      multiplier: 2.0,
      tierLabel: 'LOCKED IN',
      nextTierDays: 14,
      progressToNext: (d - 7) / 7,
    };
  }
  if (d >= 3) {
    return {
      multiplier: 1.5,
      tierLabel: 'MOMENTUM',
      nextTierDays: 7,
      progressToNext: (d - 3) / 4,
    };
  }
  return {
    multiplier: 1.0,
    tierLabel: 'BUILDING',
    nextTierDays: 3,
    progressToNext: d / 3,
  };
}
