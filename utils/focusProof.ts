export interface FocusProofInput {
  dateKey: string;
  focusMinToday: number;
  sessionsToday: number;
  blockedToday: number;
  streakDays: number;
  level: number;
  tamperFlags: number;
  lockdownActive: boolean;
}

export interface FocusProofCertificate {
  dateKey: string;
  focusMinToday: number;
  sessionsToday: number;
  blockedToday: number;
  streakDays: number;
  level: number;
  tamperFree: boolean;
  lockdownActive: boolean;
  digest: string;
  qrPayload: string;
  shareText: string;
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mixHash(payload: string): string {
  const h1 = fnv1a32(payload, 0x811c9dc5);
  const h2 = fnv1a32(`${payload}|${h1.toString(16)}`, 0x9e3779b9);
  const h3 = fnv1a32(`${h2.toString(16)}|${payload}`, 0x85ebca6b);
  const h4 = fnv1a32(`${h1.toString(16)}|${h3.toString(16)}`, 0xc2b2ae35);
  const seg = (n: number) => (n & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return `PEAK-${seg(h1)}-${seg(h2)}-${seg(h3)}-${seg(h4)}`;
}

export function buildFocusProofCertificate(input: FocusProofInput): FocusProofCertificate {
  const tamperFree = input.tamperFlags === 0;
  const canonical = [
    'PEAK-PROOF-V1',
    input.dateKey,
    input.focusMinToday,
    input.sessionsToday,
    input.blockedToday,
    input.streakDays,
    input.level,
    tamperFree ? 'CLEAN' : `T${input.tamperFlags}`,
    input.lockdownActive ? 'LOCK1' : 'LOCK0',
  ].join('|');

  const digest = mixHash(canonical);
  const qrPayload = `peak://proof?d=${input.dateKey}&m=${input.focusMinToday}&s=${input.sessionsToday}&b=${input.blockedToday}&st=${input.streakDays}&tf=${input.tamperFlags}&sig=${digest}`;
  const shareText = [
    `PEAK VERIFIED FOCUS PROOF · ${input.dateKey}`,
    `Integrity: ${tamperFree ? 'TAMPER-FREE' : `FLAGGED (${input.tamperFlags})`}`,
    `Focus: ${input.focusMinToday}m (${input.sessionsToday} sessions)`,
    `Blocked Attempts: ${input.blockedToday}`,
    `Streak: ${input.streakDays}d · Level ${input.level}`,
    `Proof Hash: ${digest}`,
  ].join('\n');

  return {
    dateKey: input.dateKey,
    focusMinToday: input.focusMinToday,
    sessionsToday: input.sessionsToday,
    blockedToday: input.blockedToday,
    streakDays: input.streakDays,
    level: input.level,
    tamperFree,
    lockdownActive: input.lockdownActive,
    digest,
    qrPayload,
    shareText,
  };
}
