import type { BlockEvent, EnergyLogRecord, SessionRecord, TimetableBlock } from '@/types/models';
import { parseHHMM } from '@/utils/time';

export interface PrimeTimeProfile {
  hourlyFlow: number[]; // 24 entries (0..100)
  peakStartHour: number;
  peakEndHour: number;
  dangerHour: number;
  hasEnoughData: boolean;
}

export function computePrimeTimeProfile(
  sessions: SessionRecord[],
  blockEvents: BlockEvent[],
  energyLogs: EnergyLogRecord[]
): PrimeTimeProfile {
  const focusByHour = new Array<number>(24).fill(0);
  const blocksByHour = new Array<number>(24).fill(0);
  const energySum = new Array<number>(24).fill(0);
  const energyCnt = new Array<number>(24).fill(0);

  for (const s of sessions) {
    if (!s.completed || s.elapsedSec < 120) continue;
    const h = new Date(s.startTime).getHours();
    focusByHour[h] += Math.round(s.elapsedSec / 60);
  }
  for (const e of blockEvents) {
    const h = new Date(e.timestamp).getHours();
    blocksByHour[h] += 1;
  }
  for (const l of energyLogs) {
    const h = new Date(l.timestamp).getHours();
    energySum[h] += l.rating;
    energyCnt[h] += 1;
  }

  const hasEnoughData = sessions.length >= 2 || blockEvents.length >= 3;
  const maxFocus = Math.max(1, ...focusByHour);
  const maxBlocks = Math.max(1, ...blocksByHour);

  const hourlyFlow = Array.from({ length: 24 }, (_, h) => {
    const focusScore = (focusByHour[h] / maxFocus) * 70;
    const energyAvg = energyCnt[h] > 0 ? (energySum[h] / energyCnt[h] / 5) * 30 : 15;
    const penalty = (blocksByHour[h] / maxBlocks) * 35;
    const base = hasEnoughData ? focusScore + energyAvg - penalty : h >= 8 && h <= 11 ? 78 : h >= 14 && h <= 17 ? 52 : 35;
    return Math.max(5, Math.min(100, Math.round(base)));
  });

  // Find best 3-hour contiguous daytime window (06:00 - 22:00)
  let bestStart = 8;
  let bestSum = -1;
  for (let h = 6; h <= 19; h++) {
    const sum = hourlyFlow[h] + hourlyFlow[h + 1] + hourlyFlow[h + 2];
    if (sum > bestSum) {
      bestSum = sum;
      bestStart = h;
    }
  }

  let dangerHour = 16;
  let worstBlocks = -1;
  for (let h = 7; h <= 23; h++) {
    if (blocksByHour[h] > worstBlocks) {
      worstBlocks = blocksByHour[h];
      dangerHour = h;
    }
  }

  return {
    hourlyFlow,
    peakStartHour: bestStart,
    peakEndHour: (bestStart + 3) % 24,
    dangerHour,
    hasEnoughData,
  };
}

export function findSuboptimalStudyBlock(
  blocks: TimetableBlock[],
  day: number,
  profile: PrimeTimeProfile
): TimetableBlock | null {
  const dayBlocks = blocks.filter((b) => b.day === day);
  for (const b of dayBlocks) {
    if (b.category !== 'study' && b.category !== 'lab') continue;
    const sH = Math.floor(parseHHMM(b.startTime) / 60);
    if (profile.hourlyFlow[sH] < 55 && profile.hourlyFlow[profile.peakStartHour] >= 65) {
      return b;
    }
  }
  return null;
}
