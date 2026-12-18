import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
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

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const HOUR_PX = 34;
const COL_W = 88;

export const WeekTimetableGrid: React.FC<WeekTimetableGridProps> = React.memo(
  function WeekTimetableGrid({ blocks, selectedDay, todayDay, nowMin, onSelectDay, onSelectBlock }) {
    const { theme, hapticTap } = useFocusLock();

    const formatDurationLabel = (mins: number) => {
      if (mins >= 60) {
        const hrs = Math.round((mins / 60) * 10) / 10;
        return `${hrs}h`;
      }
      return `${Math.max(1, Math.round(mins))}m`;
    };

    const nowClockLabel = useMemo(() => {
      const hh = Math.floor(Math.max(0, nowMin) / 60) % 24;
      const mm = Math.floor(Math.max(0, nowMin) % 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }, [nowMin]);

    const { startHour, endHour, byDay } = useMemo(() => {
      const grouped: TimetableBlock[][] = [[], [], [], [], [], [], []];
      let minH = 6;
      let maxH = 22;
      for (const b of blocks) {
        if (b.day < 0 || b.day > 6) continue;
        grouped[b.day].push(b);
        const sH = Math.floor(parseHHMM(b.startTime) / 60);
        const eH = Math.ceil(parseHHMM(b.endTime) / 60);
        if (sH < minH) minH = sH;
        if (eH > maxH && eH > sH) maxH = Math.min(24, eH);
      }
      return { startHour: minH, endHour: Math.max(minH + 4, maxH), byDay: grouped };
    }, [blocks]);

    const totalHours = endHour - startHour;
    const gridHeight = totalHours * HOUR_PX;
    const nowOffsetPx = ((nowMin - startHour * 60) / 60) * HOUR_PX;
    const showNowLine = nowOffsetPx >= 0 && nowOffsetPx <= gridHeight;

    const getCatStyle = (cat: PlannerBlockCategory, autoBlock: boolean) => {
      if (!autoBlock) {
        return {
          bg: theme.surfaceAlt,
          border: theme.border,
          fg: theme.textMuted,
        };
      }
      switch (cat) {
        case 'study':
          return { bg: theme.primary, border: theme.primary, fg: theme.primaryText };
        case 'lab':
          return { bg: theme.emeraldSoft, border: theme.emerald, fg: theme.emerald };
        case 'class':
          return { bg: theme.cyanSoft, border: theme.cyan, fg: theme.cyan };
        case 'work':
          return { bg: theme.amberSoft, border: theme.amber, fg: theme.amber };
        default:
          return { bg: theme.surfaceAlt, border: theme.borderStrong, fg: theme.text };
      }
    };

    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          {/* Header Row */}
          <View style={styles.headerRow}>
            <View style={{ width: 40 }} />
            {DAYS.map((d, idx) => {
              const isToday = idx === todayDay;
              const isSel = idx === selectedDay;
              return (
                <Pressable
                  key={d}
                  onPress={() => onSelectDay(idx)}
                  style={[
                    styles.dayHeader,
                    {
                      width: COL_W,
                      backgroundColor: isSel ? theme.primary : theme.surfaceAlt,
                      borderColor: isToday ? theme.emerald : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '900',
                      color: isSel ? theme.primaryText : isToday ? theme.emerald : theme.textSecondary,
                    }}
                  >
                    {d}{isToday ? ' ·' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Grid Body */}
          <View style={{ flexDirection: 'row', height: gridHeight, marginTop: 6 }}>
            {/* Hour Gutter */}
            <View style={{ width: 40 }}>
              {Array.from({ length: totalHours }).map((_, i) => {
                const h = startHour + i;
                return (
                  <View key={h} style={{ height: HOUR_PX, justifyContent: 'flex-start' }}>
                    <Text style={[styles.hourTxt, { color: theme.textMuted }]}>
                      {String(h).padStart(2, '0')}:00
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* 7 Day Columns */}
            {DAYS.map((d, dayIdx) => {
              const isToday = dayIdx === todayDay;
              return (
                <View
                  key={d}
                  style={[
                    styles.dayCol,
                    {
                      width: COL_W,
                      height: gridHeight,
                      borderColor: theme.border,
                      backgroundColor: isToday
                        ? theme.isDark
                          ? 'rgba(255,255,255,0.025)'
                          : 'rgba(9,9,11,0.02)'
                        : 'transparent',
                    },
                  ]}
                >
                  {Array.from({ length: totalHours }).map((_, i) => (
                    <View
                      key={i}
                      style={{
                        position: 'absolute',
                        top: i * HOUR_PX,
                        left: 0,
                        right: 0,
                        height: StyleSheet.hairlineWidth,
                        backgroundColor: theme.border,
                      }}
                    />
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
                      const height = Math.max(18, ((effectiveEnd - sM) / 60) * HOUR_PX - 2);
                      const st = getCatStyle(b.category, b.autoBlock);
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
                              borderColor: hasConflict ? theme.amber : st.border,
                              borderWidth: hasConflict ? 1.5 : 1,
                            },
                          ]}
                        >
                          <View style={styles.blockTopRow}>
                            <Text
                              numberOfLines={height > 30 && !hasConflict ? 2 : 1}
                              style={{ flex: 1, fontSize: 9, fontWeight: '800', color: st.fg, lineHeight: 11 }}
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
                            <Text style={{ fontSize: 8, fontWeight: '700', color: st.fg, opacity: 0.78, marginTop: 1 }}>
                              {formatDurationLabel(durationMin)}
                            </Text>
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
    );
  }
);

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dayHeader: {
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourTxt: { fontSize: 9, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dayCol: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    marginRight: 4,
    position: 'relative',
  },
  blockPill: {
    position: 'absolute',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  blockTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 2,
  },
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
    right: 2,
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
});
