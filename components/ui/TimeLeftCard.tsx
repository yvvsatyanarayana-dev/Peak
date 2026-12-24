import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Clock, Play } from 'lucide-react-native';
import { useNowMs, usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { isTimeWithinWindow, parseHHMM } from '@/utils/time';

function fmtDurationHM(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}M`;
  if (rem === 0) return `${h}H`;
  return `${h}H ${rem}M`;
}

export const TimeLeftCard: React.FC = React.memo(function TimeLeftCard() {
  const router = useRouter();
  const nowMs = useNowMs();
  const { theme, db, startFocusSession, hapticTap } = usePeak();
  // Quantize to whole minutes so active timers don't recompute 60x/min
  const nowMinBucket = Math.floor(nowMs / 60_000);

  const timeData = useMemo(() => {
    const dt = new Date(nowMinBucket * 60_000);
    const day = dt.getDay();
    const nowMin = dt.getHours() * 60 + dt.getMinutes();
    const pctDay = Math.round((nowMin / 1440) * 100);
    const minLeftMidnight = 1440 - nowMin;

    const windDownMin = parseHHMM(db.settings.windDownStart || '22:00');
    const minUntilWindDown = windDownMin > nowMin ? windDownMin - nowMin : null;

    const todayBlocks = db.timetableBlocks
      .filter((b) => b.day === day)
      .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime));

    const activeBlock = todayBlocks.find((b) =>
      isTimeWithinWindow(b.startTime, b.endTime, dt)
    );

    const activeRemMin = activeBlock
      ? (() => {
          const diff = parseHHMM(activeBlock.endTime) - nowMin;
          return diff > 0 ? diff : diff + 1440;
        })()
      : 0;

    const nextBlock = !activeBlock
      ? todayBlocks.find((b) => parseHHMM(b.startTime) > nowMin) ?? null
      : null;

    const nextInMin = nextBlock ? parseHHMM(nextBlock.startTime) - nowMin : 0;

    return {
      pctDay,
      minLeftMidnight,
      minUntilWindDown,
      activeBlock,
      activeRemMin,
      nextBlock,
      nextInMin,
    };
  }, [nowMinBucket, db.settings.windDownStart, db.timetableBlocks]);

  return (
    <Card style={{ marginTop: 8 }}>
      <View style={styles.rowBetween}>
        <IndexLabel index="TIME" label="DAY CLOCK" />
        <Text style={[styles.pctText, { color: theme.textMuted }]}>
          {timeData.pctDay}% USED
        </Text>
      </View>

      <View style={styles.mainRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.bigTime, { color: theme.text }]}>
            {timeData.minUntilWindDown !== null
              ? fmtDurationHM(timeData.minUntilWindDown)
              : fmtDurationHM(timeData.minLeftMidnight)}
          </Text>
          <Text style={[styles.subCaption, { color: theme.textMuted }]}>
            {timeData.minUntilWindDown !== null
              ? `until wind-down (${db.settings.windDownStart || '22:00'}) · ${fmtDurationHM(timeData.minLeftMidnight)} left today`
              : 'left before midnight'}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            hapticTap('light');
            router.push('/planner' as never);
          }}
          style={[styles.clockBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Clock size={13} color={theme.textSecondary} />
          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>
            ROUTINE
          </Text>
        </Pressable>
      </View>

      <View style={{ marginTop: 10 }}>
        <SegmentedMeter value={timeData.pctDay / 100} segments={24} height={5} />
      </View>

      {(timeData.activeBlock || timeData.nextBlock) && (
        <View style={[styles.slotRow, { borderTopColor: theme.border }]}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.slotLabel, { color: theme.textMuted }]}>
              {timeData.activeBlock
                ? `NOW · ${timeData.activeRemMin}M LEFT`
                : `NEXT IN ${fmtDurationHM(timeData.nextInMin)}`}
            </Text>
            <Text style={[styles.slotTitle, { color: theme.text }]} numberOfLines={1}>
              {timeData.activeBlock
                ? timeData.activeBlock.title
                : timeData.nextBlock!.title}
            </Text>
          </View>
          {timeData.activeBlock && (
            <Pressable
              onPress={() => {
                hapticTap('medium');
                startFocusSession({
                  label: timeData.activeBlock!.title,
                  mode: 'pomodoro',
                  focusMin: 25,
                  breakMin: 5,
                  cyclesTarget: 2,
                });
                router.push('/(tabs)/focus');
              }}
              style={[styles.startPill, { backgroundColor: theme.primary }]}
            >
              <Play size={10} color={theme.primaryText} />
              <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText }}>
                FOCUS
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pctText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9, fontVariant: ['tabular-nums'] },
  mainRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  bigTime: { fontSize: 26, fontWeight: '900', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  subCaption: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  clockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  slotLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8 },
  slotTitle: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  startPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
});
