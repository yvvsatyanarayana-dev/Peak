import type { PlannerBlockCategory } from '@/types/models';

export interface ParsedTimetableBlock {
  title: string;
  /** null = daily routine; number[] = specific weekdays (0=Sun..6=Sat) */
  days: number[] | null;
  /** Convenience single-day field for backward compatibility */
  day: number | null;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  durationMin: number;
  category: PlannerBlockCategory;
  location?: string;
  autoBlock: boolean;
  autoPomodoro: boolean;
  notifyStart: boolean;
}

export interface TimetableParseResult {
  format: 'markdown' | 'ics' | 'pdf' | 'text';
  blocks: ParsedTimetableBlock[];
  warnings: string[];
}

interface RawTimeToken {
  hour: number;
  minute: number;
  meridiem: 'am' | 'pm' | null;
}

function to24h(hour: number, minute: number, meridiem: 'am' | 'pm' | null): string {
  let h = hour;
  if (meridiem === 'am') {
    if (h === 12) h = 0;
  } else if (meridiem === 'pm') {
    if (h < 12) h += 12;
  }
  h = ((h % 24) + 24) % 24;
  const m = Math.max(0, Math.min(59, minute));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function hhmmToMin(hhmm: string): number {
  return parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3, 5), 10);
}

function minToHHMM(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function parseSingleTimeToken(raw: string): RawTimeToken | null {
  const m = raw
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i);
  if (!m) return null;
  const hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  if (Number.isNaN(hour) || Number.isNaN(minute) || hour > 24 || minute > 59) return null;
  const merRaw = m[3]?.replace(/\./g, '').toLowerCase();
  const meridiem: 'am' | 'pm' | null = merRaw === 'am' || merRaw === 'pm' ? merRaw : null;
  if (meridiem && (hour < 1 || hour > 12)) return null;
  return { hour, minute, meridiem };
}

export function parseTimeRange(raw: string): {
  startTime: string;
  endTime: string;
  durationMin: number;
} | null {
  const cleaned = raw
    .replace(/\u2013|\u2014|\u2212/g, '-') // en-dash, em-dash, minus -> hyphen
    .replace(/\s+to\s+/gi, ' - ')
    .trim();

  // 1. Explicit range: "6:00 - 6:30 AM", "11:30 AM - 12:30 PM", "08:00-10:00"
  const rangeMatch = cleaned.match(
    /(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)\s*-\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)/i
  );
  if (rangeMatch) {
    const startTok = parseSingleTimeToken(rangeMatch[1]);
    const endTok = parseSingleTimeToken(rangeMatch[2]);
    if (!startTok || !endTok) return null;

    let startMer = startTok.meridiem;
    let endMer = endTok.meridiem;

    if (!startMer && endMer) {
      if (endMer === 'pm' && startTok.hour === 11 && endTok.hour === 12) {
        startMer = 'am';
      } else if (endMer === 'pm' && startTok.hour > endTok.hour && startTok.hour < 12) {
        startMer = 'am';
      } else {
        startMer = endMer;
      }
    } else if (startMer && !endMer && endTok.hour <= 12) {
      if (startMer === 'am' && startTok.hour === 11 && endTok.hour === 12) {
        endMer = 'pm';
      } else if (endTok.hour < startTok.hour && startMer === 'am') {
        endMer = 'pm';
      } else {
        endMer = startMer;
      }
    }

    const startTime = to24h(startTok.hour, startTok.minute, startMer);
    const endTime = to24h(endTok.hour, endTok.minute, endMer);
    const startMin = hhmmToMin(startTime);
    const endMin = hhmmToMin(endTime);
    const durationMin = ((endMin - startMin + 1440) % 1440) || 1440;
    return { startTime, endTime, durationMin };
  }

  // 2. Start-only + inline duration: e.g. "8:00 AM Programming (90m)" or "14:00 Deep Work (1.5 hr)"
  const startOnly = cleaned.match(/^(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)\b/i);
  const durOnly = cleaned.match(/\((\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minutes?)\)/i);
  if (startOnly && durOnly) {
    const startTok = parseSingleTimeToken(startOnly[1]);
    if (!startTok) return null;
    const val = parseFloat(durOnly[1]);
    const unit = durOnly[2].toLowerCase();
    const durationMin = Math.max(5, Math.min(720, Math.round(unit.startsWith('h') ? val * 60 : val)));
    const startTime = to24h(startTok.hour, startTok.minute, startTok.meridiem);
    const endTime = minToHHMM(hhmmToMin(startTime) + durationMin);
    return { startTime, endTime, durationMin };
  }

  return null;
}

export function classifyTimetableActivity(title: string): {
  category: PlannerBlockCategory;
  autoBlock: boolean;
  autoPomodoro: boolean;
} {
  const lower = title.toLowerCase();

  if (/\b(break|lunch|dinner|breakfast|bath|wake\s*up|walk|exercise|gym|rest|nap|meal|shower)\b/.test(lower)) {
    return { category: 'personal', autoBlock: false, autoPomodoro: false };
  }
  if (/\b(sleep|wind\s*down|bedtime)\b/.test(lower)) {
    return { category: 'personal', autoBlock: true, autoPomodoro: false };
  }
  if (/\b(lab|experiment)\b/.test(lower)) {
    return { category: 'lab', autoBlock: true, autoPomodoro: true };
  }
  if (/\b(class|lecture|seminar|tutorial|course)\b/.test(lower)) {
    return { category: 'class', autoBlock: true, autoPomodoro: false };
  }
  if (/\b(work|meeting|standup|shift|office)\b/.test(lower)) {
    return { category: 'work', autoBlock: true, autoPomodoro: false };
  }
  if (
    /\b(programming|code|coding|learn|build|practice|english|vocabulary|writing|speaking|listening|reading|study|review|plan|math|physics|chem|essay|thesis|revision|exam|prep|homework|assignment)\b/.test(
      lower
    )
  ) {
    return { category: 'study', autoBlock: true, autoPomodoro: true };
  }

  return { category: 'study', autoBlock: true, autoPomodoro: false };
}

function cleanCellText(s: string): string {
  return s
    .replace(/\*\*|__|`/g, '')
    .replace(/^[-*•]\s*/, '')
    .trim();
}

const DAY_NAME_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  tues: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  thur: 4,
  thurs: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function parseDayExpression(text: string): number[] | null {
  const clean = text.replace(/^[#*\s]+|[#*\s:]+$/g, '').toLowerCase();
  if (!clean) return null;
  if (/^(weekdays?|mon\s*-\s*fri|monday\s*-\s*friday)$/.test(clean)) return [1, 2, 3, 4, 5];
  if (/^(weekends?|sat\s*-\s*sun|saturday\s*-\s*sunday)$/.test(clean)) return [0, 6];
  if (/^(daily|every\s*day|all\s*days?)$/.test(clean)) return null;

  // Comma / slash / space-separated list like "Mon, Wed, Fri" or "Tue/Thu"
  const tokens = clean.split(/[\s,/&+]+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => DAY_NAME_MAP[t] !== undefined)) {
    return Array.from(new Set(tokens.map((t) => DAY_NAME_MAP[t])));
  }

  // Single day prefix
  const m = clean.match(
    /^(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)\b/
  );
  if (m && DAY_NAME_MAP[m[1]] !== undefined) {
    return [DAY_NAME_MAP[m[1]]];
  }
  return null;
}

function finalizeBlocks(
  rawBlocks: ParsedTimetableBlock[],
  format: TimetableParseResult['format'],
  extraWarnings: string[]
): TimetableParseResult {
  const seen = new Set<string>();
  const deduped: ParsedTimetableBlock[] = [];

  for (const b of rawBlocks) {
    const dayKey = b.days ? b.days.join(',') : 'all';
    const key = `${dayKey}|${b.startTime}|${b.endTime}|${b.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(b);
  }

  deduped.sort((a, b) => hhmmToMin(a.startTime) - hhmmToMin(b.startTime));

  const warnings = [...extraWarnings];
  // Check intra-file overlaps on matching days (skip overnight wrap block end comparisons)
  for (let i = 1; i < deduped.length; i++) {
    const prev = deduped[i - 1];
    const curr = deduped[i];
    const prevEnd = hhmmToMin(prev.endTime);
    const prevStart = hhmmToMin(prev.startTime);
    const currStart = hhmmToMin(curr.startTime);
    if (prevEnd > prevStart && currStart < prevEnd) {
      const shareDay =
        !prev.days ||
        !curr.days ||
        prev.days.some((d) => curr.days!.includes(d));
      if (shareDay) {
        warnings.push(`Overlap detected: "${prev.title}" (${prev.startTime}–${prev.endTime}) & "${curr.title}" (${curr.startTime}–${curr.endTime})`);
        break;
      }
    }
  }

  if (deduped.length === 0 && warnings.length === 0) {
    warnings.push('No valid time ranges found (expected e.g. "8:00 – 10:00 AM" or "08:00-10:00").');
  }

  return { format, blocks: deduped, warnings };
}

export function parseMarkdownOrTextTimetable(
  rawText: string,
  format: 'markdown' | 'pdf' | 'text' = 'markdown'
): TimetableParseResult {
  const blocks: ParsedTimetableBlock[] = [];
  const lines = rawText.split(/\r?\n/);
  let sectionDays: number[] | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^\|?[\s:-]+\|[\s|:-]*$/.test(line)) continue;

    // Check section day heading (e.g. "## Monday", "Weekdays:", "**Mon, Wed, Fri**")
    if (!line.includes('|') && parseTimeRange(line) === null) {
      const maybeSection = parseDayExpression(line);
      if (maybeSection !== null || /^(daily|every\s*day|all\s*days?)$/i.test(line.replace(/^[#*\s]+|[#*\s:]+$/g, ''))) {
        sectionDays = maybeSection;
        continue;
      }
    }

    // 1. Markdown pipe table row
    if (line.includes('|')) {
      const cells = line
        .split('|')
        .map(cleanCellText)
        .filter((c) => c.length > 0);
      if (cells.length >= 2) {
        if (/^(time|slot|hours?)$/i.test(cells[0]) || /^(activity|task|subject|title)$/i.test(cells[1])) {
          continue;
        }
        const timeIdx = cells.findIndex((c) => parseTimeRange(c) !== null);
        if (timeIdx >= 0) {
          const parsedTime = parseTimeRange(cells[timeIdx])!;
          const otherCells = cells.filter((_, idx) => idx !== timeIdx);
          let days: number[] | null = sectionDays;
          let titleParts = otherCells;
          if (otherCells.length >= 2) {
            const maybeDays = parseDayExpression(otherCells[0]);
            if (maybeDays !== null) {
              days = maybeDays;
              titleParts = otherCells.slice(1);
            }
          }
          const title = titleParts.join(' · ').trim();
          if (title) {
            const cls = classifyTimetableActivity(title);
            blocks.push({
              title,
              days,
              day: days && days.length === 1 ? days[0] : null,
              startTime: parsedTime.startTime,
              endTime: parsedTime.endTime,
              durationMin: parsedTime.durationMin,
              category: cls.category,
              autoBlock: cls.autoBlock,
              autoPomodoro: cls.autoPomodoro,
              notifyStart: true,
            });
            continue;
          }
        }
      }
    }

    // 2. Plain text / bullet line
    const stripped = cleanCellText(line);
    const parsedTime = parseTimeRange(stripped);
    if (parsedTime) {
      const title = stripped
        .replace(
          /(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)\s*(?:-|\u2013|\u2014|\u2212|to)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)/i,
          ''
        )
        .replace(/^\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?/i, '')
        .replace(/^[:\-–—|\s]+/, '')
        .trim();
      if (title) {
        const inlineDays = parseDayExpression(title) ?? sectionDays;
        const cls = classifyTimetableActivity(title);
        blocks.push({
          title,
          days: inlineDays,
          day: inlineDays && inlineDays.length === 1 ? inlineDays[0] : null,
          startTime: parsedTime.startTime,
          endTime: parsedTime.endTime,
          durationMin: parsedTime.durationMin,
          category: cls.category,
          autoBlock: cls.autoBlock,
          autoPomodoro: cls.autoPomodoro,
          notifyStart: true,
        });
      }
    }
  }

  return finalizeBlocks(blocks, format, []);
}

const ICS_DAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function parseIcsDateTime(raw: string): { hhmm: string; day: number } | null {
  const clean = raw.trim();
  // Skip all-day VALUE=DATE entries that lack a T time component
  const m = clean.match(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?/i);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const dayOfMonth = parseInt(m[3], 10);
  const hour = parseInt(m[4], 10);
  const min = parseInt(m[5], 10);
  const isUtc = !!m[7];
  const dt = isUtc
    ? new Date(Date.UTC(year, month, dayOfMonth, hour, min))
    : new Date(year, month, dayOfMonth, hour, min);
  return {
    hhmm: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
    day: dt.getDay(),
  };
}

export function parseIcsTimetable(icsText: string): TimetableParseResult {
  const blocks: ParsedTimetableBlock[] = [];
  const warnings: string[] = [];

  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const eventRegex = /BEGIN:VEVENT([\s\S]*?)END:VEVENT/gi;
  let match: RegExpExecArray | null;

  while ((match = eventRegex.exec(unfolded)) !== null) {
    const body = match[1];
    const getProp = (name: string): string => {
      const re = new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'mi');
      const found = body.match(re);
      return found
        ? found[1].replace(/\\n/g, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim()
        : '';
    };

    const summary = getProp('SUMMARY') || 'Focus Block';
    const dtStartRaw = getProp('DTSTART');
    const dtEndRaw = getProp('DTEND');
    const location = getProp('LOCATION') || undefined;
    const rrule = getProp('RRULE');

    const start = parseIcsDateTime(dtStartRaw);
    let end = parseIcsDateTime(dtEndRaw);
    if (!start) continue;
    if (!end) {
      const durProp = getProp('DURATION');
      const dm = durProp.match(/PT(?:(\d+)H)?(?:(\d+)M)?/i);
      if (!dm) continue;
      const addMin = parseInt(dm[1] || '0', 10) * 60 + parseInt(dm[2] || '0', 10);
      if (addMin <= 0) continue;
      const eM = (hhmmToMin(start.hhmm) + addMin) % 1440;
      end = { hhmm: minToHHMM(eM), day: start.day };
    }

    const durationMin = ((hhmmToMin(end.hhmm) - hhmmToMin(start.hhmm) + 1440) % 1440) || 1440;
    const cls = classifyTimetableActivity(summary);

    const byDayMatch = rrule.match(/BYDAY=([A-Z0-9,+-]+)/i);
    if (byDayMatch) {
      const days = Array.from(
        new Set(
          byDayMatch[1]
            .split(',')
            .map((d) => ICS_DAY_MAP[d.trim().slice(-2).toUpperCase()])
            .filter((d): d is number => typeof d === 'number')
        )
      );
      if (days.length > 0) {
        blocks.push({
          title: summary,
          days,
          day: days.length === 1 ? days[0] : null,
          startTime: start.hhmm,
          endTime: end.hhmm,
          durationMin,
          category: cls.category,
          location,
          autoBlock: cls.autoBlock,
          autoPomodoro: cls.autoPomodoro,
          notifyStart: true,
        });
        continue;
      }
    }

    const isDaily = /FREQ=DAILY/i.test(rrule);
    blocks.push({
      title: summary,
      days: isDaily ? null : [start.day],
      day: isDaily ? null : start.day,
      startTime: start.hhmm,
      endTime: end.hhmm,
      durationMin,
      category: cls.category,
      location,
      autoBlock: cls.autoBlock,
      autoPomodoro: cls.autoPomodoro,
      notifyStart: true,
    });
  }

  if (blocks.length === 0) {
    warnings.push('No timed VEVENT blocks found in this .ics file (all-day events without times are skipped).');
  }

  return finalizeBlocks(blocks, 'ics', warnings);
}

// ---------- Pure TS RFC 1950/1951 Inflate + ToUnicode CMap PDF Engine ----------
const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59,
  67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5,
  5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513,
  769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10,
  11, 11, 12, 12, 13, 13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface HuffTable {
  counts: number[];
  symbols: number[];
}

function buildHuff(lengths: number[]): HuffTable {
  const counts = new Array<number>(16).fill(0);
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 0 && lengths[i] < 16) counts[lengths[i]]++;
  }
  const offsets = new Array<number>(16).fill(0);
  for (let b = 1; b < 15; b++) offsets[b + 1] = offsets[b] + counts[b];
  const symbols = new Array<number>(lengths.length).fill(0);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len > 0 && len < 16) symbols[offsets[len]++] = sym;
  }
  return { counts, symbols };
}

const FIXED_LIT = (() => {
  const l = new Array<number>(288);
  for (let i = 0; i <= 143; i++) l[i] = 8;
  for (let i = 144; i <= 255; i++) l[i] = 9;
  for (let i = 256; i <= 279; i++) l[i] = 7;
  for (let i = 280; i <= 287; i++) l[i] = 8;
  return buildHuff(l);
})();

const FIXED_DIST = buildHuff(new Array<number>(32).fill(5));

function inflateZlib(src: Uint8Array): Uint8Array | null {
  try {
    if (src.length < 6) return null;
    let pos = 0;
    const cmf = src[0];
    const flg = src[1];
    if ((cmf & 0x0f) === 8 && ((cmf << 8) | flg) % 31 === 0) {
      pos = 2;
      if (flg & 0x20) pos += 4;
    }

    let bitBuf = 0;
    let bitCnt = 0;
    const needBits = (n: number): number => {
      while (bitCnt < n) {
        if (pos >= src.length) throw new Error('EOF');
        bitBuf |= src[pos++] << bitCnt;
        bitCnt += 8;
      }
      const v = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n;
      bitCnt -= n;
      return v;
    };
    const decode = (t: HuffTable): number => {
      let code = 0;
      let first = 0;
      let index = 0;
      for (let len = 1; len <= 15; len++) {
        code |= needBits(1);
        const count = t.counts[len];
        if (code - count < first) return t.symbols[index + (code - first)];
        index += count;
        first += count;
        first <<= 1;
        code <<= 1;
      }
      throw new Error('Bad Huffman code');
    };

    const out: number[] = [];
    let bfinal = 0;
    while (!bfinal) {
      bfinal = needBits(1);
      const btype = needBits(2);
      if (btype === 0) {
        bitBuf = 0;
        bitCnt = 0;
        if (pos + 4 > src.length) return null;
        const len = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        for (let i = 0; i < len && pos < src.length; i++) out.push(src[pos++]);
      } else if (btype === 1 || btype === 2) {
        let litTab = FIXED_LIT;
        let distTab = FIXED_DIST;
        if (btype === 2) {
          const hlit = needBits(5) + 257;
          const hdist = needBits(5) + 1;
          const hclen = needBits(4) + 4;
          const clLens = new Array<number>(19).fill(0);
          for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = needBits(3);
          const clTab = buildHuff(clLens);
          const allLens = new Array<number>(hlit + hdist).fill(0);
          let idx = 0;
          while (idx < hlit + hdist) {
            const sym = decode(clTab);
            if (sym < 16) {
              allLens[idx++] = sym;
            } else {
              const rep = sym === 16 ? needBits(2) + 3 : sym === 17 ? needBits(3) + 3 : needBits(7) + 11;
              const val = sym === 16 && idx > 0 ? allLens[idx - 1] : 0;
              for (let r = 0; r < rep && idx < allLens.length; r++) allLens[idx++] = val;
            }
          }
          litTab = buildHuff(allLens.slice(0, hlit));
          distTab = buildHuff(allLens.slice(hlit));
        }

        while (true) {
          const sym = decode(litTab);
          if (sym < 256) {
            out.push(sym);
          } else if (sym === 256) {
            break;
          } else {
            const li = sym - 257;
            const length = LEN_BASE[li] + (LEN_EXTRA[li] > 0 ? needBits(LEN_EXTRA[li]) : 0);
            const di = decode(distTab);
            const dist = DIST_BASE[di] + (DIST_EXTRA[di] > 0 ? needBits(DIST_EXTRA[di]) : 0);
            for (let k = 0; k < length; k++) {
              out.push(out[out.length - dist] ?? 0);
            }
          }
        }
      } else {
        return null;
      }
      if (out.length > 2_500_000) break;
    }
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

function hexToUtf16(hex: string): string {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, '');
  let out = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
  }
  if (!out && clean.length >= 2) {
    for (let i = 0; i + 1 < clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string, map: Map<string, string>): void {
  // beginbfchar ... endbfchar
  const charSecRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = charSecRe.exec(cmapText)) !== null) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(m[1])) !== null) {
      map.set(pm[1].toUpperCase(), hexToUtf16(pm[2]));
    }
  }
  // beginbfrange ... endbfrange
  const rangeSecRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = rangeSecRe.exec(cmapText)) !== null) {
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let rm: RegExpExecArray | null;
    while ((rm = rangeRe.exec(m[1])) !== null) {
      const start = parseInt(rm[1], 16);
      const end = parseInt(rm[2], 16);
      let dst = parseInt(rm[3], 16);
      const width = rm[1].length;
      for (let code = start; code <= end && code - start < 256; code++) {
        map.set(code.toString(16).toUpperCase().padStart(width, '0'), String.fromCharCode(dst++));
      }
    }
  }
}

function decodeHexPdfString(hex: string, cmap: Map<string, string>): string {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (!clean) return '';
  if (cmap.size > 0) {
    // Try 4-hex-digit glyphs first, then 2-hex-digit glyphs
    let out4 = '';
    let matched4 = 0;
    for (let i = 0; i + 3 < clean.length; i += 4) {
      const g = cmap.get(clean.slice(i, i + 4));
      if (g !== undefined) {
        out4 += g;
        matched4++;
      }
    }
    if (matched4 > 0) return out4;

    let out2 = '';
    let matched2 = 0;
    for (let i = 0; i + 1 < clean.length; i += 2) {
      const g = cmap.get(clean.slice(i, i + 2));
      if (g !== undefined) {
        out2 += g;
        matched2++;
      }
    }
    if (matched2 > 0) return out2;
  }
  return hexToUtf16(clean);
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextOperators(pdfStreamText: string, cmap: Map<string, string>): string {
  const lines: string[] = [];
  let currentLine = '';

  const flushLine = () => {
    const trimmed = currentLine.trim();
    if (trimmed) lines.push(trimmed);
    currentLine = '';
  };

  const appendPart = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    currentLine += (currentLine && !currentLine.endsWith(' ') ? ' | ' : '') + clean;
  };

  const tokenRe =
    /(\((?:[^()\\]|\\.|\([^()]*\))*\)\s*(?:Tj|'|")|<[0-9A-Fa-f\s]+>\s*Tj|\[[\s\S]*?\]\s*TJ|-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+T[dDm]|T\*|ET)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(pdfStreamText)) !== null) {
    const tok = m[1];
    if (tok === 'ET' || tok === 'T*') {
      flushLine();
      continue;
    }
    if (/T[dDm]$/.test(tok)) {
      const nums = tok.match(/-?\d+(?:\.\d+)?/g);
      if (nums && nums.length >= 2) {
        const ty = parseFloat(nums[nums.length - 1]);
        if (Math.abs(ty) >= 4) {
          flushLine();
        } else if (currentLine && !currentLine.endsWith(' ')) {
          currentLine += ' | ';
        }
      }
      continue;
    }
    if (tok.endsWith('TJ')) {
      const itemRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>/g;
      let sm: RegExpExecArray | null;
      let joined = '';
      while ((sm = itemRe.exec(tok)) !== null) {
        if (sm[1] !== undefined) joined += unescapePdfString(sm[1]);
        else if (sm[2] !== undefined) joined += decodeHexPdfString(sm[2], cmap);
      }
      appendPart(joined);
      continue;
    }
    const hexTok = tok.match(/^<([0-9A-Fa-f\s]+)>\s*Tj$/);
    if (hexTok) {
      appendPart(decodeHexPdfString(hexTok[1], cmap));
      continue;
    }
    const lit = tok.match(/^\(([\s\S]*)\)\s*(?:Tj|'|")$/);
    if (lit) {
      appendPart(unescapePdfString(lit[1]));
    }
  }
  flushLine();
  return lines.join('\n');
}

export function extractReadableTextFromPdf(rawBinaryString: string): string {
  const decodedStreams: string[] = [];
  const cmap = new Map<string, string>();

  const streamRe = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRe.exec(rawBinaryString)) !== null) {
    const body = sm[1];
    const headerStart = Math.max(0, sm.index - 220);
    const dict = rawBinaryString.slice(headerStart, sm.index);

    let decodedText = body;
    if (/\/FlateDecode/i.test(dict)) {
      const bytes = new Uint8Array(body.length);
      for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
      const inflated = inflateZlib(bytes);
      if (inflated) {
        const parts: string[] = [];
        const CHUNK = 16384;
        for (let i = 0; i < inflated.length; i += CHUNK) {
          parts.push(String.fromCharCode(...inflated.subarray(i, Math.min(i + CHUNK, inflated.length))));
        }
        decodedText = parts.join('');
      }
    }

    if (decodedText.includes('beginbfchar') || decodedText.includes('beginbfrange')) {
      parseToUnicodeCMap(decodedText, cmap);
    }
    if (decodedText.includes('Tj') || decodedText.includes('TJ')) {
      decodedStreams.push(decodedText);
    }
  }

  const extractedChunks = decodedStreams
    .map((s) => extractTextOperators(s, cmap))
    .filter(Boolean);

  if (extractedChunks.length > 0) {
    return extractedChunks.join('\n');
  }

  const direct = extractTextOperators(rawBinaryString, cmap);
  if (direct) return direct;

  return rawBinaryString
    .replace(/[^\x20-\x7E\r\n]/g, ' ')
    .split(/\r?\n/)
    .filter((l) => /\d{1,2}[:.]\d{2}/.test(l))
    .join('\n');
}

export function parseTimetableInput(
  fileName: string,
  content: string
): TimetableParseResult {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.ics') || content.includes('BEGIN:VCALENDAR') || content.includes('BEGIN:VEVENT')) {
    return parseIcsTimetable(content);
  }

  if (lower.endsWith('.pdf') || content.startsWith('%PDF-')) {
    const extracted = extractReadableTextFromPdf(content);
    const res = parseMarkdownOrTextTimetable(extracted, 'pdf');
    if (res.blocks.length === 0) {
      res.warnings = [
        'This PDF appears to be an image scan without selectable text. Paste your table text into "Paste Table" below to import instantly.',
      ];
    }
    return res;
  }

  return parseMarkdownOrTextTimetable(content, lower.endsWith('.md') ? 'markdown' : 'text');
}
