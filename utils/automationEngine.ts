import {
  AutomationCondition,
  AutomationRule,
  AutomationRuleActions,
  AutomationRulePriority,
  AutomationSoundPreset,
  AutomationTriggerType,
} from '@/types/models';

export interface AutomationEvalContext {
  nowDate: Date;
  isCharging: boolean;
  batteryLevel: number | null; // 0..1
  wifiSsid: string | null;
  gps?: { latitude: number; longitude: number } | null;
}

export function getRuleConditions(rule: AutomationRule): AutomationCondition[] {
  if (rule.conditions && rule.conditions.length > 0) {
    return rule.conditions;
  }
  return [
    {
      type: rule.triggerType,
      value: rule.triggerValue,
      latitude: rule.latitude,
      longitude: rule.longitude,
      radiusMeters: rule.radiusMeters,
    },
  ];
}

export function getRuleActions(rule: AutomationRule): AutomationRuleActions {
  if (rule.actions) {
    return {
      profileId: rule.actions.profileId || rule.profileId,
      startLockdownMinutes: rule.actions.startLockdownMinutes ?? null,
      enableDnd: !!rule.actions.enableDnd,
      soundPreset: rule.actions.soundPreset ?? null,
    };
  }
  return {
    profileId: rule.profileId,
    startLockdownMinutes: null,
    enableDnd: false,
    soundPreset: null,
  };
}

export function getRulePriorityWeight(priority?: AutomationRulePriority): number {
  if (priority === 'high') return 3;
  if (priority === 'low') return 1;
  return 2;
}

export function sortRulesByPriority(rules: AutomationRule[]): AutomationRule[] {
  return [...rules].sort((a, b) => {
    const pw = getRulePriorityWeight(b.priority) - getRulePriorityWeight(a.priority);
    if (pw !== 0) return pw;
    return b.createdAt - a.createdAt;
  });
}

export function ruleRequiresLocation(rule: AutomationRule): boolean {
  return getRuleConditions(rule).some(
    (c) => c.type === 'location' && c.latitude != null && c.longitude != null
  );
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isTimeWithinWindow(startHHMM: string, endHHMM: string, nowDate: Date): boolean {
  const parse = (str: string) => {
    const [h, m] = str.split(':').map((n) => parseInt(n, 10));
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };
  const start = parse(startHHMM);
  const end = parse(endHHMM);
  if (start === null || end === null) return false;
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (start <= end) return cur >= start && cur <= end;
  // Overnight window (e.g. 22:00-07:00)
  return cur >= start || cur <= end;
}

export function evaluateCondition(
  cond: AutomationCondition,
  ctx: AutomationEvalContext
): boolean {
  switch (cond.type) {
    case 'charging':
      return ctx.isCharging;
    case 'battery': {
      if (ctx.batteryLevel === null) return false;
      const pct = Math.round(ctx.batteryLevel * 100);
      const threshold = parseInt(cond.value.replace(/[^0-9]/g, ''), 10);
      return !Number.isNaN(threshold) && threshold > 0 && pct <= threshold;
    }
    case 'time': {
      if (!cond.value.includes('-')) return false;
      const [start, end] = cond.value.split('-').map((v) => v.trim());
      return start && end ? isTimeWithinWindow(start, end, ctx.nowDate) : false;
    }
    case 'wifi': {
      const target = cond.value.trim().toLowerCase();
      if (!target || !ctx.wifiSsid) return false;
      return ctx.wifiSsid.trim().toLowerCase() === target;
    }
    case 'location': {
      if (!ctx.gps || cond.latitude == null || cond.longitude == null) return false;
      const radius = cond.radiusMeters && cond.radiusMeters > 0 ? cond.radiusMeters : 200;
      return haversineMeters(ctx.gps.latitude, ctx.gps.longitude, cond.latitude, cond.longitude) <= radius;
    }
    default:
      return false;
  }
}

export function evaluateRuleConditions(
  rule: AutomationRule,
  ctx: AutomationEvalContext
): boolean {
  const conditions = getRuleConditions(rule);
  if (conditions.length === 0) return false;
  return conditions.every((cond) => evaluateCondition(cond, ctx));
}

export function formatTriggerType(type: AutomationTriggerType): string {
  switch (type) {
    case 'charging':
      return 'Charging';
    case 'battery':
      return 'Battery';
    case 'wifi':
      return 'Wi-Fi';
    case 'time':
      return 'Time';
    case 'location':
      return 'GPS';
  }
}

export function formatConditionShort(cond: AutomationCondition): string {
  switch (cond.type) {
    case 'charging':
      return 'CHARGING';
    case 'battery': {
      const num = cond.value.replace(/[^0-9]/g, '');
      return num ? `BAT ≤ ${num}%` : `BAT ${cond.value}`;
    }
    case 'wifi':
      return `WI-FI "${cond.value.trim()}"`;
    case 'time':
      return `TIME ${cond.value.trim()}`;
    case 'location':
      return `GPS ${cond.radiusMeters ?? 200}m`;
  }
}

export function formatSoundPresetShort(preset: AutomationSoundPreset): string {
  switch (preset) {
    case 'lofi':
      return 'Lo-Fi';
    case 'piano':
      return 'Piano';
    case 'pad':
      return 'Warm Pad';
    case 'acoustic':
      return 'Guitar';
    case 'ambient':
      return 'Sunset';
  }
}

export function formatRuleSummary(
  rule: AutomationRule,
  getProfileName: (profileId: string) => string
): { ifText: string; thenText: string } {
  const conds = getRuleConditions(rule);
  const actions = getRuleActions(rule);

  const ifText = conds.map(formatConditionShort).join(' AND ');
  const parts: string[] = [getProfileName(actions.profileId)];
  if (actions.startLockdownMinutes && actions.startLockdownMinutes > 0) {
    parts.push(`Lock ${actions.startLockdownMinutes}m`);
  }
  if (actions.enableDnd) {
    parts.push('Auto-DND');
  }
  if (actions.soundPreset) {
    parts.push(formatSoundPresetShort(actions.soundPreset));
  }
  return { ifText, thenText: parts.join(' + ') };
}
