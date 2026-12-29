import { Platform } from 'react-native';
import { AppBackupPayload, BlockEvent, SessionRecord } from '@/types/models';
import { FocusDatabaseSnapshot } from '@/services/database';
import { computeChecksum, constantTimeEquals, decryptBackupString, encryptBackupString } from '@/utils/crypto';
import { formatMinutesCompact } from '@/utils/time';

export async function buildBackupJson(
  snapshot: FocusDatabaseSnapshot,
  passphrase?: string
): Promise<string> {
  const rawData = JSON.stringify(snapshot);
  const checksum = await computeChecksum(rawData);

  if (passphrase && passphrase.trim().length > 0) {
    const encryptedData = await encryptBackupString(rawData, passphrase.trim());
    return JSON.stringify({
      version: 1,
      exportedAt: Date.now(),
      encrypted: true,
      checksum,
      payload: encryptedData,
    }, null, 2);
  }

  const payload: AppBackupPayload = {
    version: 1,
    exportedAt: Date.now(),
    encrypted: false,
    checksum,
    data: snapshot,
  };
  return JSON.stringify(payload, null, 2);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateSnapshot(obj: unknown): FocusDatabaseSnapshot {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Backup data is malformed.');
  }
  const snap = obj as Partial<FocusDatabaseSnapshot>;
  if (!snap.settings || typeof snap.settings !== 'object') {
    throw new Error('Backup is missing settings data.');
  }
  if (!Array.isArray(snap.blockedItems) || !Array.isArray(snap.sessions)) {
    throw new Error('Backup structure is invalid or corrupted.');
  }
  return snap as FocusDatabaseSnapshot;
}

export async function parseBackupJson(
  rawJson: string,
  passphrase?: string
): Promise<FocusDatabaseSnapshot> {
  let parsed: {
    encrypted?: boolean;
    checksum?: string;
    payload?: string;
    data?: FocusDatabaseSnapshot;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid backup file — expected a valid Peak JSON backup.');
  }

  if (parsed.encrypted) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('This backup is encrypted. Enter the backup passphrase to restore.');
    }
    if (!parsed.payload) throw new Error('Invalid encrypted backup file.');
    const decrypted = await decryptBackupString(parsed.payload, passphrase.trim());
    const verify = await computeChecksum(decrypted);
    if (parsed.checksum && !constantTimeEquals(verify, parsed.checksum)) {
      throw new Error('Wrong passphrase or corrupted backup file.');
    }
    try {
      return validateSnapshot(JSON.parse(decrypted));
    } catch {
      throw new Error('Wrong passphrase or corrupted backup file.');
    }
  }

  if (!parsed.data) throw new Error('Invalid Peak backup format.');
  if (parsed.checksum) {
    const verify = await computeChecksum(JSON.stringify(parsed.data));
    if (!constantTimeEquals(verify, parsed.checksum)) {
      throw new Error('Backup checksum mismatch — file may have been modified or corrupted.');
    }
  }
  return validateSnapshot(parsed.data);
}

export function buildCsvReport(sessions: SessionRecord[], events: BlockEvent[]): string {
  const lines: string[] = [
    'Type,Date,Label,DurationMinutes,Status,Reason',
  ];
  for (const s of sessions) {
    const dt = new Date(s.startTime).toISOString();
    lines.push(
      `Session,"${dt}","${s.label.replace(/"/g, '""')}",${Math.round(s.elapsedSec / 60)},${s.completed ? 'Completed' : 'Partial'},"${s.mode}"`
    );
  }
  for (const ev of events) {
    const dt = new Date(ev.timestamp).toISOString();
    lines.push(
      `BlockEvent,"${dt}","${ev.itemName.replace(/"/g, '""')}",${Math.round(ev.durationSec / 60)},${ev.unlocked ? 'Unlocked' : 'Deflected'},"${ev.reason.replace(/"/g, '""')}"`
    );
  }
  return lines.join('\n');
}

export function buildPdfHtmlReport(
  sessions: SessionRecord[],
  events: BlockEvent[],
  streakCurrent: number,
  streakBest: number
): string {
  const totalFocusMin = Math.round(sessions.reduce((acc, s) => acc + s.elapsedSec, 0) / 60);
  const completedCount = sessions.filter((s) => s.completed).length;
  const deflectedCount = events.filter((e) => !e.unlocked).length;
  const savedMin = deflectedCount * 5;

  const recentRows = sessions
    .slice(0, 15)
    .map(
      (s) => `
      <tr>
        <td>${new Date(s.startTime).toLocaleDateString()}</td>
        <td>${escapeHtml(s.label)}</td>
        <td>${Math.round(s.elapsedSec / 60)} min</td>
        <td>${s.completed ? 'Completed' : 'Partial'}</td>
      </tr>`
    )
    .join('');

  return `
    <html>
      <head>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; padding: 32px; }
          h1 { margin: 0 0 6px; font-size: 28px; color: #09090b; letter-spacing: -0.5px; }
          .sub { color: #64748b; margin-bottom: 24px; font-size: 13px; }
          .grid { display: flex; gap: 12px; margin-bottom: 24px; }
          .card { flex: 1; background: #f1f5f9; border-radius: 12px; padding: 14px; }
          .label { font-size: 11px; text-transform: uppercase; color: #64748b; }
          .value { font-size: 22px; font-weight: 700; margin-top: 4px; color: #0f172a; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
          th { background: #f8fafc; color: #475569; }
        </style>
      </head>
      <body>
        <h1>Peak Report</h1>
        <div class="sub">Generated offline on ${new Date().toLocaleString()}</div>
        <div class="grid">
          <div class="card"><div class="label">Total Focus</div><div class="value">${formatMinutesCompact(totalFocusMin)}</div></div>
          <div class="card"><div class="label">Sessions</div><div class="value">${completedCount}</div></div>
          <div class="card"><div class="label">Streak / Best</div><div class="value">${streakCurrent} / ${streakBest}d</div></div>
          <div class="card"><div class="label">Time Saved</div><div class="value">${formatMinutesCompact(savedMin)}</div></div>
        </div>
        <h3>Recent Sessions</h3>
        <table>
          <thead><tr><th>Date</th><th>Session</th><th>Duration</th><th>Status</th></tr></thead>
          <tbody>${recentRows || '<tr><td colspan="4">No sessions recorded yet.</td></tr>'}</tbody>
        </table>
      </body>
    </html>
  `;
}

export async function shareTextFile(filename: string, content: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const FileSystem = await import('expo-file-system/legacy');
  const Sharing = await import('expo-sharing');
  const path = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(path, content, { encoding: FileSystem.EncodingType.UTF8 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(path, { mimeType, dialogTitle: filename });
  }
}

export async function exportPdfReport(html: string): Promise<void> {
  const Print = await import('expo-print');
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Peak Report PDF' });
  }
}

export async function pickTextFile(): Promise<string | null> {
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web') {
    const res = await fetch(asset.uri);
    return res.text();
  }
  const FileSystem = await import('expo-file-system/legacy');
  return FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
}

export async function pickTimetableFile(): Promise<{ name: string; content: string } | null> {
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/markdown', 'text/calendar', 'text/plain', 'application/pdf', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const name = (asset.name || 'timetable.md').trim();
  const lowerName = name.toLowerCase();
  const mime = (asset.mimeType || '').toLowerCase();
  const allowedExts = ['.md', '.markdown', '.txt', '.ics', '.pdf'];
  const hasAllowedExt = allowedExts.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime =
    mime === 'text/markdown' ||
    mime === 'text/x-markdown' ||
    mime === 'text/calendar' ||
    mime === 'text/plain' ||
    mime === 'application/pdf';

  if (!hasAllowedExt && !hasAllowedMime) {
    throw new Error(
      `Unsupported file "${name}". Please choose a .md, .txt, .ics, or .pdf timetable file.`
    );
  }
  if (typeof asset.size === 'number' && asset.size > 15 * 1024 * 1024) {
    throw new Error('This file is too large (max 15 MB). Please select a smaller timetable file.');
  }

  const isPdf = lowerName.endsWith('.pdf') || mime === 'application/pdf';

  if (Platform.OS === 'web') {
    const res = await fetch(asset.uri);
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (isPdf) {
      const parts: string[] = [];
      const CHUNK = 16384;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        parts.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length))));
      }
      return { name: lowerName.endsWith('.pdf') ? name : `${name}.pdf`, content: parts.join('') };
    }
    const decoded = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    if (/[\x00-\x08\x0E-\x1F]/.test(decoded.slice(0, 1024))) {
      throw new Error(`"${name}" looks like a binary file, not a valid .md, .txt, or .ics timetable.`);
    }
    return { name, content: decoded };
  }

  const FileSystem = await import('expo-file-system/legacy');
  if (isPdf) {
    const b64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const lookup = new Int8Array(256).fill(-1);
    for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
    const out = new Uint8Array(Math.ceil((b64.length * 3) / 4));
    let outIdx = 0;
    let bufBits = 0;
    let bitCount = 0;
    for (let i = 0; i < b64.length; i++) {
      const code = b64.charCodeAt(i);
      if (code === 61 /* '=' */) break;
      const val = code < 256 ? lookup[code] : -1;
      if (val < 0) continue;
      bufBits = (bufBits << 6) | val;
      bitCount += 6;
      if (bitCount >= 8) {
        bitCount -= 8;
        out[outIdx++] = (bufBits >> bitCount) & 255;
      }
    }
    const parts: string[] = [];
    const CHUNK = 16384;
    for (let i = 0; i < outIdx; i += CHUNK) {
      parts.push(String.fromCharCode(...out.subarray(i, Math.min(i + CHUNK, outIdx))));
    }
    return { name: lowerName.endsWith('.pdf') ? name : `${name}.pdf`, content: parts.join('') };
  }

  let content = '';
  try {
    content = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    throw new Error(`Unable to read "${name}". Make sure it is a valid UTF-8 .md, .txt, or .ics file.`);
  }
  const cleaned = content.replace(/^\uFEFF/, '');
  if (/[\x00-\x08\x0E-\x1F]/.test(cleaned.slice(0, 1024))) {
    throw new Error(`"${name}" looks like a binary file, not a valid .md, .txt, or .ics timetable.`);
  }
  return { name, content: cleaned };
}
