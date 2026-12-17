import type { TimetableBlock } from '@/types/models';
import { addDaysKey, parseHHMM, todayKey } from '@/utils/time';

export interface RoutineAdherenceReport {
  weeklyRatePct: number;
  todayDone: number;
  todayTotal: number;
  streakDays: number;
  mostSkippedTitle: string | null;
  mostSkippedCount: number;
  dailyBars: { dayLabel: string; dateKey: string; done: number; total: number; pct: number }[];
}

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function addMinutesToHHMM(hhmm: string, deltaMin: number): string {
  const base = parseHHMM(hhmm);
  const clamped = Math.max(0, Math.min(23 * 60 + 59, base + deltaMin));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeRoutineAdherence(
  blocks: TimetableBlock[],
  nowDate: Date = new Date()
): RoutineAdherenceReport {
  const todayStr = todayKey(nowDate);
  const todayDow = nowDate.getDay();

  // Group blocks by day of week (0..6) in a single pass
  const byDay: TimetableBlock[][] = [[], [], [], [], [], [], []];
  for (const b of blocks) {
    if (b.day >= 0 && b.day <= 6) byDay[b.day].push(b);
  }

  let totalScheduled = 0;
  let totalDone = 0;
  const skipCounts = new Map<string, { title: string; count: number }>();
  const dailyBars: RoutineAdherenceReport['dailyBars'] = [];

  for (let offset = -6; offset <= 0; offset++) {
    const dk = addDaysKey(todayStr, offset);
    const dow = ((todayDow + offset) % 7 + 7) % 7;
    const dayBlocks = byDay[dow];
    let dayDone = 0;
    for (const b of dayBlocks) {
      if (b.completedDates?.includes(dk)) {
        dayDone += 1;
      } else if (offset < 0) {
        // Only count past days as skipped (today is still in progress)
        const key = b.title.trim().toLowerCase();
        const prev = skipCounts.get(key);
        if (prev) prev.count += 1;
        else skipCounts.set(key, { title: b.title.trim(), count: 1 });
      }
    }
    const dayTotal = dayBlocks.length;
    totalScheduled += dayTotal;
    totalDone += dayDone;
    dailyBars.push({
      dayLabel: SHORT_DAYS[dow],
      dateKey: dk,
      done: dayDone,
      total: dayTotal,
      pct: dayTotal > 0 ? Math.round((dayDone / dayTotal) * 100) : 0,
    });
  }

  let streakDays = 0;
  for (let i = dailyBars.length - 1; i >= 0; i--) {
    const bar = dailyBars[i];
    if (bar.total === 0) continue;
    if (bar.pct >= 50) {
      streakDays += 1;
    } else if (i === dailyBars.length - 1 && bar.done === 0) {
      // Today hasn't finished yet — don't break streak before day ends
      continue;
    } else {
      break;
    }
  }

  let mostSkippedTitle: string | null = null;
  let mostSkippedCount = 0;
  for (const entry of skipCounts.values()) {
    if (entry.count > mostSkippedCount) {
      mostSkippedCount = entry.count;
      mostSkippedTitle = entry.title;
    }
  }

  const todayBar = dailyBars[dailyBars.length - 1];
  return {
    weeklyRatePct: totalScheduled > 0 ? Math.round((totalDone / totalScheduled) * 100) : 0,
    todayDone: todayBar?.done ?? 0,
    todayTotal: todayBar?.total ?? 0,
    streakDays,
    mostSkippedTitle,
    mostSkippedCount,
    dailyBars,
  };
}

/**
 * Slides remaining uncompleted blocks for `day` forward by `shiftMin` minutes.
 * Skips overnight blocks (end < start, e.g. 22:00-06:00 Sleep) so wake-up stays intact.
 */
export function shiftRemainingDayBlocks(
  blocks: TimetableBlock[],
  day: number,
  shiftMin: number,
  nowMin: number,
  todayStr: string
): { nextBlocks: TimetableBlock[]; shiftedCount: number } {
  let shiftedCount = 0;
  const nextBlocks = blocks.map((b) => {
    if (b.day !== day) return b;
    if (b.completedDates?.includes(todayStr)) return b;
    const sMin = parseHHMM(b.startTime);
    const eMin = parseHHMM(b.endTime);
    // Preserve overnight sleep blocks
    if (eMin <= sMin) return b;
    // Only shift blocks that haven't finished yet
    if (eMin <= nowMin) return b;
    shiftedCount += 1;
    return {
      ...b,
      startTime: addMinutesToHHMM(b.startTime, shiftMin),
      endTime: addMinutesToHHMM(b.endTime, shiftMin),
    };
  });
  return { nextBlocks, shiftedCount };
}
