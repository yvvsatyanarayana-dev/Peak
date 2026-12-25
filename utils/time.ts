let _cachedTodayKey = '';
let _cachedTodayMidnightMs = 0;

export function todayKey(date?: Date): string {
  if (!date) {
    const nowMs = Date.now();
    if (_cachedTodayKey && nowMs < _cachedTodayMidnightMs) {
      return _cachedTodayKey;
    }
    const now = new Date(nowMs);
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    _cachedTodayKey = `${y}-${m}-${d}`;
    _cachedTodayMidnightMs = new Date(y, now.getMonth(), now.getDate() + 1).getTime();
    return _cachedTodayKey;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateKeyFromMs(ms: number): string {
  return todayKey(new Date(ms));
}

export function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return todayKey(dt);
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatMinutesCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatRemainingMs(untilMs: number | null, nowMs: number = Date.now()): string {
  if (!untilMs || untilMs <= nowMs) return '00:00';
  return formatClock(Math.ceil((untilMs - nowMs) / 1000));
}

export function parseHHMM(hhmm: string): number {
  const colon = hhmm.indexOf(':');
  if (colon < 0) return (parseInt(hhmm, 10) || 0) * 60;
  const h = parseInt(hhmm.slice(0, colon), 10) || 0;
  const m = parseInt(hhmm.slice(colon + 1), 10) || 0;
  return h * 60 + m;
}

export type TimeFormatPref = '12h' | '24h';

let _timeFormatPref: TimeFormatPref = '12h';

export function setTimeFormatPref(fmt: TimeFormatPref): void {
  _timeFormatPref = fmt === '24h' ? '24h' : '12h';
}

export function getTimeFormatPref(): TimeFormatPref {
  return _timeFormatPref;
}

export function format12h(hhmm: string, fmt: TimeFormatPref = _timeFormatPref): string {
  const total = parseHHMM(hhmm);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  if (fmt === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatClockTime(input: number | Date, fmt: TimeFormatPref = _timeFormatPref): string {
  const dt = typeof input === 'number' ? new Date(input) : input;
  const h = dt.getHours();
  const m = dt.getMinutes();
  if (fmt === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function hasMorningGateCleared(
  sessions: readonly { completed: boolean; startTime: number }[],
  timetableBlocks: readonly { autoBlock?: boolean; autoPomodoro?: boolean; day: number; startTime: string; endTime: string }[],
  now: Date = new Date()
): boolean {
  const todayStr = todayKey(now);
  if (sessions.some((s) => s.completed && todayKey(new Date(s.startTime)) === todayStr)) {
    return true;
  }
  const dow = now.getDay();
  const minOfDay = now.getHours() * 60 + now.getMinutes();
  return timetableBlocks.some((b) => {
    if ((!b.autoBlock && !b.autoPomodoro) || b.day !== dow) return false;
    const sMin = parseHHMM(b.startTime);
    const eMin = parseHHMM(b.endTime);
    return sMin < eMin && eMin <= minOfDay;
  });
}

export function isTimeWithinWindow(startHHMM: string, endHHMM: string, now: Date = new Date()): boolean {
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = parseHHMM(startHHMM);
  const end = parseHHMM(endHHMM);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  // Overnight window (e.g. 22:00 - 07:00)
  return cur >= start || cur < end;
}

export function doTimeRangesOverlap(
  aStartHHMM: string,
  aEndHHMM: string,
  bStartHHMM: string,
  bEndHHMM: string
): boolean {
  const aS = parseHHMM(aStartHHMM);
  const aE = parseHHMM(aEndHHMM);
  const bS = parseHHMM(bStartHHMM);
  const bE = parseHHMM(bEndHHMM);
  if (aS === aE || bS === bE) return false;
  const split = (s: number, e: number): [number, number][] =>
    s < e ? [[s, e]] : [[s, 1440], [0, e]];
  for (const [as1, ae1] of split(aS, aE)) {
    for (const [bs1, be1] of split(bS, bE)) {
      if (as1 < be1 && bs1 < ae1) return true;
    }
  }
  return false;
}

export function daysUntilDate(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((target.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000));
}

export function getRisingFrictionSeconds(countToday: number): number {
  // 30s -> 60s -> 300s (5m) -> 600s (10m) -> 900s (15m)
  const ladder = [30, 60, 300, 600, 900];
  return ladder[Math.min(Math.max(0, countToday), ladder.length - 1)];
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function dayShortLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()];
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isValidDomainOrKeyword(value: string): boolean {
  return value.trim().length >= 2;
}

export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];
}
