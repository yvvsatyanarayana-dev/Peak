import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Clock, Shield } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import type { PlannerBlockCategory, TimetableBlock } from '@/types/models';
import { parseHHMM } from '@/utils/time';

interface WeekTimetableGridProps {
  blocks: TimetableBlock[];
  selectedDay: number;
  todayDay: number;
  nowMin: number;
  onSelectDay: (day: number) => void;
  onSelectBlock?: (block: TimetableBlock) => void;
}

type GridFilter = 'all' | 'shielded' | 'free';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const HOUR_PX = 42;
const COL_W = 104;
const COL_GAP = 5;
const GUTTER_W = 44;

function formatHourAxis(h: number): string {
  if (h === 0 || h === 24) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function formatDurationLabel(mins: number): string {
  if (mins >= 60) {
    const hrs = Math.round((mins / 60) * 10) / 10;
    return `${hrs}h`;
  }
  return `${Math.max(1, Math.round(mins))}m`;
}

export const WeekTimetableGrid: React.FC<WeekTimetableGridProps> = React.memo(
  function WeekTimetableGrid({ blocks, selectedDay, todayDay, nowMin, onSelectDay, onSelectBlock }) {
    const { theme, hapticTap } = usePeak();
    const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
    const [filter, setFilter] = useState<GridFilter>('all');

    useEffect(() => {
      const targetX = Math.max(0, todayDay * (COL_W + COL_GAP) - COL_W * 0.4);
      const t = setTimeout(() => {
        scrollRef.current?.scrollTo({ x: targetX, animated: false });
      }, 60);
      return () => clearTimeout(t);
    }, [todayDay]);

    const nowClockLabel = useMemo(() => {
      const hh = Math.floor(Math.max(0, nowMin) / 60) % 24;
      const mm = Math.floor(Math.max(0, nowMin) % 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }, [nowMin]);

    const filteredBlocks = useMemo(() => {
      if (filter === 'shielded') return blocks.filter((b) => b.autoBlock || b.autoPomodoro);
      if (filter === 'free') return blocks.filter((b) => !b.autoBlock && !b.autoPomodoro);
      return blocks;
    }, [blocks, filter]);

    const { startHour, endHour, byDay, dayMinutes, totalWeekMin, shieldedCount, conflictCount } = useMemo(() => {
      const grouped: TimetableBlock[][] = [[], [], [], [], [], [], []];
      const minsPerDay = [0, 0, 0, 0, 0, 0, 0];
      let minH = 6;
      let maxH = 22;
      let shielded = 0;

      for (const b of filteredBlocks) {
        if (b.day < 0 || b.day > 6) continue;
        grouped[b.day].push(b);
        if (b.autoBlock || b.autoPomodoro) shielded += 1;
        const sM = parseHHMM(b.startTime);
        const eM = parseHHMM(b.endTime);
        const dur = eM > sM ? eM - sM : 60;
        minsPerDay[b.day] += dur;
        const sH = Math.floor(sM / 60);
        const eH = Math.ceil((eM > sM ? eM : sM + 60) / 60);
        if (sH < minH) minH = sH;
        if (eH > maxH) maxH = Math.min(24, eH);
      }

      let conflicts = 0;
      for (let d = 0; d < 7; d++) {
        const list = grouped[d].sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime));
        for (let i = 0; i < list.length; i++) {
          const s1 = parseHHMM(list[i].startTime);
          const e1 = parseHHMM(list[i].endTime);
          for (let j = i + 1; j < list.length; j++) {
            const s2 = parseHHMM(list[j].startTime);
            const e2 = parseHHMM(list[j].endTime);
            if (s1 < e2 && s2 < e1) conflicts += 1;
          }
        }
      }

      return {
        startHour: minH,
        endHour: Math.max(minH + 4, maxH),
        byDay: grouped,
        dayMinutes: minsPerDay,
        totalWeekMin: minsPerDay.reduce((a, b) => a + b, 0),
        shieldedCount: shielded,
        conflictCount: conflicts,
      };
    }, [filteredBlocks]);

    const totalHours = endHour - startHour;
    const gridHeight = totalHours * HOUR_PX;
    const nowOffsetPx = ((nowMin - startHour * 60) / 60) * HOUR_PX;
    const showNowLine = nowOffsetPx >= 0 && nowOffsetPx <= gridHeight;

    const getCatStyle = (cat: PlannerBlockCategory, autoBlock: boolean, isLive: boolean) => {
      if (!autoBlock) {
        return {
          bg: theme.surfaceAlt,
          border: isLive ? theme.primary : theme.border,
          accent: theme.textMuted,
          fg: theme.textSecondary,
        };
      }
      switch (cat) {
        case 'study':
          return { bg: theme.primarySoft, border: theme.primary, accent: theme.primary, fg: theme.text };
        case 'lab':
          return { bg: theme.emeraldSoft, border: theme.emerald, accent: theme.emerald, fg: theme.emerald };
        case 'class':
          return { bg: theme.cyanSoft, border: theme.cyan, accent: theme.cyan, fg: theme.cyan };
        case 'work':
          return { bg: theme.amberSoft, border: theme.amber, accent: theme.amber, fg: theme.amber };
        default:
          return { bg: theme.surfaceAlt, border: theme.borderStrong, accent: theme.text, fg: theme.text };
      }
    };

    return (
      <View style={{ gap: 10 }}>
        {/* Summary & Quick Filter Strip */}
        <View style={styles.summaryRow}>
          <View style={styles.statsWrap}>
            <View style={[styles.statPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
              <Text style={[styles.statTxt, { color: theme.text }]}>
                {formatDurationLabel(totalWeekMin)}
              </Text>
              <Text style={[styles.statSub, { color: theme.textMuted }]}>WEEK</Text>
            </View>
            <View style={[styles.statPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
              <Text style={[styles.statTxt, { color: theme.primary }]}>{shieldedCount}</Text>
              <Text style={[styles.statSub, { color: theme.textMuted }]}>FOCUS</Text>
            </View>
            {conflictCount > 0 && (
              <View style={[styles.statPill, { backgroundColor: theme.amberSoft, borderColor: theme.amber }]}>
                <Text style={[styles.statTxt, { color: theme.amber }]}>{conflictCount}</Text>
                <Text style={[styles.statSub, { color: theme.amber }]}>OVERLAP</Text>
              </View>
            )}
          </View>

          <View style={[styles.filterGroup, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'shielded', label: 'Study' },
                { id: 'free', label: 'Free' },
              ] as const
            ).map((opt) => {
              const active = filter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    hapticTap('light');
                    setFilter(opt.id);
                  }}
                  style={[
                    styles.filterBtn,
                    active ? { backgroundColor: theme.primary } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTxt,
                      { color: active ? theme.primaryText : theme.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Scrollable 7-Day Grid with Sticky Hour Axis */}
        <View style={{ flexDirection: 'row' }}>
          {/* Sticky Left Time Axis */}
          <View style={{ width: GUTTER_W, paddingTop: 42 }}>
            {Array.from({ length: totalHours }).map((_, i) => {
              const h = startHour + i;
              return (
                <View key={h} style={{ height: HOUR_PX, justifyContent: 'flex-start', paddingRight: 6 }}>
                  <Text style={[styles.hourTxt, { color: theme.textMuted }]}>
                    {formatHourAxis(h)}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Horizontally Scrollable 7-Day Columns */}
          <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
            <View>
              {/* Day Headers */}
              <View style={styles.headerRow}>
                {DAYS.map((d, idx) => {
                  const isToday = idx === todayDay;
                  const isSel = idx === selectedDay;
                  const dayMin = dayMinutes[idx];
                  const count = byDay[idx].length;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => {
                        hapticTap('light');
                        onSelectDay(idx);
                      }}
                      style={[
                        styles.dayHeader,
                        {
                          width: COL_W,
                          marginRight: COL_GAP,
                          backgroundColor: isSel ? theme.primary : theme.surfaceAlt,
                          borderColor: isToday ? theme.emerald : isSel ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <View style={styles.dayHeaderTop}>
                        <Text
                          style={{
                            fontSize: 10.5,
                            fontWeight: '900',
                            letterSpacing: 0.4,
                            color: isSel ? theme.primaryText : isToday ? theme.emerald : theme.text,
                          }}
                        >
                          {d}
                        </Text>
                        {isToday && (
                          <View
                            style={[
                              styles.todayDot,
                              { backgroundColor: isSel ? theme.primaryText : theme.emerald },
                            ]}
                          />
                        )}
                      </View>
                      <Text
                        style={{
                          fontSize: 8.5,
                          fontWeight: '700',
                          color: isSel ? theme.primaryText : theme.textMuted,
                          opacity: isSel ? 0.82 : 1,
                        }}
                      >
                        {count > 0 ? `${formatDurationLabel(dayMin)} · ${count}` : 'Free'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Grid Columns */}
              <View style={{ flexDirection: 'row', height: gridHeight, marginTop: 6 }}>
                {DAYS.map((d, dayIdx) => {
                  const isToday = dayIdx === todayDay;
                  const isSel = dayIdx === selectedDay;
                  return (
                    <View
                      key={d}
                      style={[
                        styles.dayCol,
                        {
                          width: COL_W,
                          marginRight: COL_GAP,
                          height: gridHeight,
                          borderColor: theme.border,
                          backgroundColor: isSel
                            ? theme.isDark
                              ? 'rgba(255,255,255,0.035)'
                              : 'rgba(9,9,11,0.03)'
                            : isToday
                              ? theme.isDark
                                ? 'rgba(255,255,255,0.018)'
                                : 'rgba(9,9,11,0.015)'
                              : 'transparent',
                        },
                      ]}
                    >
                      {/* Hour & Half-Hour Grid Lines */}
                      {Array.from({ length: totalHours }).map((_, i) => (
                        <React.Fragment key={i}>
                          <View
                            style={{
                              position: 'absolute',
                              top: i * HOUR_PX,
                              left: 0,
                              right: 0,
                              height: StyleSheet.hairlineWidth,
                              backgroundColor: theme.border,
                            }}
                          />
                          <View
                            style={{
                              position: 'absolute',
                              top: i * HOUR_PX + HOUR_PX / 2,
                              left: 0,
                              right: 0,
                              height: StyleSheet.hairlineWidth,
                              backgroundColor: theme.border,
                              opacity: 0.35,
                            }}
                          />
                        </React.Fragment>
                      ))}

                      {(() => {
                        const dayList = byDay[dayIdx].map((b) => {
                          const sM = parseHHMM(b.startTime);
                          const eM = parseHHMM(b.endTime);
                          const effectiveEnd = eM > sM ? eM : endHour * 60;
                          return { b, sM, effectiveEnd };
                        });
                        return dayList.map(({ b, sM, effectiveEnd }) => {
                          const overlapping = dayList.filter(
                            (other) => other.sM < effectiveEnd && sM < other.effectiveEnd
                          );
                          const hasConflict = overlapping.length > 1;
                          const laneCount = Math.max(1, overlapping.length);
                          const laneIdx = Math.max(
                            0,
                            overlapping.findIndex((o) => o.b.id === b.id)
                          );
                          const lanePct = 100 / laneCount;
                          const top = Math.max(0, ((sM - startHour * 60) / 60) * HOUR_PX);
                          const height = Math.max(22, ((effectiveEnd - sM) / 60) * HOUR_PX - 2);
                          const isLive = isToday && nowMin >= sM && nowMin < effectiveEnd;
                          const st = getCatStyle(b.category, b.autoBlock, isLive);
                          const durationMin = Math.max(5, effectiveEnd - sM);
                          return (
                            <Pressable
                              key={b.id}
                              onPress={() => {
                                hapticTap('light');
                                if (onSelectBlock) onSelectBlock(b);
                                else onSelectDay(dayIdx);
                              }}
                              style={[
                                styles.blockPill,
                                {
                                  top,
                                  height,
                                  left: `${laneIdx * lanePct + 1.5}%`,
                                  width: `${lanePct - 3}%`,
                                  backgroundColor: st.bg,
                                  borderColor: hasConflict ? theme.amber : isLive ? theme.danger : st.border,
                                  borderWidth: hasConflict || isLive ? 1.5 : 1,
                                  borderLeftWidth: 3,
                                  borderLeftColor: hasConflict ? theme.amber : isLive ? theme.danger : st.accent,
                                },
                              ]}
                            >
                              <View style={styles.blockTopRow}>
                                <Text
                                  numberOfLines={height > 36 && !hasConflict ? 2 : 1}
                                  style={{ flex: 1, fontSize: 9.5, fontWeight: '800', color: st.fg, lineHeight: 11.5 }}
                                >
                                  {b.title}
                                </Text>
                                {hasConflict && (
                                  <View style={[styles.conflictBadge, { backgroundColor: theme.amber }]}>
                                    <Text style={styles.conflictTxt}>!</Text>
                                  </View>
                                )}
                              </View>

                              {height >= 34 && (
                                <View style={styles.blockMetaRow}>
                                  <Text
                                    numberOfLines={1}
                                    style={{ fontSize: 8, fontWeight: '700', color: st.fg, opacity: 0.78 }}
                                  >
                                    {isLive ? 'LIVE · ' : ''}
                                    {formatDurationLabel(durationMin)}
                                  </Text>
                                  {!hasConflict && (b.autoBlock || b.autoPomodoro) && (
                                    <View style={styles.iconStrip}>
                                      {b.autoBlock && <Shield size={8} color={st.fg} />}
                                      {b.autoPomodoro && <Clock size={8} color={st.fg} />}
                                    </View>
                                  )}
                                </View>
                              )}
                            </Pressable>
                          );
                        });
                      })()}

                      {/* Live Now Line */}
                      {isToday && showNowLine && (
                        <View
                          pointerEvents="none"
                          style={[
                            styles.nowLine,
                            { top: nowOffsetPx, backgroundColor: theme.danger },
                          ]}
                        >
                          <View style={[styles.nowHalo, { backgroundColor: theme.danger }]} />
                          <View style={[styles.nowDot, { backgroundColor: theme.danger }]} />
                          <View style={[styles.nowTag, { backgroundColor: theme.danger }]}>
                            <Text style={styles.nowTagTxt}>{nowClockLabel}</Text>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          </ScrollView>
        </View>

        {/* Legend Footer */}
        <View style={styles.legendRow}>
          {[
            { label: 'Study', color: theme.primary },
            { label: 'Lab', color: theme.emerald },
            { label: 'Class', color: theme.cyan },
            { label: 'Work', color: theme.amber },
            { label: 'Free', color: theme.textMuted },
          ].map((item) => (
            <View key={item.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: item.color }]} />
              <Text style={[styles.legendTxt, { color: theme.textMuted }]}>{item.label}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  statsWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  statTxt: { fontSize: 10.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statSub: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.4 },
  filterGroup: {
    flexDirection: 'row',
    borderRadius: 9,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  filterBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  filterTxt: { fontSize: 9.5, fontWeight: '800' },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  dayHeader: {
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  dayHeaderTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  todayDot: { width: 5, height: 5, borderRadius: 2.5 },
  hourTxt: {
    fontSize: 8.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  dayCol: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  blockPill: {
    position: 'absolute',
    borderRadius: 7,
    paddingHorizontal: 5,
    paddingVertical: 3,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  blockTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 2,
  },
  blockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    marginTop: 1,
  },
  iconStrip: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  conflictBadge: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  conflictTxt: {
    color: '#000000',
    fontSize: 8,
    fontWeight: '900',
    lineHeight: 10,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 10,
  },
  nowHalo: {
    position: 'absolute',
    left: -6,
    top: -5.2,
    width: 12,
    height: 12,
    borderRadius: 6,
    opacity: 0.25,
  },
  nowDot: {
    position: 'absolute',
    left: -3,
    top: -2.2,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  nowTag: {
    position: 'absolute',
    right: 3,
    top: -7,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  nowTagTxt: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  legendTxt: { fontSize: 9.5, fontWeight: '700' },
});
