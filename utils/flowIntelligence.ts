import type { SessionRecord } from '@/types/models';

export interface FlowPrediction {
  recommendedMin: number;
  windowLabel: string;
  completionRatePct: number;
  comparedRatePct: number | null;
  sampleCount: number;
  summary: string;
}

export interface FatigueReport {
  level: 'FRESH' | 'STEADY' | 'TIRED' | 'BURNOUT RISK';
  score: number; // 0 (fresh) .. 100 (fatigued)
  todayFocusMin: number;
  recentCompletionPct: number;
  recommendation: string;
}

function getWindowLabel(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 22) return 'Evening';
  return 'Late Night';
}

function getWindowRange(hour: number): [number, number] {
  if (hour >= 5 && hour < 12) return [5, 12];
  if (hour >= 12 && hour < 17) return [12, 17];
  if (hour >= 17 && hour < 22) return [17, 22];
  return [22, 5];
}

function inWindow(hour: number, start: number, end: number): boolean {
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

/**
 * Adaptive local Flow Predictor (#4):
 * Zero cloud/AI — inspects your real historical completion rates per duration
 * inside the current time-of-day window and picks your optimal block length.
 */
export function predictOptimalSession(
  sessions: SessionRecord[],
  nowMs: number = Date.now()
): FlowPrediction {
  const hour = new Date(nowMs).getHours();
  const windowLabel = getWindowLabel(hour);
  const [wStart, wEnd] = getWindowRange(hour);

  const windowBuckets: { min: number; total: number; done: number }[] = [
    { min: 25, total: 0, done: 0 },
    { min: 45, total: 0, done: 0 },
    { min: 60, total: 0, done: 0 },
  ];
  const allBuckets: { min: number; total: number; done: number }[] = [
    { min: 25, total: 0, done: 0 },
    { min: 45, total: 0, done: 0 },
    { min: 60, total: 0, done: 0 },
  ];
  let windowCount = 0;

  for (const s of sessions) {
    const planned = s.plannedMinutes || Math.round(s.elapsedSec / 60);
    const idx = planned <= 30 ? 0 : planned <= 50 ? 1 : 2;
    allBuckets[idx].total += 1;
    if (s.completed) allBuckets[idx].done += 1;
    if (inWindow(new Date(s.startTime).getHours(), wStart, wEnd)) {
      windowCount += 1;
      windowBuckets[idx].total += 1;
      if (s.completed) windowBuckets[idx].done += 1;
    }
  }

  const buckets = windowCount >= 3 ? windowBuckets : allBuckets;
  const scored = buckets
    .filter((b) => b.total > 0)
    .map((b) => ({ ...b, rate: Math.round((b.done / b.total) * 100) }))
    .sort((a, b) => b.rate - a.rate || b.total - a.total);

  if (scored.length === 0) {
    const fallbackMin = hour >= 22 || hour < 6 ? 25 : 45;
    return {
      recommendedMin: fallbackMin,
      windowLabel,
      completionRatePct: 0,
      comparedRatePct: null,
      sampleCount: 0,
      summary: `Recommended ${fallbackMin}m starter block for ${windowLabel.toLowerCase()}.`,
    };
  }

  const best = scored[0];
  const alt = scored[1] ?? null;
  return {
    recommendedMin: best.min,
    windowLabel,
    completionRatePct: best.rate,
    comparedRatePct: alt ? alt.rate : null,
    sampleCount: windowCount >= 3 ? windowCount : sessions.length,
    summary: alt
      ? `In ${windowLabel.toLowerCase()}, you finish ${best.rate}% of ${best.min}m blocks vs ${alt.rate}% of ${alt.min}m.`
      : `You finish ${best.rate}% of ${best.min}m blocks in the ${windowLabel.toLowerCase()}.`,
  };
}

/**
 * Cognitive Fatigue Detector (#3):
 * Combines today's accumulated focus load with your last 10 sessions' completion drop-off.
 */
export function computeFatigueReport(
  sessions: SessionRecord[],
  nowMs: number = Date.now()
): FatigueReport {
  const startOfDay = new Date(nowMs);
  startOfDay.setHours(0, 0, 0, 0);
  const todayMs = startOfDay.getTime();

  let todayFocusSec = 0;
  for (const s of sessions) {
    if (s.startTime >= todayMs) todayFocusSec += s.elapsedSec;
  }
  const todayFocusMin = Math.round(todayFocusSec / 60);

  const recent = sessions.slice(0, 10);
  const recentDone = recent.filter((s) => s.completed).length;
  const recentCompletionPct = recent.length > 0 ? Math.round((recentDone / recent.length) * 100) : 100;

  // Higher daily load + lower completion rate = higher fatigue score
  const loadScore = Math.min(60, (todayFocusMin / 240) * 60);
  const dropScore = recent.length >= 3 ? Math.round(((100 - recentCompletionPct) / 100) * 40) : 0;
  const score = Math.round(Math.min(100, loadScore + dropScore));

  if (score >= 72) {
    return {
      level: 'BURNOUT RISK',
      score,
      todayFocusMin,
      recentCompletionPct,
      recommendation: 'Take a 10-minute walk or eyes-off reset before another focus block.',
    };
  }
  if (score >= 48) {
    return {
      level: 'TIRED',
      score,
      todayFocusMin,
      recentCompletionPct,
      recommendation: 'Switch to shorter 25m blocks and take a 7-minute break after this one.',
    };
  }
  if (score >= 24) {
    return {
      level: 'STEADY',
      score,
      todayFocusMin,
      recentCompletionPct,
      recommendation: 'Good pacing. Stay hydrated and keep 5-minute breaks between cycles.',
    };
  }
  return {
    level: 'FRESH',
    score,
    todayFocusMin,
    recentCompletionPct,
    recommendation: 'Your mind is sharp — ideal window for your hardest task.',
  };
}
