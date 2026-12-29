import type { BlockEvent, SessionRecord } from '@/types/models';

export interface RelapseForecast {
  riskPct: number; // 0..100 for current/upcoming hour
  dangerHour: number; // 0..23
  dangerHourLabel: string;
  topTriggerApp: string;
  minutesUntilDanger: number; // 0 if currently in danger hour
  shouldPreArmNow: boolean; // true if <= 5 mins before high-risk (>= 65%) hour
}

function fmtHour(h: number): string {
  const hh = h % 24;
  const suffix = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:00 ${suffix}`;
}

export function computeRelapseForecast(
  blockEvents: BlockEvent[],
  sessions: SessionRecord[],
  nowMs: number
): RelapseForecast {
  const cutoff = nowMs - 14 * 24 * 60 * 60 * 1000;
  const recentEvents = blockEvents;
  const hourCounts = new Array<number>(24).fill(0);
  const hourApps: Record<number, Record<string, number>> = {};

  for (const e of recentEvents) {
    if (e.timestamp < cutoff) continue;
    const h = new Date(e.timestamp).getHours();
    hourCounts[h] += e.unlocked ? 2 : 1;
    if (!hourApps[h]) hourApps[h] = {};
    hourApps[h][e.itemName] = (hourApps[h][e.itemName] ?? 0) + 1;
  }

  // Discount hours where user consistently completes focus sessions
  for (const s of sessions) {
    if (s.startTime < cutoff || !s.completed) continue;
    const h = new Date(s.startTime).getHours();
    hourCounts[h] = Math.max(0, hourCounts[h] - 0.5);
  }

  const dt = new Date(nowMs);
  const curH = dt.getHours();
  const curM = dt.getMinutes();
  const nextH = (curH + 1) % 24;

  let dangerHour = curH;
  let maxScore = -1;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > maxScore) {
      maxScore = hourCounts[h];
      dangerHour = h;
    }
  }

  const maxObserved = Math.max(3, maxScore);
  const curRisk = Math.min(98, Math.round((hourCounts[curH] / maxObserved) * 100));
  const nextRisk = Math.min(98, Math.round((hourCounts[nextH] / maxObserved) * 100));
  const riskPct = Math.max(curRisk, curM >= 45 ? nextRisk : curRisk);

  const appCounts = hourApps[dangerHour] ?? {};
  let topTriggerApp = 'Social / Video';
  let topTriggerCount = 0;
  for (const name in appCounts) {
    if (appCounts[name] > topTriggerCount) {
      topTriggerCount = appCounts[name];
      topTriggerApp = name;
    }
  }

  const minutesUntilDanger =
    dangerHour === curH
      ? 0
      : ((dangerHour - curH + 24) % 24) * 60 - curM;

  const shouldPreArmNow =
    maxScore >= 2 &&
    nextH === dangerHour &&
    curM >= 55 &&
    nextRisk >= 65;

  return {
    riskPct,
    dangerHour,
    dangerHourLabel: fmtHour(dangerHour),
    topTriggerApp,
    minutesUntilDanger,
    shouldPreArmNow,
  };
}
