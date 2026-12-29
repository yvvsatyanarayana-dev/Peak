import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Clock, Crosshair, Shield } from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { parseHHMM, todayKey } from '@/utils/time';

interface LaneBlock {
  id: string;
  label: string;
  startMin: number;
  endMin: number;
  durationMin: number;
  clampedEndMin?: number;
  kind: 'focus' | 'timetable' | 'planner';
  shielded?: boolean;
  timeLabel: string;
}

function fmtMin(m: number): string {
  const clamped = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

function fmtHourShort(hr: number): string {
  if (hr === 0) return '12a';
  if (hr === 12) return '12p';
  return hr < 12 ? `${hr}a` : `${hr - 12}p`;
}

const LANE_LABEL_W = 54;
const RULER_H = 20;
const LANE_H = 30;
const LANE_GAP = 4;

export const BentoSwimlaneRibbon: React.FC = React.memo(function BentoSwimlaneRibbon() {
  const nowMinBucket = useNowMinBucket();
  const timer = usePeakTimerStatus();
  const { theme, db, hapticTap } = usePeak();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [zoom, setZoom] = useState<1 | 2 | 3>(2);
  const [selected, setSelected] = useState<LaneBlock | null>(null);

  const pxPerMin = zoom === 1 ? 0.65 : zoom === 2 ? 1.25 : 2.0;
  const trackWidth = Math.round(1440 * pxPerMin);

  const { nowMin, todayStr, todayDow } = useMemo(() => {
    const dt = new Date(nowMinBucket * 60_000);
    return {
      nowMin: dt.getHours() * 60 + dt.getMinutes(),
      todayStr: todayKey(dt),
      todayDow: dt.getDay(),
    };
  }, [nowMinBucket]);

  const scrollToNow = (animated = true) => {
    const x = Math.max(0, Math.round(nowMin * pxPerMin) - 110);
    scrollRef.current?.scrollTo({ x, animated });
  };

  useEffect(() => {
    const t = setTimeout(() => scrollToNow(false), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  const liveDoneMin = timer.isRunning && timer.phase === 'focus' ? timer.elapsedMin : 0;
  const liveRemMin = timer.isRunning && timer.phase === 'focus' ? timer.remMin : 0;

  const blocks = useMemo<LaneBlock[]>(() => {
    const out: LaneBlock[] = [];
    for (const s of db.sessions) {
      if (todayKey(new Date(s.startTime)) !== todayStr) continue;
      const sd = new Date(s.startTime);
      const startMin = sd.getHours() * 60 + sd.getMinutes();
      const durMin = Math.max(8, Math.round(s.elapsedSec / 60));
      const endMin = Math.min(1440, startMin + durMin);
      out.push({
        id: `sess_${s.id}`,
        label: s.label || 'Focus',
        startMin,
        endMin,
        durationMin: durMin,
        kind: 'focus',
        shielded: true,
        timeLabel: `${fmtMin(startMin)}–${fmtMin(endMin)} · ${durMin}m Focus`,
      });
    }
    if (timer.isRunning && timer.phase === 'focus') {
      const sMin = Math.max(0, nowMin - liveDoneMin);
      const eMin = Math.min(1440, nowMin + liveRemMin);
      const dur = Math.max(10, eMin - sMin);
      out.push({
        id: 'live_timer',
        label: timer.label || 'LIVE',
        startMin: sMin,
        endMin: sMin + dur,
        durationMin: dur,
        kind: 'focus',
        shielded: true,
        timeLabel: `${fmtMin(sMin)}–${fmtMin(eMin)} · Live Focus`,
      });
    }
    for (const b of db.timetableBlocks) {
      if (b.day !== todayDow) continue;
      const s = parseHHMM(b.startTime);
      const e = parseHHMM(b.endTime);
      const endMin = e > s ? e : 1440;
      const dur = e > s ? e - s : e + 1440 - s;
      out.push({
        id: `tt_${b.id}`,
        label: b.title,
        startMin: s,
        endMin,
        durationMin: dur,
        kind: 'timetable',
        shielded: !!(b.autoBlock || b.autoPomodoro),
        timeLabel: `${b.startTime}–${b.endTime} · Timetable`,
      });
    }
    for (const pb of db.timeBlocks) {
      if (pb.date !== todayStr) continue;
      const s = parseHHMM(pb.startTime);
      const e = parseHHMM(pb.endTime);
      const endMin = e > s ? e : 1440;
      const dur = e > s ? e - s : e + 1440 - s;
      out.push({
        id: `pb_${pb.id}`,
        label: pb.title,
        startMin: s,
        endMin,
        durationMin: dur,
        kind: 'planner',
        timeLabel: `${pb.startTime}–${pb.endTime} · Planner`,
      });
    }
    out.sort((a, b) => a.startMin - b.startMin);
    const nextStartByKind: Record<string, number> = {};
    for (let i = out.length - 1; i >= 0; i--) {
      const b = out[i];
      const nextS = nextStartByKind[b.kind];
      b.clampedEndMin = nextS !== undefined && nextS > b.startMin ? Math.min(b.endMin, nextS) : b.endMin;
      nextStartByKind[b.kind] = b.startMin;
    }
    return out;
  }, [db.sessions, db.timetableBlocks, db.timeBlocks, timer.isRunning, timer.phase, timer.label, liveDoneMin, liveRemMin, todayStr, todayDow, nowMin]);

  const curfewRanges = useMemo(() => {
    if (!db.settings.nightCurfewEnabled) return [];
    const s = parseHHMM(db.settings.nightCurfewStart ?? '23:00');
    const e = parseHHMM(db.settings.nightCurfewEnd ?? '07:00');
    if (s <= e) return [{ start: s, end: e }];
    return [
      { start: 0, end: e },
      { start: s, end: 1440 },
    ];
  }, [db.settings.nightCurfewEnabled, db.settings.nightCurfewStart, db.settings.nightCurfewEnd]);

  const activeNowBlock = useMemo(
    () => blocks.find((b) => nowMin >= b.startMin && nowMin < b.endMin) ?? null,
    [blocks, nowMin]
  );

  const trackHeight = RULER_H + LANE_H * 3 + LANE_GAP * 2 + 8;

  return (
    <Card style={{ gap: 10 }}>
      {/* Header Row */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <IndexLabel index="24H" label="TODAY'S TIMELINE" />
          <Text style={{ fontSize: 10.5, color: theme.textMuted, marginTop: 2 }} numberOfLines={1}>
            {activeNowBlock
              ? `Now: ${activeNowBlock.label} · ${fmtMin(nowMin)}`
              : `${blocks.length} block${blocks.length === 1 ? '' : 's'} today · Now ${fmtMin(nowMin)}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable
            onPress={() => {
              hapticTap('light');
              scrollToNow(true);
            }}
            style={[
              styles.zoomBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border, flexDirection: 'row', alignItems: 'center', gap: 4 },
            ]}
          >
            <Crosshair size={10} color={theme.primary} />
            <Text style={{ fontSize: 9.5, fontWeight: '900', color: theme.text }}>NOW</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setZoom((z) => (z === 1 ? 2 : z === 2 ? 3 : 1));
            }}
            style={[
              styles.zoomBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
            ]}
          >
            <Text style={{ fontSize: 9.5, fontWeight: '900', color: theme.text }}>{zoom}× ZOOM</Text>
          </Pressable>
        </View>
      </View>

      {/* Sticky Lane Labels + Scrollable Timeline */}
      <View
        style={[
          styles.timelineShell,
          {
            backgroundColor: theme.isDark ? '#07070A' : '#F4F4F8',
            borderColor: theme.border,
          },
        ]}
      >
        {/* Sticky Left Lane Headers */}
        <View
          style={[
            styles.laneLabelCol,
            {
              width: LANE_LABEL_W,
              borderRightColor: theme.border,
              backgroundColor: theme.isDark ? '#0B0B10' : '#ECECF2',
            },
          ]}
        >
          <View style={{ height: RULER_H, justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text style={[styles.laneHeaderTxt, { color: theme.textMuted }]}>TIME</Text>
          </View>
          {[
            { label: 'FOCUS', color: theme.primary },
            { label: 'TABLE', color: theme.emerald },
            { label: 'TASKS', color: theme.cyan },
          ].map((ln, idx) => (
            <View
              key={ln.label}
              style={{
                height: LANE_H,
                marginTop: idx === 0 ? 4 : LANE_GAP,
                justifyContent: 'center',
                paddingHorizontal: 6,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <View style={[styles.laneDot, { backgroundColor: ln.color }]} />
              <Text style={[styles.laneHeaderTxt, { color: theme.textSecondary, flex: 1 }]}>
                {ln.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Horizontally Scrollable 24H Lanes */}
        <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
          <View style={{ width: trackWidth, height: trackHeight, position: 'relative' }}>
            {/* Top Ruler Bar */}
            <View
              style={{
                height: RULER_H,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: theme.border,
              }}
            />

            {/* Lane Divider Lines */}
            {[0, 1, 2].map((i) => (
              <View
                key={`div_${i}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: RULER_H + 4 + i * (LANE_H + LANE_GAP) + LANE_H + LANE_GAP / 2,
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: theme.border,
                  opacity: i < 2 ? 0.55 : 0,
                }}
              />
            ))}

            {/* Curfew Zones */}
            {curfewRanges.map((cr, idx) => (
              <View
                key={`curfew_${idx}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: cr.start * pxPerMin,
                  width: Math.max(2, (cr.end - cr.start) * pxPerMin),
                  top: RULER_H,
                  bottom: 0,
                  backgroundColor: theme.dangerSoft,
                }}
              />
            ))}

            {/* Hour Ticks */}
            {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((hr) => (
              <View
                key={hr}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: hr * 60 * pxPerMin,
                  top: 0,
                  bottom: 0,
                  borderLeftWidth: StyleSheet.hairlineWidth,
                  borderLeftColor: theme.border,
                  paddingLeft: 4,
                  paddingTop: 4,
                }}
              >
                <Text style={{ fontSize: 8, fontWeight: '800', color: theme.textMuted }}>
                  {fmtHourShort(hr)}
                </Text>
              </View>
            ))}

            {/* Swimlane Blocks */}
            {blocks.map((blk) => {
              const left = blk.startMin * pxPerMin;
              const spanMin = (blk.clampedEndMin ?? blk.endMin) - blk.startMin;
              const width = Math.max(10, spanMin * pxPerMin - 2);
              const laneIdx = blk.kind === 'focus' ? 0 : blk.kind === 'timetable' ? 1 : 2;
              const top = RULER_H + 4 + laneIdx * (LANE_H + LANE_GAP) + 3;
              const isLive = nowMin >= blk.startMin && nowMin < blk.endMin;
              const isSel = selected?.id === blk.id;

              const bg =
                blk.kind === 'focus'
                  ? theme.primary
                  : blk.kind === 'timetable'
                    ? blk.shielded
                      ? theme.emeraldSoft
                      : theme.surfaceAlt
                    : theme.cyanSoft;
              const borderCol = isSel
                ? theme.text
                : isLive
                  ? theme.danger
                  : blk.kind === 'focus'
                    ? theme.primary
                    : blk.kind === 'timetable'
                      ? blk.shielded
                        ? theme.emerald
                        : theme.borderStrong
                      : theme.cyan;
              const fg = blk.kind === 'focus' ? theme.primaryText : theme.text;

              return (
                <Pressable
                  key={blk.id}
                  onPress={() => {
                    hapticTap('light');
                    setSelected((cur) => (cur?.id === blk.id ? null : blk));
                  }}
                  style={[
                    styles.blockPill,
                    {
                      left,
                      width,
                      top,
                      height: LANE_H - 6,
                      backgroundColor: bg,
                      borderColor: borderCol,
                      borderWidth: isLive || isSel ? 1.5 : 1,
                    },
                  ]}
                >
                  <Text numberOfLines={1} style={{ fontSize: 8.5, fontWeight: '800', color: fg }}>
                    {blk.label}
                  </Text>
                </Pressable>
              );
            })}

            {/* Live NOW Needle */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: nowMin * pxPerMin,
                top: 0,
                bottom: 0,
                width: 1.5,
                backgroundColor: theme.danger,
                zIndex: 10,
              }}
            >
              <View
                style={[
                  styles.nowCap,
                  { backgroundColor: theme.danger },
                ]}
              >
                <Text style={styles.nowCapTxt}>{fmtMin(nowMin)}</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.primary }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>FOCUS</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.emerald }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>STUDY</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.textMuted }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>FREE</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.cyan }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>TASKS</Text>
        </View>
        {db.settings.nightCurfewEnabled && (
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: theme.danger }]} />
            <Text style={[styles.legendTxt, { color: theme.danger }]}>CURFEW</Text>
          </View>
        )}
      </View>

      {selected && (
        <View
          style={[
            styles.selectedBar,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            {selected.shielded ? (
              <Shield size={12} color={theme.emerald} />
            ) : (
              <Clock size={12} color={theme.textMuted} />
            )}
            <Text style={{ fontSize: 12, fontWeight: '800', color: theme.text, flex: 1 }} numberOfLines={1}>
              {selected.label}
            </Text>
          </View>
          <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textMuted }}>
            {selected.timeLabel}
          </Text>
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  zoomBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, borderWidth: 1 },
  timelineShell: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  laneLabelCol: {
    borderRightWidth: 1,
    paddingBottom: 4,
  },
  laneDot: { width: 5, height: 5, borderRadius: 2.5 },
  laneHeaderTxt: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  blockPill: {
    position: 'absolute',
    borderRadius: 6,
    justifyContent: 'center',
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
  nowCap: {
    position: 'absolute',
    top: 2,
    left: -15,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  nowCapTxt: { color: '#FFFFFF', fontSize: 7.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  legendRow: { flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legendTxt: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  selectedBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
});
