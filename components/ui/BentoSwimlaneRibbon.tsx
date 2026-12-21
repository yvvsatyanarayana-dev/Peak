import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { parseHHMM, todayKey } from '@/utils/time';

interface LaneBlock {
  id: string;
  label: string;
  startMin: number;
  endMin: number;
  kind: 'focus' | 'timetable' | 'planner';
  timeLabel: string;
}

function fmtMin(m: number): string {
  const clamped = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

export const BentoSwimlaneRibbon: React.FC = React.memo(function BentoSwimlaneRibbon() {
  const { theme, db, timer, nowMs, hapticTap } = usePeak();
  const [zoom, setZoom] = useState<1 | 2>(1);
  const [selected, setSelected] = useState<LaneBlock | null>(null);

  const pxPerMin = zoom === 2 ? 0.9 : 0.48;
  const trackWidth = Math.round(1440 * pxPerMin);

  const dt = new Date(nowMs);
  const nowMin = dt.getHours() * 60 + dt.getMinutes();
  const todayStr = todayKey(dt);
  const todayDow = dt.getDay();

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
        kind: 'focus',
        timeLabel: `${fmtMin(startMin)}–${fmtMin(endMin)} · ${durMin}m Focus`,
      });
    }
    if (timer.isRunning && timer.phase === 'focus') {
      const doneMin = Math.floor(timer.accumulatedFocusSec / 60);
      const sMin = Math.max(0, nowMin - doneMin);
      const eMin = Math.min(1440, nowMin + Math.ceil(timer.remainingSec / 60));
      out.push({
        id: 'live_timer',
        label: timer.label || 'LIVE',
        startMin: sMin,
        endMin: Math.max(sMin + 10, eMin),
        kind: 'focus',
        timeLabel: `${fmtMin(sMin)}–${fmtMin(eMin)} · Live Focus`,
      });
    }
    for (const b of db.timetableBlocks) {
      if (b.day !== todayDow) continue;
      const s = parseHHMM(b.startTime);
      const e = parseHHMM(b.endTime);
      const endMin = e > s ? e : 1440;
      out.push({
        id: `tt_${b.id}`,
        label: b.title,
        startMin: s,
        endMin,
        kind: 'timetable',
        timeLabel: `${b.startTime}–${b.endTime} · Timetable`,
      });
    }
    for (const pb of db.timeBlocks) {
      if (pb.date !== todayStr) continue;
      const s = parseHHMM(pb.startTime);
      const e = parseHHMM(pb.endTime);
      const endMin = e > s ? e : 1440;
      out.push({
        id: `pb_${pb.id}`,
        label: pb.title,
        startMin: s,
        endMin,
        kind: 'planner',
        timeLabel: `${pb.startTime}–${pb.endTime} · Planner`,
      });
    }
    return out;
  }, [db.sessions, db.timetableBlocks, db.timeBlocks, timer.isRunning, timer.phase, timer.label, timer.accumulatedFocusSec, timer.remainingSec, todayStr, todayDow, nowMin]);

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

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.topRow}>
        <View>
          <IndexLabel index="24H" label="DAY SWIMLANE" />
          <Text style={{ fontSize: 10.5, color: theme.textMuted, marginTop: 2 }}>
            {blocks.length} block{blocks.length === 1 ? '' : 's'} today · Now {fmtMin(nowMin)}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            hapticTap('light');
            setZoom((z) => (z === 1 ? 2 : 1));
          }}
          style={[
            styles.zoomBtn,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
          ]}
        >
          <Text style={{ fontSize: 9.5, fontWeight: '900', color: theme.text }}>
            {zoom}× ZOOM
          </Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: Math.max(0, Math.round(nowMin * pxPerMin) - 120), y: 0 }}
      >
        <View
          style={[
            styles.track,
            {
              width: trackWidth,
              backgroundColor: theme.isDark ? '#07070A' : '#F2F2F6',
              borderColor: theme.border,
            },
          ]}
        >
          {/* Curfew zones */}
          {curfewRanges.map((cr, idx) => (
            <View
              key={`curfew_${idx}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: cr.start * pxPerMin,
                width: Math.max(2, (cr.end - cr.start) * pxPerMin),
                top: 0,
                bottom: 0,
                backgroundColor: theme.dangerSoft,
              }}
            />
          ))}

          {/* Hour ticks */}
          {[0, 3, 6, 9, 12, 15, 18, 21].map((hr) => (
            <View
              key={hr}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: hr * 60 * pxPerMin,
                top: 0,
                bottom: 0,
                borderLeftWidth: 1,
                borderLeftColor: theme.border,
                paddingLeft: 3,
                paddingTop: 2,
              }}
            >
              <Text style={{ fontSize: 7.5, fontWeight: '800', color: theme.textMuted }}>
                {String(hr).padStart(2, '0')}
              </Text>
            </View>
          ))}

          {/* Swimlane blocks */}
          {blocks.map((blk) => {
            const left = blk.startMin * pxPerMin;
            const width = Math.max(12, (blk.endMin - blk.startMin) * pxPerMin);
            const top = blk.kind === 'focus' ? 18 : blk.kind === 'timetable' ? 38 : 58;
            const bg =
              blk.kind === 'focus'
                ? theme.primary
                : blk.kind === 'timetable'
                ? theme.surfaceAlt
                : theme.primarySoft;
            const fg =
              blk.kind === 'focus'
                ? theme.primaryText
                : blk.kind === 'timetable'
                ? theme.text
                : theme.accent;
            return (
              <Pressable
                key={blk.id}
                onPress={() => {
                  hapticTap('light');
                  setSelected((cur) => (cur?.id === blk.id ? null : blk));
                }}
                style={{
                  position: 'absolute',
                  left,
                  width,
                  top,
                  height: 16,
                  borderRadius: 4,
                  backgroundColor: bg,
                  borderWidth: 1,
                  borderColor: blk.kind === 'focus' ? theme.primary : theme.borderStrong,
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: 8, fontWeight: '900', color: fg }}>
                  {blk.label}
                </Text>
              </Pressable>
            );
          })}

          {/* Live NOW needle */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: nowMin * pxPerMin,
              top: 0,
              bottom: 0,
              width: 2,
              backgroundColor: theme.primary,
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: theme.primary,
                marginLeft: -2,
                marginTop: -1,
              }}
            />
          </View>
        </View>
      </ScrollView>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.primary }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>FOCUS</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.borderStrong }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>TIMETABLE</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.accent }]} />
          <Text style={[styles.legendTxt, { color: theme.textMuted }]}>PLANNER</Text>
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
            styles.inspector,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
          ]}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.text }} numberOfLines={1}>
            {selected.label}
          </Text>
          <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
            {selected.timeLabel}
          </Text>
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  track: {
    height: 82,
    borderRadius: 12,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendTxt: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  inspector: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
});
