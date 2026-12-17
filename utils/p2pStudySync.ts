/**
 * Offline Peer-to-Peer Study Sync Packet Encoder/Decoder.
 * Zero server required — exchanges live room code, timer duration, streak, and label
 * via compact `PEAK-SYNC:` strings over Nearby Share, Bluetooth, or copy/paste alongside BLE Radar.
 */

export interface StudySyncPacket {
  v: 1;
  roomCode: string;
  roomLabel: string;
  sender: string;
  focusMinutes: number;
  streakDays: number;
  isRunning: boolean;
  sentAt: number;
}

const PREFIX = 'PEAK-SYNC:';

function safeBase64Encode(str: string): string {
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(str)));
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, p1) =>
    String.fromCharCode(parseInt(p1, 16))
  );
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i);
    const b = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
    const c = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[triple & 63] : '=';
  }
  return out;
}

function safeBase64Decode(input: string): string {
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(input)));
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '');
  let bytes = '';
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? -1 : chars.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? -1 : chars.indexOf(clean[i + 3]);
    const triple = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    bytes += String.fromCharCode((triple >> 16) & 255);
    if (c >= 0) bytes += String.fromCharCode((triple >> 8) & 255);
    if (d >= 0) bytes += String.fromCharCode(triple & 255);
  }
  return decodeURIComponent(escape(bytes));
}

export function encodeStudySyncPacket(packet: Omit<StudySyncPacket, 'v' | 'sentAt'>): string {
  const payload: StudySyncPacket = {
    v: 1,
    roomCode: packet.roomCode.trim().toUpperCase().slice(0, 12),
    roomLabel: (packet.roomLabel.trim() || 'Study Room').slice(0, 32),
    sender: (packet.sender.trim() || 'Peer').slice(0, 20),
    focusMinutes: Math.max(5, Math.min(240, Math.round(packet.focusMinutes))),
    streakDays: Math.max(0, Math.round(packet.streakDays)),
    isRunning: !!packet.isRunning,
    sentAt: Date.now(),
  };
  return `${PREFIX}${safeBase64Encode(JSON.stringify(payload))}`;
}

export function decodeStudySyncPacket(raw: string): StudySyncPacket | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    const encoded = trimmed.slice(PREFIX.length).trim();
    if (!encoded) return null;
    const parsed = JSON.parse(safeBase64Decode(encoded)) as Partial<StudySyncPacket>;
    if (
      parsed.v !== 1 ||
      typeof parsed.roomCode !== 'string' ||
      !parsed.roomCode.trim() ||
      typeof parsed.focusMinutes !== 'number'
    ) {
      return null;
    }
    return {
      v: 1,
      roomCode: parsed.roomCode.trim().toUpperCase().slice(0, 12),
      roomLabel: typeof parsed.roomLabel === 'string' && parsed.roomLabel.trim()
        ? parsed.roomLabel.trim().slice(0, 32)
        : 'Study Room',
      sender: typeof parsed.sender === 'string' && parsed.sender.trim()
        ? parsed.sender.trim().slice(0, 20)
        : 'Peer',
      focusMinutes: Math.max(5, Math.min(240, Math.round(parsed.focusMinutes))),
      streakDays: typeof parsed.streakDays === 'number' ? Math.max(0, Math.round(parsed.streakDays)) : 0,
      isRunning: !!parsed.isRunning,
      sentAt: typeof parsed.sentAt === 'number' ? parsed.sentAt : Date.now(),
    };
  } catch {
    return null;
  }
}
