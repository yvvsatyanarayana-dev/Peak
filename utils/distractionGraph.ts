import { BlockEvent } from '@/types/models';

export interface DistractionNode {
  id: string;
  label: string;
  total: number;
  blocked: number;
  unlocked: number;
  deflectionPct: number;
}

export interface DistractionEdge {
  from: string;
  to: string;
  count: number;
}

export interface DistractionGraphData {
  nodes: DistractionNode[];
  edges: DistractionEdge[];
  totalEvents: number;
  deflectionRatePct: number;
  peakHourLabel: string | null;
}

const CHAIN_WINDOW_MS = 20 * 60 * 1000; // 20 minutes

export function buildDistractionGraph(events: BlockEvent[]): DistractionGraphData {
  if (!events || events.length === 0) {
    return {
      nodes: [],
      edges: [],
      totalEvents: 0,
      deflectionRatePct: 100,
      peakHourLabel: null,
    };
  }

  const nodeMap = new Map<string, DistractionNode>();
  const hourCounts = new Array<number>(24).fill(0);
  let totalBlocked = 0;

  const dt = new Date(0);
  for (const ev of events) {
    const label = (ev.itemName || 'Unknown').trim();
    const id = label.toLowerCase();
    const existing = nodeMap.get(id) ?? {
      id,
      label,
      total: 0,
      blocked: 0,
      unlocked: 0,
      deflectionPct: 0,
    };
    existing.total += 1;
    if (ev.unlocked) {
      existing.unlocked += 1;
    } else {
      existing.blocked += 1;
      totalBlocked += 1;
    }
    nodeMap.set(id, existing);

    dt.setTime(ev.timestamp);
    const h = dt.getHours();
    if (h >= 0 && h < 24) hourCounts[h] += 1;
  }

  const nodes = Array.from(nodeMap.values())
    .map((n) => ({
      ...n,
      deflectionPct: n.total > 0 ? Math.round((n.blocked / n.total) * 100) : 100,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  const topIds = new Set(nodes.map((n) => n.id));
  const topEvents = events.filter((ev) => topIds.has((ev.itemName || '').trim().toLowerCase()));
  const sortedAsc = topEvents.sort((a, b) => a.timestamp - b.timestamp);
  const edgeMap = new Map<string, DistractionEdge>();

  for (let i = 1; i < sortedAsc.length; i++) {
    const prev = sortedAsc[i - 1];
    const curr = sortedAsc[i];
    const dtDiff = curr.timestamp - prev.timestamp;
    if (dtDiff < 0 || dtDiff > CHAIN_WINDOW_MS) continue;
    const fromId = (prev.itemName || '').trim().toLowerCase();
    const toId = (curr.itemName || '').trim().toLowerCase();
    if (!fromId || !toId || fromId === toId) continue;
    const key = `${fromId}->${toId}`;
    const existing = edgeMap.get(key) ?? {
      from: prev.itemName.trim(),
      to: curr.itemName.trim(),
      count: 0,
    };
    existing.count += 1;
    edgeMap.set(key, existing);
  }

  const edges = Array.from(edgeMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  let peakHour = -1;
  let peakVal = 0;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > peakVal) {
      peakVal = hourCounts[h];
      peakHour = h;
    }
  }
  const peakHourLabel =
    peakHour >= 0
      ? `${String(peakHour).padStart(2, '0')}:00–${String((peakHour + 1) % 24).padStart(2, '0')}:00`
      : null;

  return {
    nodes,
    edges,
    totalEvents: events.length,
    deflectionRatePct: Math.round((totalBlocked / events.length) * 100),
    peakHourLabel,
  };
}
