import { getNativeSqliteDb } from '@/services/sqliteClient';
import { enqueueDbWrite } from '@/services/database';
import type { BlockEvent, EnergyLogRecord, SessionRecord } from '@/types/models';
import { todayKey } from '@/utils/time';

export type HoloEventKind = 'flow' | 'urge' | 'block' | 'breakthrough';

export interface HolographicFrame {
  tNorm: number;
  timestampMs: number;
  flowDepth: number;
  entropy: number;
  hrBpm: number;
  tiltX: number;
  tiltY: number;
  eventKind: HoloEventKind;
  label: string;
}

export interface CounterfactualBranch {
  hasTrigger: boolean;
  resistedTrigger: string;
  resistedAtLabel: string;
  resistedTNorm: number;
  gainMin: number;
  projectedScore: number;
}

export interface HolographicSessionArchive {
  id: string;
  sessionId: string;
  date: string;
  label: string;
  durationSec: number;
  flowScore: number;
  triggerType: string;
  compressedSizeBytes: number;
  frames: HolographicFrame[];
  counterfactual: CounterfactualBranch;
}

const FRAME_COUNT = 24;

function fmtTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function buildHolographicReplay(
  session: SessionRecord,
  blockEvents: BlockEvent[],
  energyLogs: EnergyLogRecord[]
): HolographicSessionArchive {
  const startMs = session.startTime;
  const durSec = Math.max(60, session.elapsedSec || session.plannedMinutes * 60 || 1500);
  const endMs = session.endTime || startMs + durSec * 1000;
  const spanMs = Math.max(60_000, endMs - startMs);
  const dateStr = todayKey(new Date(startMs));

  // Find real block/urge events during or within 30m of this session
  const sessionEvents = blockEvents
    .filter((e) => e.timestamp >= startMs - 300_000 && e.timestamp <= endMs + 300_000)
    .sort((a, b) => a.timestamp - b.timestamp);

  // Use latest energy log for biometric baseline
  const latestEnergy =
    energyLogs.find((e) => e.sessionId === session.id || todayKey(new Date(e.timestamp)) === dateStr) ??
    energyLogs[0];
  const baseHr = latestEnergy ? Math.round(62 + (5 - latestEnergy.rating) * 5) : 68;

  const frames: HolographicFrame[] = [];
  let sumFlow = 0;
  let primaryTrigger = 'none';
  let triggerTNorm = -1;
  let triggerLabel = '';

  for (let i = 0; i < FRAME_COUNT; i++) {
    const tNorm = i / (FRAME_COUNT - 1);
    const ts = Math.round(startMs + tNorm * spanMs);
    const bucketHalf = spanMs / (FRAME_COUNT * 1.6);

    const hit = sessionEvents.find((e) => Math.abs(e.timestamp - ts) <= bucketHalf);
    let eventKind: HoloEventKind = 'flow';
    let label = session.label || 'Deep Focus';
    let entropy = 0.08 + Math.sin(tNorm * Math.PI * 3) * 0.04;
    let flowDepth = Math.min(1, 0.35 + tNorm * 0.62);

    if (hit) {
      eventKind = hit.unlocked ? 'urge' : 'block';
      label = `${hit.itemName} ${hit.unlocked ? 'bypass' : 'blocked'}`;
      entropy = hit.unlocked ? 0.85 : 0.62;
      flowDepth = Math.max(0.18, flowDepth - (hit.unlocked ? 0.45 : 0.25));
      if (triggerTNorm < 0) {
        triggerTNorm = tNorm;
        triggerLabel = `${fmtTime(hit.timestamp)} · ${hit.itemName}`;
        primaryTrigger = hit.itemName;
      }
    } else if (!session.completed && i >= FRAME_COUNT - 3) {
      eventKind = 'urge';
      label = 'Session ended early';
      entropy = 0.72;
      flowDepth = Math.max(0.2, flowDepth - 0.35);
      if (triggerTNorm < 0) {
        triggerTNorm = tNorm;
        triggerLabel = `${fmtTime(ts)} · Early exit`;
        primaryTrigger = 'early_exit';
      }
    } else if (tNorm >= 0.7 && session.completed) {
      eventKind = 'breakthrough';
      label = 'Peak flow lock-in';
      entropy = 0.04;
      flowDepth = Math.min(1, flowDepth + 0.12);
    }

    const hrBpm = Math.round(baseHr + entropy * 18 - flowDepth * 6);
    const tiltX = Number((Math.sin(tNorm * Math.PI * 2.5) * (0.2 + entropy * 0.5)).toFixed(2));
    const tiltY = Number((Math.cos(tNorm * Math.PI * 2) * (0.15 + entropy * 0.4)).toFixed(2));

    sumFlow += flowDepth;
    frames.push({
      tNorm,
      timestampMs: ts,
      flowDepth: Number(flowDepth.toFixed(2)),
      entropy: Number(Math.max(0, Math.min(1, entropy)).toFixed(2)),
      hrBpm,
      tiltX,
      tiltY,
      eventKind,
      label,
    });
  }

  const flowScore = Math.round((sumFlow / FRAME_COUNT) * 100);
  const hasTrigger = triggerTNorm >= 0;
  const gainMin = hasTrigger ? Math.max(6, Math.round((durSec / 60) * 0.25)) : 0;
  const projectedScore = hasTrigger ? Math.min(99, flowScore + 14) : flowScore;

  const compressedJson = JSON.stringify(
    frames.map((f) => [
      Math.round(f.tNorm * 100),
      Math.round(f.flowDepth * 100),
      Math.round(f.entropy * 100),
      f.hrBpm,
      f.eventKind[0],
    ])
  );

  return {
    id: `holo_${session.id}`,
    sessionId: session.id,
    date: dateStr,
    label: session.label || 'Deep Focus',
    durationSec: durSec,
    flowScore,
    triggerType: primaryTrigger,
    compressedSizeBytes: compressedJson.length,
    frames,
    counterfactual: {
      hasTrigger,
      resistedTrigger: hasTrigger ? triggerLabel : 'Zero urges detected',
      resistedAtLabel: hasTrigger ? triggerLabel.split(' · ')[0] : '--:--',
      resistedTNorm: hasTrigger ? triggerTNorm : 0.5,
      gainMin,
      projectedScore,
    },
  };
}

export async function saveHolographicArchive(archive: HolographicSessionArchive): Promise<void> {
  try {
    const blob = JSON.stringify(archive.frames);
    const meta = JSON.stringify({
      sessionId: archive.sessionId,
      label: archive.label,
      durationSec: archive.durationSec,
      counterfactual: archive.counterfactual,
      compressedSizeBytes: archive.compressedSizeBytes,
    });
    await enqueueDbWrite(async () => {
      const db = await getNativeSqliteDb();
      if (!db) return;
      await db.runAsync(
        `INSERT OR REPLACE INTO holographic_sessions (id, date, flow_score, trigger_type, compressed_blob, metadata_json) VALUES (?, ?, ?, ?, ?, ?)`,
        [archive.id, archive.date, archive.flowScore, archive.triggerType, blob, meta]
      );
    });
  } catch {
    // non-fatal
  }
}
