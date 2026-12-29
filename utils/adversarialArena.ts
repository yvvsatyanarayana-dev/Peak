import { getNativeSqliteDb } from '@/services/sqliteClient';
import { enqueueDbWrite } from '@/services/database';
import type { BlockEvent } from '@/types/models';

export type LureTriggerType =
  | 'clickbait_research'
  | 'social_fomo'
  | 'phantom_badge'
  | 'switch_bait';

export interface AdversaryLure {
  id: string;
  targetApp: string;
  triggerType: LureTriggerType;
  difficulty: number; // 1..5
  headline: string;
  subtext: string;
  spawnedAtMs: number;
}

export interface ArenaPolicyState {
  weights: Record<LureTriggerType, number>;
  resistCount: number;
  succumbCount: number;
  avgReactionMs: number;
  curriculumLevel: number;
  antifragileScore: number;
  memoryEvents: number;
}

export const INITIAL_ARENA_POLICY: ArenaPolicyState = {
  weights: {
    clickbait_research: 0.32,
    social_fomo: 0.28,
    phantom_badge: 0.22,
    switch_bait: 0.18,
  },
  resistCount: 0,
  succumbCount: 0,
  avgReactionMs: 0,
  curriculumLevel: 1,
  antifragileScore: 50,
  memoryEvents: 0,
};

function normalizeWeights(w: Record<LureTriggerType, number>): Record<LureTriggerType, number> {
  const keys = Object.keys(w) as LureTriggerType[];
  const clamped: Record<LureTriggerType, number> = {
    clickbait_research: Math.max(0.08, w.clickbait_research),
    social_fomo: Math.max(0.08, w.social_fomo),
    phantom_badge: Math.max(0.08, w.phantom_badge),
    switch_bait: Math.max(0.08, w.switch_bait),
  };
  const sum = keys.reduce((acc, k) => acc + clamped[k], 0);
  return {
    clickbait_research: Number((clamped.clickbait_research / sum).toFixed(3)),
    social_fomo: Number((clamped.social_fomo / sum).toFixed(3)),
    phantom_badge: Number((clamped.phantom_badge / sum).toFixed(3)),
    switch_bait: Number((clamped.switch_bait / sum).toFixed(3)),
  };
}

export function synthesizeAdversaryLure(
  policy: ArenaPolicyState,
  blockEvents: BlockEvent[],
  sessionLabel: string,
  keywords: string[]
): AdversaryLure {
  // Contextual Bandit: sample trigger type proportional to learned policy weights
  const r = Math.random();
  const entries = Object.entries(policy.weights) as [LureTriggerType, number][];
  let acc = 0;
  let chosen: LureTriggerType = 'clickbait_research';
  for (const [k, prob] of entries) {
    acc += prob;
    if (r <= acc) {
      chosen = k;
      break;
    }
  }

  // Time-of-day + recency-weighted distraction targeting from real blockEvents
  const curHour = new Date().getHours();
  const scores = new Map<string, number>();
  for (let i = 0; i < Math.min(120, blockEvents.length); i++) {
    const ev = blockEvents[i];
    const evHour = new Date(ev.timestamp).getHours();
    const hourBoost = Math.abs(evHour - curHour) <= 1 ? 2.0 : 1.0;
    const recencyBoost = 1 + (120 - i) / 120;
    scores.set(ev.itemName, (scores.get(ev.itemName) ?? 0) + hourBoost * recencyBoost);
  }
  const rankedApps = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const topApp = rankedApps[0]?.[0] ?? 'Instagram';
  const kw = keywords[0] || sessionLabel || 'deep work';
  const lvl = policy.curriculumLevel;

  const templates: Record<LureTriggerType, { headline: string; subtext: string }> = {
    clickbait_research: {
      headline:
        lvl >= 3
          ? `YouTube: "Why ${kw} fails 90% of people (3m breakdown)"`
          : `YouTube: "Quick 2-min ${kw} shortcut"`,
      subtext: `Peak AI Clickbait Vector · Targets your '${kw}' context`,
    },
    social_fomo: {
      headline:
        lvl >= 4
          ? `${topApp}: 2 people replied in your active thread`
          : `${topApp}: Trending update from someone you follow`,
      subtext: `Peak AI FOMO Vector · Timed to ${curHour}:00 vulnerability`,
    },
    phantom_badge: {
      headline: `${topApp} · 7 unread alerts waiting`,
      subtext: `Peak AI Phantom Badge · Synthetic urgency probe`,
    },
    switch_bait: {
      headline: `Quick Check: Just 30 seconds on ${topApp}?`,
      subtext: `Peak AI Switch Bait · Impulse-latency benchmark`,
    },
  };

  const t = templates[chosen];
  return {
    id: `lure_${Date.now()}`,
    targetApp: chosen === 'clickbait_research' ? 'YouTube' : topApp,
    triggerType: chosen,
    difficulty: lvl,
    headline: t.headline,
    subtext: t.subtext,
    spawnedAtMs: Date.now(),
  };
}

/**
 * Online REINFORCE policy update:
 * - If user SUCCUMBS (reward = -1 for user, +1 for Peak AI Distractor), increase weight of chosen triggerType.
 * - If user RESISTS (reward = +1 for user), decrease weight of chosen triggerType and raise Antifragile score.
 */
export function applyReinforceStep(
  policy: ArenaPolicyState,
  lure: AdversaryLure,
  resisted: boolean,
  reactionMs: number
): ArenaPolicyState {
  const lr = 0.08;
  const generatorReward = resisted ? -0.6 : 1.0;
  const nextWeights = normalizeWeights({
    ...policy.weights,
    [lure.triggerType]: policy.weights[lure.triggerType] + lr * generatorReward,
  });

  const resistCount = policy.resistCount + (resisted ? 1 : 0);
  const succumbCount = policy.succumbCount + (resisted ? 0 : 1);
  const total = Math.max(1, resistCount + succumbCount);
  const prevTotal = policy.resistCount + policy.succumbCount;
  const avgReactionMs = Math.round(
    (policy.avgReactionMs * prevTotal + reactionMs) / total
  );
  const speedBonus = resisted && reactionMs < 2500 ? 4 : 0;
  const rawScore = Math.round((resistCount / total) * 85 + Math.min(15, resistCount * 2) + speedBonus);
  const antifragileScore = Math.max(5, Math.min(100, rawScore));
  const curriculumLevel = Math.max(1, Math.min(5, 1 + Math.floor(resistCount / 3)));

  return {
    weights: nextWeights,
    resistCount,
    succumbCount,
    avgReactionMs,
    curriculumLevel,
    antifragileScore,
    memoryEvents: policy.memoryEvents + 1,
  };
}

export async function loadArenaPolicyFromSqlite(): Promise<ArenaPolicyState> {
  try {
    const db = await getNativeSqliteDb();
    if (!db) return INITIAL_ARENA_POLICY;
    const rows = await db.getAllAsync<{
      trigger_type: string;
      outcome: string;
      reaction_ms: number;
    }>(
      `SELECT trigger_type, outcome, reaction_ms FROM (SELECT trigger_type, outcome, reaction_ms, timestamp FROM arena_events ORDER BY timestamp DESC LIMIT 500) ORDER BY timestamp ASC`
    );
    if (!rows || rows.length === 0) return INITIAL_ARENA_POLICY;

    let state = { ...INITIAL_ARENA_POLICY, weights: { ...INITIAL_ARENA_POLICY.weights } };
    for (const row of rows) {
      const trig = (
        row.trigger_type in state.weights ? row.trigger_type : 'clickbait_research'
      ) as LureTriggerType;
      state = applyReinforceStep(
        state,
        {
          id: '',
          targetApp: '',
          triggerType: trig,
          difficulty: state.curriculumLevel,
          headline: '',
          subtext: '',
          spawnedAtMs: 0,
        },
        row.outcome === 'resist',
        row.reaction_ms || 2000
      );
    }
    return state;
  } catch {
    return INITIAL_ARENA_POLICY;
  }
}

export async function recordArenaExperience(
  lure: AdversaryLure,
  resisted: boolean,
  reactionMs: number
): Promise<void> {
  try {
    await enqueueDbWrite(async () => {
      const db = await getNativeSqliteDb();
      if (!db) return;
      await db.runAsync(
        `INSERT OR REPLACE INTO arena_events (id, timestamp, difficulty, target_app, trigger_type, outcome, reward, reaction_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          lure.id,
          Date.now(),
          lure.difficulty,
          lure.targetApp,
          lure.triggerType,
          resisted ? 'resist' : 'succumb',
          resisted ? 1 : -1,
          Math.max(0, Math.round(reactionMs)),
        ]
      );
      await db.runAsync(
        `DELETE FROM arena_events WHERE id NOT IN (SELECT id FROM arena_events ORDER BY timestamp DESC LIMIT 5000)`
      );
    });
  } catch {
    // non-fatal
  }
}
