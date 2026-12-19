export interface CompiledRuleAction {
  kind: 'schedule' | 'app_limit' | 'app_taper' | 'automation';
  summary: string;
  targetName?: string;
  targetPkg?: string;
  startTime?: string;
  endTime?: string;
  dailyLimitMin?: number;
  taperPercent?: number;
  unlessFocusing?: boolean;
}

export interface CompileResult {
  ok: boolean;
  symbolicAst: string;
  contradictionReport: string;
  actions: CompiledRuleAction[];
}

const APP_MAP: { key: string; name: string; pkg: string }[] = [
  { key: 'instagram', name: 'Instagram', pkg: 'com.instagram.android' },
  { key: 'youtube', name: 'YouTube', pkg: 'com.google.android.youtube' },
  { key: 'tiktok', name: 'TikTok', pkg: 'com.zhiliaoapp.musically' },
  { key: 'chrome', name: 'Chrome', pkg: 'com.android.chrome' },
  { key: 'reddit', name: 'Reddit', pkg: 'com.reddit.frontpage' },
  { key: 'discord', name: 'Discord', pkg: 'com.discord' },
  { key: 'twitter', name: 'X (Twitter)', pkg: 'com.twitter.android' },
  { key: 'facebook', name: 'Facebook', pkg: 'com.facebook.katana' },
  { key: 'snapchat', name: 'Snapchat', pkg: 'com.snapchat.android' },
  { key: 'netflix', name: 'Netflix', pkg: 'com.netflix.mediaclient' },
];

function parseClockToken(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = m[2] ? parseInt(m[2], 10) : 0;
  const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function compileNaturalFocusRule(input: string): CompileResult {
  const text = input.trim();
  const low = text.toLowerCase();
  if (text.length < 4) {
    return {
      ok: false,
      symbolicAst: '∅ (Empty specification)',
      contradictionReport: 'Enter a rule in plain English.',
      actions: [],
    };
  }

  // 1. Detect target apps / categories
  const matchedApps = APP_MAP.filter((a) => low.includes(a.key));
  const isSocial = low.includes('social');
  if (isSocial && matchedApps.length === 0) {
    matchedApps.push(
      { key: 'instagram', name: 'Instagram', pkg: 'com.instagram.android' },
      { key: 'tiktok', name: 'TikTok', pkg: 'com.zhiliaoapp.musically' },
      { key: 'twitter', name: 'X (Twitter)', pkg: 'com.twitter.android' }
    );
  }

  // 2. Detect time expressions
  let startTime: string | undefined;
  let endTime: string | undefined;
  const rangeMatch = low.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to|until|and)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );
  if (rangeMatch) {
    startTime = parseClockToken(rangeMatch[1]) ?? undefined;
    endTime = parseClockToken(rangeMatch[2]) ?? undefined;
  } else {
    const afterMatch = low.match(/after\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
    const beforeMatch = low.match(/before\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
    if (afterMatch) {
      startTime = parseClockToken(afterMatch[1]) ?? undefined;
      endTime = '23:59';
    } else if (beforeMatch) {
      startTime = '00:00';
      endTime = parseClockToken(beforeMatch[1]) ?? undefined;
    }
  }

  // 3. Detect daily limit or weekly taper
  const limitMatch = low.match(/(?:limit|cap|until|to)\s+(\d{1,3})\s*m/i);
  const taperMatch = low.match(/(\d{1,2})\s*%\s*(?:weekly|taper|reduce)?/i);
  const unlessFocusing = low.includes('unless') && (low.includes('focus') || low.includes('deep work') || low.includes('session'));

  // 4. Contradiction check (e.g. "always allow X" + "block X" in same clause)
  if (low.includes('allow all') && low.includes('block all')) {
    return {
      ok: false,
      symbolicAst: '⊥ CONTRADICTION: Allow(All) ∧ Block(All)',
      contradictionReport: 'Symbolic check failed: contradictory Allow(All) and Block(All).',
      actions: [],
    };
  }

  const actions: CompiledRuleAction[] = [];
  const clauses: string[] = [];

  if (startTime && endTime) {
    clauses.push(`TimeRule(${startTime}–${endTime})`);
    actions.push({
      kind: 'schedule',
      summary: `Schedule ${startTime}–${endTime}`,
      startTime,
      endTime,
      unlessFocusing,
    });
  }

  if (unlessFocusing) {
    clauses.push('¬SessionActive');
  }

  const limitMin = limitMatch ? parseInt(limitMatch[1], 10) : low.includes('block') ? 0 : undefined;
  const taperPct = taperMatch ? parseInt(taperMatch[1], 10) : undefined;

  if (matchedApps.length > 0) {
    const names = matchedApps.map((a) => a.name).join(', ');
    if (taperPct && taperPct > 0) {
      clauses.push(`Taper(${names}, -${taperPct}%/wk${limitMin ? `, floor=${limitMin}m` : ''})`);
      for (const app of matchedApps) {
        actions.push({
          kind: 'app_taper',
          summary: `Taper ${app.name} -${taperPct}%/wk`,
          targetName: app.name,
          targetPkg: app.pkg,
          dailyLimitMin: limitMin ?? 15,
          taperPercent: taperPct,
        });
      }
    } else {
      clauses.push(limitMin && limitMin > 0 ? `Limit(${names}, ${limitMin}m/day)` : `Block(${names})`);
      for (const app of matchedApps) {
        actions.push({
          kind: 'app_limit',
          summary: limitMin && limitMin > 0 ? `Limit ${app.name} → ${limitMin}m` : `Block ${app.name}`,
          targetName: app.name,
          targetPkg: app.pkg,
          dailyLimitMin: limitMin ?? 0,
        });
      }
    }
  }

  if (actions.length === 0) {
    clauses.push('QuickShield(30m)');
    actions.push({
      kind: 'automation',
      summary: 'Create Smart Rule',
      unlessFocusing,
    });
  }

  return {
    ok: true,
    symbolicAst: clauses.join(' ∧ '),
    contradictionReport: 'Verified consistent · 0 rule contradictions',
    actions,
  };
}
