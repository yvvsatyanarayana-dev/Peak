import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Flame } from 'lucide-react-native';
import { useNowMinBucket, usePeakTheme } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { TaskRecord } from '@/types/models';
import { dayShortLabel, todayKey } from '@/utils/time';

interface WeeklyDayItem {
  dateKey: string;
  focusMin: number;
  blocks: number;
}

interface WeeklyStreakStripProps {
  weeklyDays: WeeklyDayItem[];
  goalMin: number;
  streakDays: number;
  tasks: TaskRecord[];
}

export const WeeklyStreakStrip: React.FC<WeeklyStreakStripProps> = React.memo(
  function WeeklyStreakStrip({ weeklyDays, goalMin, streakDays, tasks }) {
    const { theme, hapticTap } = usePeakTheme();
    const nowMinBucket = useNowMinBucket();
    const today = useMemo(() => todayKey(new Date(nowMinBucket * 60_000)), [nowMinBucket]);
    const [selectedDateKey, setSelectedDateKey] = useState<string | null>(today);
    const dayChars = useMemo(
      () => weeklyDays.map((d) => dayShortLabel(d.dateKey).slice(0, 2).toUpperCase()),
      [weeklyDays]
    );

    const tasksDoneByDate = useMemo(() => {
      const map: Record<string, number> = {};
      for (const t of tasks) {
        if (!t.done || !t.completedAt) continue;
        const k = todayKey(new Date(t.completedAt));
        map[k] = (map[k] ?? 0) + 1;
      }
      return map;
    }, [tasks]);

    const selectedDay = useMemo(
      () => weeklyDays.find((d) => d.dateKey === selectedDateKey) ?? null,
      [weeklyDays, selectedDateKey]
    );

    if (weeklyDays.length === 0) return null;

    return (
      <Card flush style={{ marginTop: 8, overflow: 'hidden' }}>
        <View style={styles.topRow}>
          <IndexLabel index="7D" label="STREAK PULSE" />
          <View style={styles.streakBadge}>
            <Flame size={11} color={streakDays > 0 ? theme.text : theme.textMuted} />
            <Text style={[styles.streakTxt, { color: theme.text }]}>
              {streakDays}D STREAK
            </Text>
          </View>
        </View>

        <View style={styles.pillRow}>
          {weeklyDays.map((d, idx) => {
            const metGoal = d.focusMin >= goalMin;
            const hasActivity = d.focusMin > 0 || d.blocks > 0;
            const isSelected = selectedDateKey === d.dateKey;
            const isToday = d.dateKey === today;
            const dayChar = dayChars[idx];
            return (
              <Pressable
                key={d.dateKey}
                accessibilityRole="button"
                accessibilityLabel={`${d.dateKey}: ${d.focusMin} minutes`}
                onPress={() => {
                  hapticTap('light');
                  setSelectedDateKey((prev) => (prev === d.dateKey ? null : d.dateKey));
                }}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: metGoal
                      ? theme.primary
                      : isSelected
                        ? theme.surfaceAlt
                        : 'transparent',
                    borderColor: isSelected
                      ? theme.borderStrong
                      : isToday
                        ? theme.borderStrong
                        : theme.border,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayLbl,
                    {
                      color: metGoal
                        ? theme.primaryText
                        : isSelected || isToday
                          ? theme.text
                          : theme.textMuted,
                    },
                  ]}
                >
                  {dayChar}
                </Text>
                <View style={styles.dotSlot}>
                  {metGoal ? (
                    <Check size={10} color={theme.primaryText} strokeWidth={3} />
                  ) : (
                    <View
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: 2.5,
                        backgroundColor: hasActivity ? theme.text : theme.borderStrong,
                      }}
                    />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>

        {selectedDay && (
          <View
            style={[
              styles.detailStrip,
              {
                borderTopColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.detailDate, { color: theme.text }]}>
              {selectedDay.dateKey === today
                ? 'TODAY'
                : `${dayShortLabel(selectedDay.dateKey).toUpperCase()} · ${selectedDay.dateKey.slice(5)}`}
            </Text>
            <Text style={[styles.detailMetrics, { color: theme.textSecondary }]}>
              {selectedDay.focusMin}m focus · {selectedDay.blocks} blk ·{' '}
              {tasksDoneByDate[selectedDay.dateKey] ?? 0} tasks
            </Text>
          </View>
        )}
      </Card>
    );
  }
);

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  streakTxt: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  pillRow: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  dayPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 11,
  },
  dayLbl: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  dotSlot: {
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  detailStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailDate: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  detailMetrics: {
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
