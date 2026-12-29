import { Platform } from 'react-native';
import { FocusDatabaseSnapshot } from '@/services/database';
import { formatClockTime, todayKey } from '@/utils/time';

export type ReportPeriod = 'week' | 'month' | 'year';

export interface CleanPhoneGradeResult {
  grade: 'S' | 'A' | 'B' | 'C' | 'F';
  score: number;
  label: string;
  focusPct: number;
  deflectionBonus: number;
  unlockPenalty: number;
  scrollPenalty: number;
}

/**
 * Computes Peak's real-time Daily "Clean Phone" Grade (0..100 -> S/A/B/C/F)
 * strictly from real on-device activity.
 */
export function computeCleanPhoneGrade(params: {
  todayFocusMin: number;
  dailyGoalMin: number;
  todayDeflected: number;
  todayUnlocked: number;
  todayScrollEvents: number;
}): CleanPhoneGradeResult {
  const goal = Math.max(15, params.dailyGoalMin);
  const focusRatio = Math.min(1, params.todayFocusMin / goal);
  const focusPts = Math.round(focusRatio * 60);
  const deflectionBonus = Math.min(25, params.todayDeflected * 5);
  const baseDiscipline = 15;
  const unlockPenalty = Math.min(35, params.todayUnlocked * 7);
  const scrollPenalty = Math.min(20, Math.floor(params.todayScrollEvents / 150) * 5);

  const score = Math.max(
    0,
    Math.min(100, focusPts + deflectionBonus + baseDiscipline - unlockPenalty - scrollPenalty)
  );

  let grade: CleanPhoneGradeResult['grade'] = 'F';
  let label = 'Reset Tomorrow';
  if (score >= 92) {
    grade = 'S';
    label = 'Peak Discipline';
  } else if (score >= 78) {
    grade = 'A';
    label = 'Deep Focus Day';
  } else if (score >= 60) {
    grade = 'B';
    label = 'Solid Control';
  } else if (score >= 40) {
    grade = 'C';
    label = 'Mixed Signals';
  }

  return {
    grade,
    score,
    label,
    focusPct: Math.round(focusRatio * 100),
    deflectionBonus,
    unlockPenalty,
    scrollPenalty,
  };
}

/**
 * Prints raw HTML on Web inside a hidden isolated iframe so the browser
 * never prints the Expo app shell/dock UI.
 */
export function printHtmlOnWeb(html: string): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    }, 150);
    return true;
  } catch {
    return false;
  }
}

export interface PeriodAnalytics {
  period: ReportPeriod;
  focusMin: number;
  sessionsCount: number;
  completedCount: number;
  completionRate: number;
  activeDays: number;
  avgPerDayMin: number;
  deflected: number;
  unlocked: number;
  bestLabel: string;
  bestMin: number;
  monthlyTotals: number[]; // 12 months (Jan..Dec) in minutes for current year
}

/**
 * Computes real Week / Month / Year analytics strictly from on-device sessions & events.
 */
export function computePeriodAnalytics(
  db: FocusDatabaseSnapshot,
  period: ReportPeriod,
  liveFocusSec = 0
): PeriodAnalytics {
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();
  const startOfToday = new Date(curYear, curMonth, now.getDate()).getTime();
  const daysBack = period === 'week' ? 6 : period === 'month' ? 29 : 364;
  const cutoffMs = startOfToday - daysBack * 86_400_000;

  let focusSec = liveFocusSec;
  let sessionsCount = 0;
  let completedCount = 0;
  const activeDaySet = new Set<string>();
  const dayBuckets: Record<string, number> = {};
  const monthlySec = Array<number>(12).fill(0);
  if (liveFocusSec > 0) {
    monthlySec[curMonth] += liveFocusSec;
    const dk = todayKey(now);
    activeDaySet.add(dk);
    dayBuckets[dk] = (dayBuckets[dk] ?? 0) + liveFocusSec / 60;
  }

  const startOfMonthMs = new Date(curYear, curMonth, 1).getTime();
  const startOfYearMs = new Date(curYear, 0, 1).getTime();
  const endOfYearMs = new Date(curYear + 1, 0, 1).getTime();
  const minScanMs = Math.min(cutoffMs, startOfYearMs);

  for (const s of db.sessions) {
    if (s.startTime < minScanMs) continue;
    const dt = new Date(s.startTime);
    const inCurYear = s.startTime >= startOfYearMs && s.startTime < endOfYearMs;
    if (inCurYear) {
      monthlySec[dt.getMonth()] += s.elapsedSec;
    }
    const inPeriod =
      period === 'year'
        ? inCurYear
        : period === 'month'
        ? s.startTime >= startOfMonthMs && inCurYear && dt.getMonth() === curMonth
        : s.startTime >= cutoffMs;

    if (inPeriod) {
      focusSec += s.elapsedSec;
      sessionsCount += 1;
      if (s.completed) completedCount += 1;
      const dk = todayKey(dt);
      activeDaySet.add(dk);
      dayBuckets[dk] = (dayBuckets[dk] ?? 0) + s.elapsedSec / 60;
    }
  }

  let deflected = 0;
  let unlocked = 0;
  const eventMinMs = period === 'year' ? startOfYearMs : period === 'month' ? startOfMonthMs : cutoffMs;
  for (const ev of db.blockEvents) {
    if (ev.timestamp < eventMinMs) continue;
    if (period === 'year' && ev.timestamp >= endOfYearMs) continue;
    if (period === 'month' && new Date(ev.timestamp).getMonth() !== curMonth) continue;
    if (ev.unlocked) unlocked += 1;
    else deflected += 1;
  }

  const focusMin = Math.round(focusSec / 60);
  const divisor = period === 'week' ? 7 : period === 'month' ? Math.max(1, now.getDate()) : Math.max(1, activeDaySet.size);
  let bestEntry: [string, number] | undefined;
  let bestVal = -1;
  for (const key in dayBuckets) {
    if (dayBuckets[key] > bestVal) {
      bestVal = dayBuckets[key];
      bestEntry = [key, dayBuckets[key]];
    }
  }

  return {
    period,
    focusMin,
    sessionsCount,
    completedCount,
    completionRate: sessionsCount > 0 ? Math.round((completedCount / sessionsCount) * 100) : 0,
    activeDays: activeDaySet.size,
    avgPerDayMin: Math.round(focusMin / divisor),
    deflected,
    unlocked,
    bestLabel: bestEntry ? bestEntry[0] : 'N/A',
    bestMin: bestEntry ? Math.round(bestEntry[1]) : 0,
    monthlyTotals: monthlySec.map((sec) => Math.round(sec / 60)),
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export interface PdfReportInput {
  db: FocusDatabaseSnapshot;
  period: ReportPeriod;
  stats: {
    todayFocusMin: number;
    todayDeflected: number;
    todayUnlocked: number;
    totalFocusMin: number;
    totalDeflected: number;
    focusScore: number;
    weeklyDays: { dateKey: string; focusMin: number; blocks: number }[];
    topTriggerApp: { name: string; count: number } | null;
    peakTriggerHour: number | null;
    scrollAltitudeMeters: number;
  };
}

/**
 * Builds an executive, print-ready A4 monochrome PDF Study & Focus Report
 * for Week / Month / Year — 100% offline, with Web iframe isolation fix.
 */
export async function generateAdvancedStudyReportPdf({
  db,
  period,
  stats,
}: PdfReportInput): Promise<{ ok: boolean; message: string }> {
  const analytics = computePeriodAnalytics(db, period);
  const grade = computeCleanPhoneGrade({
    todayFocusMin: stats.todayFocusMin,
    dailyGoalMin: db.settings.dailyGoalMinutes,
    todayDeflected: stats.todayDeflected,
    todayUnlocked: stats.todayUnlocked,
    todayScrollEvents: db.settings.todayScrollEvents || 0,
  });

  const periodTitle =
    period === 'week' ? 'WEEKLY REPORT' : period === 'month' ? 'MONTHLY REPORT' : 'ANNUAL REPORT';

  const maxDayMin = Math.max(30, ...stats.weeklyDays.map((d) => d.focusMin));
  const svgBars = stats.weeklyDays
    .map((d, idx) => {
      const h = Math.max(4, Math.round((d.focusMin / maxDayMin) * 76));
      const x = 18 + idx * 66;
      const y = 90 - h;
      const shortDate = d.dateKey.slice(5);
      return `
        <rect x="${x}" y="${y}" width="38" height="${h}" rx="3" fill="#09090B" />
        <text x="${x + 19}" y="${y - 4}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#18181B">${d.focusMin}m</text>
        <text x="${x + 19}" y="106" text-anchor="middle" font-size="8.5" fill="#71717A">${escapeHtml(shortDate)}</text>
      `;
    })
    .join('');

  const maxMonthMin = Math.max(60, ...analytics.monthlyTotals);
  const monthlySvgBars = analytics.monthlyTotals
    .map((m, idx) => {
      const h = Math.max(3, Math.round((m / maxMonthMin) * 76));
      const x = 12 + idx * 39;
      const y = 90 - h;
      return `
        <rect x="${x}" y="${y}" width="26" height="${h}" rx="3" fill="${m > 0 ? '#09090B' : '#E4E4E7'}" />
        <text x="${x + 13}" y="${y - 4}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#52525B">${m > 0 ? `${(m / 60).toFixed(1)}h` : ''}</text>
        <text x="${x + 13}" y="106" text-anchor="middle" font-size="8" font-weight="700" fill="#71717A">${MONTH_NAMES[idx]}</text>
      `;
    })
    .join('');

  const doneTasks = db.plannerTasks.filter((t) => t.status === 'done').length;
  const openTasks = db.plannerTasks.filter((t) => t.status !== 'done').length;
  const thesisDone = db.thesisChapters.filter((c) => c.done).length;
  const thesisTotal = db.thesisChapters.length;
  const readDone = db.readingList.filter((r) => r.status === 'done').length;
  const totalApps = db.applications.length;
  const interviews = db.applications.filter((a) => a.status === 'interview' || a.status === 'offer').length;

  const recentIntentions = db.blockEvents
    .filter((ev) => ev.unlocked && ev.reason && ev.reason.trim().length > 0)
    .slice(0, 8);

  const taskStatus = { todo: 0, doing: 0, waiting: 0, done: 0 };
  const taskArea: Record<'classes' | 'research' | 'career' | 'personal', { total: number; done: number; min: number }> = {
    classes: { total: 0, done: 0, min: 0 },
    research: { total: 0, done: 0, min: 0 },
    career: { total: 0, done: 0, min: 0 },
    personal: { total: 0, done: 0, min: 0 },
  };
  const todayStr = todayKey();
  let taskOverdue = 0;
  let taskTop3Done = 0;
  let taskTop3Total = 0;
  let taskFocusLoggedMin = 0;
  for (const t of db.plannerTasks) {
    taskStatus[t.status] += 1;
    const b = taskArea[t.area];
    b.total += 1;
    if (t.status === 'done') b.done += 1;
    else if (t.dueDate && t.dueDate < todayStr) taskOverdue += 1;
    const mins = Math.round((t.focusSecondsSpent || 0) / 60);
    b.min += mins;
    taskFocusLoggedMin += mins;
    if (t.isTopThree) {
      taskTop3Total += 1;
      if (t.status === 'done') taskTop3Done += 1;
    }
  }
  const taskTotal = db.plannerTasks.length;
  const taskDonePct = taskTotal > 0 ? Math.round((taskStatus.done / taskTotal) * 100) : 0;
  const taskChartSvg = (() => {
    if (taskTotal === 0) return '';
    const barW = 500;
    const segs = [
      { label: 'DONE', count: taskStatus.done, fill: '#09090B' },
      { label: 'DOING', count: taskStatus.doing, fill: '#52525B' },
      { label: 'WAIT', count: taskStatus.waiting, fill: '#A1A1AA' },
      { label: 'TODO', count: taskStatus.todo, fill: '#E4E4E7' },
    ];
    let x = 0;
    const stackedRects = segs
      .filter((s) => s.count > 0)
      .map((s) => {
        const w = (s.count / taskTotal) * barW;
        const r = `<rect x="${x.toFixed(1)}" y="0" width="${Math.max(2, w - 1).toFixed(1)}" height="16" rx="2" fill="${s.fill}"/>`;
        x += w;
        return r;
      })
      .join('');
    const legendItems = segs
      .map(
        (s, i) =>
          `<rect x="${i * 125}" y="24" width="8" height="8" rx="1.5" fill="${s.fill}"/>` +
          `<text x="${i * 125 + 12}" y="31" font-size="8.5" font-weight="800" fill="#52525B">${s.label} ${s.count}</text>`
      )
      .join('');
    const areas: { key: 'classes' | 'research' | 'career' | 'personal'; label: string }[] = [
      { key: 'classes', label: 'CLASSES' },
      { key: 'research', label: 'RESEARCH' },
      { key: 'career', label: 'CAREER' },
      { key: 'personal', label: 'PERSONAL' },
    ];
    const areaBars = areas
      .map((a, idx) => {
        const st = taskArea[a.key];
        const y = 48 + idx * 18;
        const fillW = st.total > 0 ? Math.round((st.done / st.total) * 320) : 0;
        return (
          `<text x="0" y="${y + 8}" font-size="8" font-weight="800" fill="#52525B">${a.label}</text>` +
          `<rect x="78" y="${y}" width="320" height="9" rx="2" fill="#E4E4E7"/>` +
          `<rect x="78" y="${y}" width="${fillW}" height="9" rx="2" fill="#09090B"/>` +
          `<text x="408" y="${y + 8}" font-size="8" font-weight="800" fill="#09090B">${st.done}/${st.total}${st.min > 0 ? ` · ${st.min}m` : ''}</text>`
        );
      })
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${barW} 124" style="width:100%;height:auto;">${stackedRects}${legendItems}${areaBars}</svg>`;
  })();

  const topTasksRows = db.plannerTasks
    .slice(0, 10)
    .map(
      (t) => `
      <tr>
        <td>${escapeHtml(t.title)}${t.isTopThree ? ' <span style="font-size:8px;font-weight:900;">[TOP 3]</span>' : ''}</td>
        <td>${escapeHtml(t.area.toUpperCase())}</td>
        <td>${escapeHtml(t.priority.toUpperCase())}</td>
        <td>${escapeHtml(t.dueDate)}</td>
        <td>${Math.round((t.focusSecondsSpent || 0) / 60)}m</td>
        <td style="font-weight:700;">${escapeHtml(t.status.toUpperCase())}</td>
      </tr>`
    )
    .join('');

  const intentionRows = recentIntentions
    .map(
      (ev) => `
      <tr>
        <td>${escapeHtml(ev.itemName)}</td>
        <td>${escapeHtml(ev.reason)}</td>
        <td>${escapeHtml(
          formatClockTime(ev.timestamp, db.settings.timeFormat === '24h' ? '24h' : '12h')
        )}</td>
      </tr>`
    )
    .join('');

  const reportDate = todayKey();
  const peakHourStr =
    stats.peakTriggerHour === null
      ? 'N/A'
      : `${stats.peakTriggerHour % 12 === 0 ? 12 : stats.peakTriggerHour % 12}:00 ${
          stats.peakTriggerHour >= 12 ? 'PM' : 'AM'
        }`;

  const monthlyTableRows =
    period === 'year'
      ? (() => {
          const yrTotal = Math.max(1, analytics.monthlyTotals.reduce((a, b) => a + b, 0));
          return MONTH_NAMES.map((mName, idx) => {
            const mins = analytics.monthlyTotals[idx];
            if (mins === 0) return '';
            const pct = Math.round((mins / yrTotal) * 100);
            return `<tr><td style="font-weight:700;">${mName} ${new Date().getFullYear()}</td><td>${(mins / 60).toFixed(1)} hrs</td><td>${mins} min</td><td>${pct}%</td></tr>`;
          })
            .filter(Boolean)
            .join('');
        })()
      : '';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #09090B;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
      line-height: 1.4;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2.5px solid #09090B;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand { font-size: 26px; font-weight: 900; letter-spacing: 4px; }
    .sub { font-size: 10px; color: #52525B; margin-top: 2px; letter-spacing: 1px; font-weight: 700; }
    .gradeBox {
      background: #09090B;
      color: #FFFFFF;
      border-radius: 8px;
      padding: 8px 16px;
      text-align: center;
    }
    .gradeLetter { font-size: 26px; font-weight: 900; line-height: 1; }
    .gradeSub { font-size: 8px; letter-spacing: 1.2px; opacity: 0.85; margin-top: 2px; }
    .grid { display: flex; gap: 8px; margin-bottom: 14px; }
    .kpi {
      flex: 1;
      border: 1px solid #D4D4D8;
      background: #FAFAFA;
      border-radius: 8px;
      padding: 10px;
    }
    .kpiLabel { font-size: 8px; font-weight: 800; letter-spacing: 1.1px; color: #71717A; }
    .kpiVal { font-size: 18px; font-weight: 900; margin-top: 3px; }
    .sectionTitle {
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 1.4px;
      text-transform: uppercase;
      border-bottom: 1px solid #E4E4E7;
      padding-bottom: 4px;
      margin: 16px 0 8px;
    }
    .chartBox {
      border: 1px solid #E4E4E7;
      border-radius: 8px;
      padding: 10px;
      background: #FAFAFA;
      margin-bottom: 10px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th {
      text-align: left;
      font-size: 8px;
      letter-spacing: 0.9px;
      color: #71717A;
      border-bottom: 1px solid #D4D4D8;
      padding: 5px 4px;
    }
    td { border-bottom: 1px solid #F4F4F5; padding: 6px 4px; }
    .metaNote { font-size: 9.5px; color: #52525B; margin-top: 6px; }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #D4D4D8;
      font-size: 8.5px;
      color: #71717A;
      display: flex;
      justify-content: space-between;
      letter-spacing: 1px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">PEAK</div>
      <div class="sub">${escapeHtml(periodTitle)} · ${escapeHtml(reportDate)} · ${escapeHtml(db.semesterConfig.name)}</div>
    </div>
    <div class="gradeBox">
      <div class="gradeLetter">${grade.grade}</div>
      <div class="gradeSub">CLEAN PHONE · ${grade.score}/100</div>
    </div>
  </div>

  <div class="grid">
    <div class="kpi"><div class="kpiLabel">${escapeHtml(period.toUpperCase())} FOCUS</div><div class="kpiVal">${(analytics.focusMin / 60).toFixed(1)}h</div></div>
    <div class="kpi"><div class="kpiLabel">AVG / DAY</div><div class="kpiVal">${analytics.avgPerDayMin}m</div></div>
    <div class="kpi"><div class="kpiLabel">ACTIVE DAYS</div><div class="kpiVal">${analytics.activeDays}</div></div>
    <div class="kpi"><div class="kpiLabel">COMPLETION</div><div class="kpiVal">${analytics.completionRate}%</div></div>
  </div>

  <div class="grid">
    <div class="kpi"><div class="kpiLabel">DEFLECTED</div><div class="kpiVal">${analytics.deflected}</div></div>
    <div class="kpi"><div class="kpiLabel">TEMP UNLOCKS</div><div class="kpiVal">${analytics.unlocked}</div></div>
    <div class="kpi"><div class="kpiLabel">BEST DAY</div><div class="kpiVal" style="font-size:13px;">${escapeHtml(analytics.bestLabel)} (${analytics.bestMin}m)</div></div>
    <div class="kpi"><div class="kpiLabel">STREAK</div><div class="kpiVal">${db.streak.current}d</div></div>
  </div>

  <div class="sectionTitle">7-Day Daily Output</div>
  <div class="chartBox">
    <svg width="100%" viewBox="0 0 490 114" xmlns="http://www.w3.org/2000/svg">
      <line x1="12" y1="90" x2="478" y2="90" stroke="#D4D4D8" stroke-width="1" />
      ${svgBars}
    </svg>
  </div>

  <div class="sectionTitle">${new Date().getFullYear()} Monthly Focus Output (12 Months)</div>
  <div class="chartBox">
    <svg width="100%" viewBox="0 0 490 114" xmlns="http://www.w3.org/2000/svg">
      <line x1="8" y1="90" x2="482" y2="90" stroke="#D4D4D8" stroke-width="1" />
      ${monthlySvgBars}
    </svg>
    <div class="metaNote">
      Lifetime Focus: <strong>${(stats.totalFocusMin / 60).toFixed(1)}h</strong> ·
      Top Distraction: <strong>${escapeHtml(stats.topTriggerApp ? `${stats.topTriggerApp.name} (${stats.topTriggerApp.count}×)` : 'None')}</strong> ·
      Peak Risk Hour: <strong>${escapeHtml(peakHourStr)}</strong> ·
      Scroll Altitude: <strong>${stats.scrollAltitudeMeters}m</strong>
    </div>
  </div>

  <div class="sectionTitle">Research, Study &amp; Career Snapshot</div>
  <div class="grid">
    <div class="kpi"><div class="kpiLabel">TASKS DONE</div><div class="kpiVal">${doneTasks}/${doneTasks + openTasks}</div></div>
    <div class="kpi"><div class="kpiLabel">THESIS</div><div class="kpiVal">${thesisDone}/${thesisTotal}</div></div>
    <div class="kpi"><div class="kpiLabel">READING</div><div class="kpiVal">${readDone}/${db.readingList.length}</div></div>
    <div class="kpi"><div class="kpiLabel">APPLICATIONS</div><div class="kpiVal">${totalApps} (${interviews} INT)</div></div>
  </div>

  ${
    monthlyTableRows
      ? `<div class="sectionTitle">Monthly Breakdown (${new Date().getFullYear()})</div>
         <table>
           <thead><tr><th>MONTH</th><th>HOURS</th><th>MINUTES</th><th>SHARE</th></tr></thead>
           <tbody>${monthlyTableRows}</tbody>
         </table>`
      : ''
  }

  ${
    taskTotal > 0
      ? `<div class="sectionTitle">Task Execution &amp; Analytics (Synced: Focus Suite + Study Hub)</div>
         <div class="grid">
           <div class="kpi"><div class="kpiLabel">COMPLETION</div><div class="kpiVal">${taskDonePct}%</div></div>
           <div class="kpi"><div class="kpiLabel">DONE / TOTAL</div><div class="kpiVal">${taskStatus.done}/${taskTotal}</div></div>
           <div class="kpi"><div class="kpiLabel">OVERDUE</div><div class="kpiVal">${taskOverdue}</div></div>
           <div class="kpi"><div class="kpiLabel">TOP 3 DONE</div><div class="kpiVal">${taskTop3Done}/${taskTop3Total}</div></div>
           <div class="kpi"><div class="kpiLabel">LOGGED</div><div class="kpiVal">${taskFocusLoggedMin}m</div></div>
         </div>
         <div class="chartBox">${taskChartSvg}</div>
         <table>
           <thead><tr><th>TASK</th><th>AREA</th><th>PRIORITY</th><th>DUE</th><th>LOGGED</th><th>STATUS</th></tr></thead>
           <tbody>${topTasksRows}</tbody>
         </table>`
      : ''
  }

  ${
    intentionRows
      ? `<div class="sectionTitle">Intention Log Audit (Temp Unlocks)</div>
         <table>
           <thead><tr><th>APP</th><th>STATED REASON</th><th>TIME</th></tr></thead>
           <tbody>${intentionRows}</tbody>
         </table>`
      : ''
  }

  <div class="footer">
    <span>PEAK OFFLINE FOCUS ENGINE · ${escapeHtml(periodTitle)}</span>
    <span>100% ON-DEVICE · ZERO CLOUD TRACKING</span>
  </div>
</body>
</html>`;

  if (Platform.OS === 'web') {
    const ok = printHtmlOnWeb(html);
    if (!ok) {
      const Print = await import('expo-print');
      await Print.printAsync({ html });
    }
    return { ok: true, message: 'Opened clean printable PDF report.' };
  }

  const Print = await import('expo-print');
  const Sharing = await import('expo-sharing');
  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `Peak ${periodTitle} (${reportDate})`,
      UTI: 'com.adobe.pdf',
    });
  }
  return { ok: true, message: `${periodTitle} PDF generated offline.` };
}
