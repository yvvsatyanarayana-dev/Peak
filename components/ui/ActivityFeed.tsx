import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { MotionView } from '@/components/ui/MotionView';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { formatClockTime, formatMinutesCompact } from '@/utils/time';

interface FeedRow {
  id: string;
  timestamp: number;
  kind: 'SESSION' | 'BLOCK' | 'UNLOCK';
  title: string;
  meta: string;
}

interface FeedRow {
  id: string;
  timestamp: number;
  timeLabel: string;
  kind: 'SESSION' | 'BLOCK' | 'UNLOCK';
  title: string;
  meta: string;
}

export const ActivityFeed: React.FC<{ limit?: number }> = React.memo(function ActivityFeed({ limit = 4 }) {
  const { theme, db } = usePeak();

  const rows: FeedRow[] = useMemo(() => {
    const cap = limit * 2;
    return [
      ...db.sessions.slice(0, cap).map((s) => {
        const ts = s.endTime ?? s.startTime;
        return {
          id: s.id,
          timestamp: ts,
          timeLabel: formatClockTime(ts),
          kind: 'SESSION' as const,
          title: s.label,
          meta: formatMinutesCompact(s.elapsedSec / 60),
        };
      }),
      ...db.blockEvents.slice(0, cap).map((e) => ({
        id: e.id,
        timestamp: e.timestamp,
        timeLabel: formatClockTime(e.timestamp),
        kind: e.unlocked ? ('UNLOCK' as const) : ('BLOCK' as const),
        title: e.itemName,
        meta: e.unlocked ? `${Math.round(e.durationSec / 60)}M` : 'SAVED',
      })),
    ]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  }, [db.sessions, db.blockEvents, limit]);

  return (
    <MotionView delay={140} distance={8}>
      <Card style={{ marginTop: 8, paddingVertical: 14 }}>
      <View style={styles.head}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <PulseDot size={5} active={rows.length > 0} color={rows.length > 0 ? theme.text : theme.textMuted} />
          <IndexLabel index="09" label="ACTIVITY LOG" />
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceAlt }}>
          <Text style={[styles.count, { color: theme.textSecondary }]}>
            {rows.length} LOGGED
          </Text>
        </View>
      </View>

      {rows.length === 0 ? (
        <Text style={[styles.empty, { color: theme.textMuted }]}>
          STANDBY — Start a focus session or block attempt to stream live events.
        </Text>
      ) : (
        rows.map((r, idx) => (
          <View
            key={r.id}
            style={[
              styles.row,
              idx < rows.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
              },
            ]}
          >
            <View
              style={{
                width: 2.5,
                height: 18,
                borderRadius: 2,
                backgroundColor:
                  r.kind === 'SESSION'
                    ? theme.text
                    : r.kind === 'UNLOCK'
                    ? theme.danger
                    : theme.borderStrong,
              }}
            />
            <Text style={[styles.time, { color: theme.textMuted }]}>
              {r.timeLabel}
            </Text>
            <View
              style={[
                styles.kindBox,
                {
                  backgroundColor:
                    r.kind === 'SESSION' ? theme.primary : theme.surfaceAlt,
                  borderColor:
                    r.kind === 'SESSION' ? theme.primary : theme.borderStrong,
                },
              ]}
            >
              <Text
                style={[
                  styles.kindTxt,
                  {
                    color:
                      r.kind === 'SESSION'
                        ? theme.primaryText
                        : r.kind === 'UNLOCK'
                        ? theme.danger
                        : theme.textSecondary,
                  },
                ]}
              >
                {r.kind}
              </Text>
            </View>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {r.title}
            </Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {r.meta}
            </Text>
          </View>
        ))
      )}
      </Card>
    </MotionView>
  );
});

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  count: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  empty: {
    fontSize: 11,
    lineHeight: 16,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  time: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    width: 54,
  },
  kindBox: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  kindTxt: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  title: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  meta: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
