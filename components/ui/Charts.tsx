import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { useNowMinBucket, usePeakTheme } from '@/context/PeakContext';
import { dayShortLabel, todayKey } from '@/utils/time';

interface WeeklyBarChartProps {
  data: { dateKey: string; focusMin: number; blocks: number }[];
  goalMin: number;
}

export const WeeklyBarChart: React.FC<WeeklyBarChartProps> = React.memo(function WeeklyBarChart({ data, goalMin }) {
  const { theme, hapticTap } = usePeakTheme();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const maxVal = Math.max(goalMin, ...data.map((d) => d.focusMin), 30);
  const width = 320;
  const height = 148;
  const padBottom = 26;
  const usableH = height - padBottom - 18;
  const slotW = width / 7;
  const barW = 24;
  const goalY = 18 + usableH * (1 - Math.min(1, goalMin / maxVal));
  const selectedDay = selectedIdx !== null ? data[selectedIdx] : null;

  return (
    <View style={styles.wrap}>
      {selectedDay && (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 10,
            backgroundColor: theme.surfaceAlt,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            marginBottom: 8,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '800', color: theme.text }}>
            {selectedDay.dateKey} ({dayShortLabel(selectedDay.dateKey).toUpperCase()})
          </Text>
          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, fontVariant: ['tabular-nums'] }}>
            {selectedDay.focusMin}m focused · {selectedDay.blocks} blocked
          </Text>
        </View>
      )}
      <View style={{ position: 'relative', width: '100%', height }}>
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          <Line
            x1={0}
            y1={goalY}
            x2={width}
            y2={goalY}
            stroke={theme.borderStrong}
            strokeWidth={1}
            strokeDasharray="4 4"
          />
          {data.map((d, i) => {
            const ratio = Math.min(1, d.focusMin / maxVal);
            const barH = Math.max(d.focusMin > 0 ? 8 : 2, ratio * usableH);
            const x = i * slotW + (slotW - barW) / 2;
            const y = 18 + usableH - barH;
            const metGoal = d.focusMin >= goalMin;
            const isSel = selectedIdx === i;
            return (
              <React.Fragment key={d.dateKey}>
                <Rect x={x} y={18} width={barW} height={usableH} rx={4} fill={theme.surfaceAlt} />
                <Rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={isSel ? theme.primary : metGoal ? theme.text : d.focusMin > 0 ? theme.textSecondary : theme.borderStrong}
                />
                {d.focusMin > 0 && (
                  <SvgText
                    x={x + barW / 2}
                    y={Math.max(11, y - 5)}
                    fontSize="9"
                    fontWeight="700"
                    fill={theme.text}
                    textAnchor="middle"
                  >
                    {d.focusMin}m
                  </SvgText>
                )}
                <SvgText
                  x={x + barW / 2}
                  y={height - 8}
                  fontSize="10"
                  fontWeight="700"
                  fill={isSel ? theme.text : theme.textMuted}
                  textAnchor="middle"
                >
                  {dayShortLabel(d.dateKey).toUpperCase()}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {data.map((d, i) => (
            <Pressable
              key={d.dateKey}
              accessibilityRole="button"
              accessibilityLabel={`${d.dateKey}: ${d.focusMin} minutes focused, ${d.blocks} blocked`}
              onPress={() => {
                hapticTap('light');
                setSelectedIdx((prev) => (prev === i ? null : i));
              }}
              style={{ flex: 1, height: '100%' }}
            />
          ))}
        </View>
      </View>
    </View>
  );
});

interface DistractionHeatmapProps {
  matrix: number[][];
  maxValue: number;
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const DAY_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DistractionHeatmap: React.FC<DistractionHeatmapProps> = React.memo(function DistractionHeatmap({ matrix, maxValue }) {
  const { theme, hapticTap } = usePeakTheme();
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number; val: number } | null>(null);
  const safeMax = Math.max(1, maxValue);

  return (
    <View>
      {selectedCell && (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 9,
            backgroundColor: theme.surfaceAlt,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            marginBottom: 8,
          }}
        >
          <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.text }}>
            {DAY_FULL[selectedCell.r]} · {String(selectedCell.c).padStart(2, '0')}:00–{String((selectedCell.c + 1) % 24).padStart(2, '0')}:00
          </Text>
          <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textSecondary }}>
            {selectedCell.val} shield event{selectedCell.val === 1 ? '' : 's'}
          </Text>
        </View>
      )}
      {matrix.map((row, rIdx) => (
        <View key={rIdx} style={styles.hmRow}>
          <Text style={[styles.hmDay, { color: theme.textMuted }]}>{DAY_LABELS[rIdx]}</Text>
          <View style={styles.hmCells}>
            {row.map((val, cIdx) => {
              const intensity = val === 0 ? 0 : Math.min(1, val / safeMax);
              const isSel = selectedCell?.r === rIdx && selectedCell?.c === cIdx;
              const bg = theme.isDark
                ? intensity === 0
                  ? '#171717'
                  : intensity < 0.35
                  ? '#3F3F46'
                  : intensity < 0.7
                  ? '#A1A1AA'
                  : '#FFFFFF'
                : intensity === 0
                ? '#F0F0F2'
                : intensity < 0.35
                ? '#D4D4D8'
                : intensity < 0.7
                ? '#52525B'
                : '#09090B';
              return (
                <Pressable
                  key={cIdx}
                  onPress={() => {
                    hapticTap('light');
                    setSelectedCell((prev) =>
                      prev?.r === rIdx && prev?.c === cIdx ? null : { r: rIdx, c: cIdx, val }
                    );
                  }}
                  style={[
                    styles.hmCell,
                    {
                      backgroundColor: bg,
                      borderWidth: isSel ? 1.5 : 0,
                      borderColor: isSel ? theme.primary : 'transparent',
                    },
                  ]}
                />
              );
            })}
          </View>
        </View>
      ))}
      <View style={styles.hmAxis}>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>00</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>06</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>12</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>18</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>23</Text>
      </View>
    </View>
  );
});

interface FocusTrendAreaChartProps {
  data: { dateKey: string; focusMin: number }[];
  goalMin: number;
}

export const FocusTrendAreaChart: React.FC<FocusTrendAreaChartProps> = React.memo(function FocusTrendAreaChart({ data, goalMin }) {
  const { theme } = usePeakTheme();
  const width = 320;
  const height = 132;
  const padX = 16;
  const padTop = 18;
  const padBottom = 24;
  const usableW = width - padX * 2;
  const usableH = height - padTop - padBottom;
  const maxVal = Math.max(goalMin, ...data.map((d) => d.focusMin), 30);

  const pts = data.map((d, i) => {
    const x = padX + (data.length > 1 ? (i / (data.length - 1)) * usableW : usableW / 2);
    const y = padTop + usableH * (1 - Math.min(1, d.focusMin / maxVal));
    return { x, y, val: d.focusMin, label: dayShortLabel(d.dateKey).slice(0, 1) };
  });

  const linePoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints = `${pts[0]?.x ?? padX},${padTop + usableH} ${linePoints} ${pts[pts.length - 1]?.x ?? width - padX},${padTop + usableH}`;

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line x1={padX} y1={padTop} x2={width - padX} y2={padTop} stroke={theme.border} strokeWidth={1} strokeDasharray="3 3" />
        <Line x1={padX} y1={padTop + usableH / 2} x2={width - padX} y2={padTop + usableH / 2} stroke={theme.border} strokeWidth={1} strokeDasharray="3 3" />
        <Line x1={padX} y1={padTop + usableH} x2={width - padX} y2={padTop + usableH} stroke={theme.borderStrong} strokeWidth={1} />
        <Polygon points={areaPoints} fill={theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(9,9,11,0.06)'} />
        <Polyline points={linePoints} fill="none" stroke={theme.text} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <React.Fragment key={i}>
            <Circle cx={p.x} cy={p.y} r={3.5} fill={theme.bg} stroke={theme.text} strokeWidth={2} />
            <SvgText
              x={p.x}
              y={height - 6}
              fontSize="9"
              fontWeight="700"
              fill={i === pts.length - 1 ? theme.text : theme.textMuted}
              textAnchor="middle"
            >
              {p.label}
            </SvgText>
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
});

interface DeflectionDonutChartProps {
  deflected: number;
  unlocked: number;
}

export const DeflectionDonutChart: React.FC<DeflectionDonutChartProps> = React.memo(function DeflectionDonutChart({ deflected, unlocked }) {
  const { theme } = usePeakTheme();
  const total = Math.max(0, deflected + unlocked);
  const rate = total === 0 ? 1 : deflected / total;
  const size = 96;
  const stroke = 9;
  const half = size / 2;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - rate);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}>
          <Circle cx={half} cy={half} r={r} stroke={theme.surfaceAlt} strokeWidth={stroke} fill="none" />
          <Circle
            cx={half}
            cy={half}
            r={r}
            stroke={theme.text}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${circ}`}
            strokeDashoffset={`${offset}`}
            strokeLinecap="butt"
          />
        </Svg>
        <Text style={{ fontSize: 20, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
          {total === 0 ? '—' : `${Math.round(rate * 100)}%`}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: theme.text }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>Deflected</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text, fontVariant: ['tabular-nums'] }}>{deflected}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: theme.borderStrong }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>Unlocked</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>{unlocked}</Text>
        </View>
        <Text style={{ fontSize: 10, fontWeight: '600', color: theme.textMuted }}>
          {total === 0 ? 'No blocked attempts yet' : `${total} total shield events`}
        </Text>
      </View>
    </View>
  );
});

interface HourlyProfileChartProps {
  matrix: number[][]; // 7 x 24
}

export const HourlyProfileChart: React.FC<HourlyProfileChartProps> = React.memo(function HourlyProfileChart({ matrix }) {
  const { theme } = usePeakTheme();
  const hourly = Array.from({ length: 24 }, (_, h) => matrix.reduce((acc, row) => acc + (row[h] ?? 0), 0));
  const maxVal = Math.max(1, ...hourly);
  const peakVal = Math.max(...hourly);

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 64, gap: 2 }}>
        {hourly.map((val, h) => {
          const pct = val === 0 ? 8 : Math.max(16, Math.round((val / maxVal) * 100));
          const isPeak = peakVal > 0 && val === peakVal;
          return (
            <View key={h} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
              <View
                style={{
                  width: '100%',
                  height: `${pct}%`,
                  borderRadius: 2,
                  backgroundColor: isPeak ? theme.text : val > 0 ? theme.textSecondary : theme.surfaceAlt,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={styles.hmAxis}>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>12A</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>6A</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>12P</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>6P</Text>
        <Text style={[styles.hmAxisLabel, { color: theme.textMuted }]}>11P</Text>
      </View>
    </View>
  );
});

interface ProjectBreakdownChartProps {
  projects: { id: string; name: string; totalFocusSec: number }[];
}

export const ProjectBreakdownChart: React.FC<ProjectBreakdownChartProps> = React.memo(function ProjectBreakdownChart({ projects }) {
  const { theme } = usePeakTheme();
  const { sorted, maxSec } = React.useMemo(() => {
    const s = [...projects].sort((a, b) => b.totalFocusSec - a.totalFocusSec).slice(0, 5);
    return { sorted: s, maxSec: Math.max(60, ...s.map((p) => p.totalFocusSec)) };
  }, [projects]);

  if (sorted.length === 0) {
    return (
      <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 12 }}>
        No projects logged yet — add projects in Pro Suite to track hours here.
      </Text>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      {sorted.map((p, idx) => {
        const min = Math.round(p.totalFocusSec / 60);
        const pct = Math.max(p.totalFocusSec > 0 ? 6 : 2, Math.round((p.totalFocusSec / maxSec) * 100));
        return (
          <View key={p.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                {p.name}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                {min}m
              </Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.surfaceAlt, overflow: 'hidden' }}>
              <View
                style={{
                  height: '100%',
                  width: `${pct}%`,
                  borderRadius: 3,
                  backgroundColor: idx === 0 ? theme.text : theme.textSecondary,
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
});

interface CleanScoreGaugeChartProps {
  score: number; // 0..100
  grade: string;
  label: string;
}

/**
 * Monochrome 180° hardware arc gauge for real-time Clean Phone Score (0..100).
 */
export const CleanScoreGaugeChart: React.FC<CleanScoreGaugeChartProps> = React.memo(
  function CleanScoreGaugeChart({ score, grade, label }) {
    const { theme } = usePeakTheme();
    const clamped = Math.max(0, Math.min(100, score));
    const r = 68;
    const cx = 90;
    const cy = 84;
    const halfCircumference = Math.PI * r;
    const dashOffset = halfCircumference * (1 - clamped / 100);
    const arcPath = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;

    const ticks = Array.from({ length: 11 }, (_, i) => {
      const angle = Math.PI + (Math.PI * i) / 10;
      const x1 = cx + (r - 10) * Math.cos(angle);
      const y1 = cy + (r - 10) * Math.sin(angle);
      const x2 = cx + (r - 4) * Math.cos(angle);
      const y2 = cy + (r - 4) * Math.sin(angle);
      return { x1, y1, x2, y2 };
    });

    return (
      <View style={styles.wrap}>
        <Svg width={180} height={102} viewBox="0 0 180 102">
          <Path d={arcPath} fill="none" stroke={theme.surfaceAlt} strokeWidth={10} strokeLinecap="round" />
          <Path
            d={arcPath}
            fill="none"
            stroke={theme.text}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${halfCircumference} ${halfCircumference}`}
            strokeDashoffset={dashOffset}
          />
          {ticks.map((t, i) => (
            <Line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={theme.borderStrong}
              strokeWidth={i % 5 === 0 ? 1.8 : 1}
            />
          ))}
          <SvgText x={cx} y={cy - 16} textAnchor="middle" fontSize="28" fontWeight="900" fill={theme.text}>
            {grade}
          </SvgText>
          <SvgText x={cx} y={cy + 2} textAnchor="middle" fontSize="11" fontWeight="800" fill={theme.textMuted}>
            {clamped} / 100
          </SvgText>
        </Svg>
        <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1.2, color: theme.textSecondary }}>
          {label.toUpperCase()}
        </Text>
      </View>
    );
  }
);

interface CumulativeFocusChartProps {
  data: { dateKey: string; focusMin: number }[];
}

/**
 * Monochrome cumulative 7-day focus climb curve built strictly from real session minutes.
 */
export const CumulativeFocusChart: React.FC<CumulativeFocusChartProps> = React.memo(
  function CumulativeFocusChart({ data }) {
    const { theme } = usePeakTheme();
    const width = 320;
    const height = 116;
    const padX = 24;
    const padTop = 18;
    const padBot = 24;

    let running = 0;
    const cumulative = data.map((d) => {
      running += d.focusMin;
      return { dateKey: d.dateKey, total: running };
    });
    const maxVal = Math.max(30, running);
    const stepX = cumulative.length > 1 ? (width - padX * 2) / (cumulative.length - 1) : 0;

    const pts = cumulative.map((d, i) => ({
      x: padX + i * stepX,
      y: height - padBot - (d.total / maxVal) * (height - padTop - padBot),
      total: d.total,
      label: dayShortLabel(d.dateKey),
    }));

    const linePts = pts.map((p) => `${p.x},${p.y}`).join(' ');
    const areaPts = `${padX},${height - padBot} ${linePts} ${pts[pts.length - 1]?.x ?? padX},${height - padBot}`;

    return (
      <View style={styles.wrap}>
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          <Line x1={padX} y1={padTop} x2={width - padX} y2={padTop} stroke={theme.border} strokeDasharray="3 4" strokeWidth={1} />
          <Line x1={padX} y1={height - padBot} x2={width - padX} y2={height - padBot} stroke={theme.borderStrong} strokeWidth={1} />
          <Polygon points={areaPts} fill={theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(9,9,11,0.07)'} />
          <Polyline points={linePts} fill="none" stroke={theme.text} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
          {pts.map((p, i) => (
            <React.Fragment key={i}>
              <Circle cx={p.x} cy={p.y} r={i === pts.length - 1 ? 4.2 : 2.8} fill={theme.text} />
              <SvgText x={p.x} y={height - 7} textAnchor="middle" fontSize="9" fontWeight="700" fill={theme.textMuted}>
                {p.label}
              </SvgText>
            </React.Fragment>
          ))}
        </Svg>
        <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textSecondary, marginTop: 4 }}>
          Cumulative 7-day focus: {(running / 60).toFixed(1)} hrs ({running} min)
        </Text>
      </View>
    );
  }
);

interface RadarAxis {
  label: string;
  value: number; // 0..1
}

interface DisciplineRadarChartProps {
  axes: RadarAxis[]; // 5 real-time axes
}

/**
 * 5-axis monochrome telemetry radar polygon built strictly from real focus data.
 */
export const DisciplineRadarChart: React.FC<DisciplineRadarChartProps> = React.memo(
  function DisciplineRadarChart({ axes }) {
    const { theme } = usePeakTheme();
    const size = 216;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 68;
    const count = Math.max(3, axes.length);

    const pointAt = (idx: number, ratio: number) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * idx) / count;
      return {
        x: cx + maxR * ratio * Math.cos(angle),
        y: cy + maxR * ratio * Math.sin(angle),
      };
    };

    const ringLevels = [0.33, 0.66, 1];
    const dataPoints = axes.map((a, i) => pointAt(i, Math.max(0.08, Math.min(1, a.value))));
    const polyStr = dataPoints.map((p) => `${p.x},${p.y}`).join(' ');

    return (
      <View style={styles.wrap}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {ringLevels.map((lvl) => {
            const pts = Array.from({ length: count }, (_, i) => {
              const p = pointAt(i, lvl);
              return `${p.x},${p.y}`;
            }).join(' ');
            return (
              <Polygon
                key={lvl}
                points={pts}
                fill="none"
                stroke={lvl === 1 ? theme.borderStrong : theme.border}
                strokeWidth={lvl === 1 ? 1.2 : 0.8}
                strokeDasharray={lvl === 1 ? undefined : '2 3'}
              />
            );
          })}
          {axes.map((_, i) => {
            const outer = pointAt(i, 1);
            return (
              <Line
                key={`spoke-${i}`}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={theme.border}
                strokeWidth={0.8}
              />
            );
          })}
          <Polygon
            points={polyStr}
            fill={theme.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(9,9,11,0.12)'}
            stroke={theme.text}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {dataPoints.map((p, i) => (
            <Circle key={`v-${i}`} cx={p.x} cy={p.y} r={3.5} fill={theme.text} />
          ))}
          {axes.map((a, i) => {
            const lbl = pointAt(i, 1.26);
            return (
              <SvgText
                key={`lbl-${i}`}
                x={lbl.x}
                y={lbl.y + 3}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill={theme.textSecondary}
              >
                {`${a.label} ${Math.round(a.value * 100)}%`}
              </SvgText>
            );
          })}
        </Svg>
      </View>
    );
  }
);

interface FocusVelocityMatrixProps {
  sessions: { startTime: number; elapsedSec: number }[];
  goalMin: number;
}

/**
 * 28-day real-time monochrome focus intensity matrix (4 weeks x 7 days).
 */
export const FocusVelocityMatrix: React.FC<FocusVelocityMatrixProps> = React.memo(
  function FocusVelocityMatrix({ sessions, goalMin }) {
    const { theme } = usePeakTheme();
    const nowMinBucket = useNowMinBucket();
    const goal = Math.max(15, goalMin);
    const now = new Date(nowMinBucket * 60_000);
    const dayTotals: Record<string, number> = {};
    for (const s of sessions) {
      const dt = new Date(s.startTime);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      dayTotals[key] = (dayTotals[key] ?? 0) + s.elapsedSec / 60;
    }

    const cells: { key: string; min: number; isToday: boolean }[] = [];
    for (let i = 27; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      cells.push({ key, min: dayTotals[key] ?? 0, isToday: i === 0 });
    }

    const activeDays = cells.filter((c) => c.min > 0).length;
    const cellColor = (min: number) => {
      if (min <= 0) return theme.surfaceAlt;
      const ratio = min / goal;
      if (ratio >= 1) return theme.text;
      if (ratio >= 0.65) return theme.isDark ? '#B2B2BC' : '#3F3F46';
      if (ratio >= 0.3) return theme.isDark ? '#686875' : '#A1A1AA';
      return theme.isDark ? '#3A3A44' : '#D4D4D8';
    };

    const rows = [cells.slice(0, 7), cells.slice(7, 14), cells.slice(14, 21), cells.slice(21, 28)];

    return (
      <View style={{ width: '100%', gap: 6 }}>
        {rows.map((week, wi) => (
          <View key={wi} style={{ flexDirection: 'row', gap: 6 }}>
            {week.map((c) => (
              <View
                key={c.key}
                style={{
                  flex: 1,
                  height: 22,
                  borderRadius: 5,
                  backgroundColor: cellColor(c.min),
                  borderWidth: c.isToday ? 1.5 : 0,
                  borderColor: c.isToday ? theme.text : 'transparent',
                }}
              />
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
          <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
            LAST 28 DAYS · {activeDays}/28 ACTIVE ({Math.round((activeDays / 28) * 100)}%)
          </Text>
          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>
            TODAY OUTLINED
          </Text>
        </View>
      </View>
    );
  }
);

interface MonthlyBarChartProps {
  monthlyMinutes: number[]; // 12 entries Jan..Dec
}

const MONTH_SHORT = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/**
 * 12-month real-time annual focus bar chart built strictly from current year sessions.
 */
export const MonthlyBarChart: React.FC<MonthlyBarChartProps> = React.memo(
  function MonthlyBarChart({ monthlyMinutes }) {
    const { theme } = usePeakTheme();
    const nowMinBucket = useNowMinBucket();
    const nowDt = new Date(nowMinBucket * 60_000);
    const maxVal = Math.max(60, ...monthlyMinutes);
    const totalMin = monthlyMinutes.reduce((a, b) => a + b, 0);
    const curMonth = nowDt.getMonth();

    return (
      <View style={{ width: '100%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 4 }}>
          {monthlyMinutes.map((m, idx) => {
            const pct = m <= 0 ? 6 : Math.max(14, Math.round((m / maxVal) * 100));
            const isCurrent = idx === curMonth;
            return (
              <View key={idx} style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
                <View
                  style={{
                    width: '100%',
                    height: `${pct}%`,
                    borderRadius: 3,
                    backgroundColor: isCurrent
                      ? theme.text
                      : m > 0
                      ? theme.textSecondary
                      : theme.surfaceAlt,
                  }}
                />
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 5 }}>
          {MONTH_SHORT.map((lbl, idx) => (
            <Text
              key={idx}
              style={{
                flex: 1,
                textAlign: 'center',
                fontSize: 8.5,
                fontWeight: idx === curMonth ? '900' : '700',
                color: idx === curMonth ? theme.text : theme.textMuted,
              }}
            >
              {lbl}
            </Text>
          ))}
        </View>
        <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textSecondary, marginTop: 6 }}>
          {nowDt.getFullYear()} total: {(totalMin / 60).toFixed(1)} hrs ({totalMin} min)
        </Text>
      </View>
    );
  }
);

export interface TaskAnalyticsChartProps {
  tasks: {
    id: string;
    status: 'todo' | 'doing' | 'waiting' | 'done';
    area: 'classes' | 'research' | 'career' | 'personal';
    dueDate: string;
    isTopThree: boolean;
    focusSecondsSpent: number;
  }[];
  today: string;
}

/**
 * Monochrome Bento task telemetry chart built strictly from real synced tasks.
 * Shows completion rate, status distribution bar, and per-area progress bars.
 */
export const TaskAnalyticsChart: React.FC<TaskAnalyticsChartProps> = React.memo(
  function TaskAnalyticsChart({ tasks, today }) {
    const { theme } = usePeakTheme();
    const { total, statusCounts, areaStats, overdue, top3Done, top3Total, completionPct } =
      React.useMemo(() => {
        const sc = { todo: 0, doing: 0, waiting: 0, done: 0 };
        const area: Record<'classes' | 'research' | 'career' | 'personal', { total: number; done: number; min: number }> = {
          classes: { total: 0, done: 0, min: 0 },
          research: { total: 0, done: 0, min: 0 },
          career: { total: 0, done: 0, min: 0 },
          personal: { total: 0, done: 0, min: 0 },
        };
        let od = 0;
        let t3d = 0;
        let t3t = 0;
        for (const t of tasks) {
          sc[t.status] += 1;
          const bucket = area[t.area];
          bucket.total += 1;
          if (t.status === 'done') bucket.done += 1;
          else if (t.dueDate && t.dueDate < today) od += 1;
          bucket.min += Math.round((t.focusSecondsSpent || 0) / 60);
          if (t.isTopThree) {
            t3t += 1;
            if (t.status === 'done') t3d += 1;
          }
        }
        return {
          total: tasks.length,
          statusCounts: sc,
          areaStats: area,
          overdue: od,
          top3Done: t3d,
          top3Total: t3t,
          completionPct: tasks.length > 0 ? Math.round((sc.done / tasks.length) * 100) : 0,
        };
      }, [tasks, today]);
    const statusSegments: { key: string; label: string; count: number; shade: string }[] = [
      { key: 'done', label: 'DONE', count: statusCounts.done, shade: theme.text },
      { key: 'doing', label: 'DOING', count: statusCounts.doing, shade: theme.isDark ? '#A1A1AA' : '#52525B' },
      { key: 'waiting', label: 'WAIT', count: statusCounts.waiting, shade: theme.isDark ? '#52525B' : '#A1A1AA' },
      { key: 'todo', label: 'TODO', count: statusCounts.todo, shade: theme.isDark ? '#27272A' : '#E4E4E7' },
    ];
    const areaRows: { key: 'classes' | 'research' | 'career' | 'personal'; label: string }[] = [
      { key: 'classes', label: 'CLASSES' },
      { key: 'research', label: 'RESEARCH' },
      { key: 'career', label: 'CAREER' },
      { key: 'personal', label: 'PERSONAL' },
    ];

    if (total === 0) {
      return (
        <View style={{ paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textMuted }}>
            Add tasks in Focus Suite or Study Hub to unlock task analytics.
          </Text>
        </View>
      );
    }

    return (
      <View style={{ width: '100%', gap: 12 }}>
        {/* Top KPI Row */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <Text style={{ fontSize: 28, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'], lineHeight: 30 }}>
              {completionPct}%
            </Text>
            <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.8, color: theme.textMuted }}>
              {statusCounts.done}/{total} COMPLETED
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 14, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                {overdue}
              </Text>
              <Text style={{ fontSize: 9, fontWeight: '700', letterSpacing: 0.6, color: theme.textMuted }}>
                OVERDUE
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 14, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                {top3Done}/{top3Total}
              </Text>
              <Text style={{ fontSize: 9, fontWeight: '700', letterSpacing: 0.6, color: theme.textMuted }}>
                TOP 3
              </Text>
            </View>
          </View>
        </View>

        {/* Proportional Status Strip */}
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2, backgroundColor: theme.surfaceAlt }}>
            {statusSegments.map((seg) =>
              seg.count > 0 ? (
                <View
                  key={seg.key}
                  style={{
                    flex: seg.count,
                    backgroundColor: seg.shade,
                    borderRadius: 2,
                  }}
                />
              ) : null
            )}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {statusSegments.map((seg) => (
              <View key={seg.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 6, height: 6, borderRadius: 1.5, backgroundColor: seg.shade }} />
                <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 0.5, color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                  {seg.label} {seg.count}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Per-Area Progress Bars */}
        <View style={{ gap: 7, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
          {areaRows.map((row) => {
            const st = areaStats[row.key];
            const ratio = st.total > 0 ? st.done / st.total : 0;
            return (
              <View key={row.key} style={{ gap: 3 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7, color: theme.textSecondary }}>
                    {row.label}
                  </Text>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                    {st.done}/{st.total}{st.min > 0 ? ` · ${st.min}m` : ''}
                  </Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.surfaceAlt, overflow: 'hidden' }}>
                  <View
                    style={{
                      width: `${Math.round(ratio * 100)}%`,
                      height: '100%',
                      backgroundColor: theme.text,
                      borderRadius: 3,
                    }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  }
);

export interface YearHeatmapChartProps {
  sessions: { startTime: number; elapsedSec: number; completed: boolean }[];
  blockEvents: { timestamp: number; unlocked: boolean }[];
  tasks: { dueDate: string; status: string }[];
  goalMin: number;
}

/**
 * GitHub-style 52-week monochrome focus contribution calendar.
 * 100% live from real sessions, blocks, and completed tasks. Tap any square to inspect that day.
 */
export const YearHeatmapChart: React.FC<YearHeatmapChartProps> = React.memo(
  function YearHeatmapChart({ sessions, blockEvents, tasks, goalMin }) {
    const { theme } = usePeakTheme();
    const nowMinBucket = useNowMinBucket();
    const nowDayKey = todayKey(new Date(nowMinBucket * 60_000));
    const [selectedKey, setSelectedKey] = React.useState<string | null>(null);

    const { weeks, dayDataMap, activeDays, totalYearMin } = React.useMemo(() => {
      const map = new Map<string, { focusMin: number; sessions: number; deflected: number; tasksDone: number }>();
      const ensure = (k: string) => {
        let cur = map.get(k);
        if (!cur) {
          cur = { focusMin: 0, sessions: 0, deflected: 0, tasksDone: 0 };
          map.set(k, cur);
        }
        return cur;
      };
      const toKey = (ms: number) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };

      for (const s of sessions) {
        const rec = ensure(toKey(s.startTime));
        rec.focusMin += Math.round(s.elapsedSec / 60);
        if (s.completed) rec.sessions += 1;
      }
      for (const ev of blockEvents) {
        if (!ev.unlocked) ensure(toKey(ev.timestamp)).deflected += 1;
      }
      for (const t of tasks) {
        if (t.status === 'done' && t.dueDate) ensure(t.dueDate).tasksDone += 1;
      }

      const today = new Date(`${nowDayKey}T12:00:00`);
      const totalCols = 52;
      const start = new Date(today);
      start.setDate(start.getDate() - (totalCols * 7 - 1));

      const cols: string[][] = [];
      let act = 0;
      let sumMin = 0;
      for (let w = 0; w < totalCols; w++) {
        const col: string[] = [];
        for (let d = 0; d < 7; d++) {
          const cur = new Date(start);
          cur.setDate(start.getDate() + w * 7 + d);
          const k = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
          col.push(k);
          const info = map.get(k);
          if (info && info.focusMin > 0) {
            act += 1;
            sumMin += info.focusMin;
          }
        }
        cols.push(col);
      }
      return { weeks: cols, dayDataMap: map, activeDays: act, totalYearMin: sumMin };
    }, [sessions, blockEvents, tasks, nowDayKey]);

    const levelColor = (min: number) => {
      const target = Math.max(25, goalMin);
      if (min <= 0) return theme.isDark ? '#18181B' : '#F4F4F5';
      const r = min / target;
      if (r < 0.3) return theme.isDark ? '#3F3F46' : '#D4D4D8';
      if (r < 0.65) return theme.isDark ? '#71717A' : '#A1A1AA';
      if (r < 1) return theme.isDark ? '#D4D4D8' : '#52525B';
      return theme.text;
    };

    const selected = selectedKey ? dayDataMap.get(selectedKey) : null;

    return (
      <View style={{ width: '100%', gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.textSecondary, fontVariant: ['tabular-nums'] }}>
            {activeDays} active days · {(totalYearMin / 60).toFixed(1)}h total
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Text style={{ fontSize: 8.5, fontWeight: '700', color: theme.textMuted }}>LESS</Text>
            {[0, 0.2, 0.5, 0.8, 1.1].map((lvl, i) => (
              <View
                key={i}
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: levelColor(lvl * Math.max(25, goalMin)),
                }}
              />
            ))}
            <Text style={{ fontSize: 8.5, fontWeight: '700', color: theme.textMuted }}>MORE</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 3 }}>
          {weeks.map((col, wIdx) => (
            <View key={wIdx} style={{ gap: 3 }}>
              {col.map((k) => {
                const info = dayDataMap.get(k);
                const isSel = selectedKey === k;
                return (
                  <Pressable
                    key={k}
                    accessibilityLabel={`Focus data for ${k}`}
                    onPress={() => setSelectedKey(isSel ? null : k)}
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      backgroundColor: levelColor(info?.focusMin ?? 0),
                      borderWidth: isSel ? 1.5 : 0,
                      borderColor: theme.text,
                    }}
                  />
                );
              })}
            </View>
          ))}
        </ScrollView>

        {selectedKey ? (
          <View
            style={{
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surfaceAlt,
              paddingVertical: 8,
              paddingHorizontal: 10,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
              {selectedKey}
            </Text>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textSecondary, fontVariant: ['tabular-nums'] }}>
              {selected?.focusMin ?? 0}m · {selected?.sessions ?? 0} sess · {selected?.deflected ?? 0} blk · {selected?.tasksDone ?? 0} task
            </Text>
          </View>
        ) : (
          <Text style={{ fontSize: 9.5, color: theme.textMuted }}>
            Tap any square to inspect that day’s focus, blocks, and completed tasks.
          </Text>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center' },
  hmRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4, gap: 6 },
  hmDay: { width: 12, fontSize: 10, fontWeight: '700' },
  hmCells: { flex: 1, flexDirection: 'row', gap: 2 },
  hmCell: { flex: 1, height: 11, borderRadius: 2 },
  hmAxis: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: 18, marginTop: 4 },
  hmAxisLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 0.6 },
});
