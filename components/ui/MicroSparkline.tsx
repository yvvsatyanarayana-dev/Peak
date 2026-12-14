import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { dayShortLabel } from '@/utils/time';

interface MicroSparklineProps {
  data: { dateKey: string; focusMin: number }[];
  goalMin: number;
}

/**
 * Compact 7-day discrete monochrome hardware bar strip for Home Bento.
 */
export const MicroSparkline: React.FC<MicroSparklineProps> = React.memo(function MicroSparkline({ data, goalMin }) {
  const { theme } = useFocusLock();
  const maxVal = Math.max(goalMin, ...data.map((d) => d.focusMin), 30);
  const goalPct = Math.min(96, Math.max(12, Math.round((goalMin / maxVal) * 100)));

  return (
    <View style={styles.wrap}>
      <View
        pointerEvents="none"
        style={[
          styles.goalLine,
          {
            bottom: `${goalPct}%`,
            borderTopColor: theme.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(9,9,11,0.16)',
          },
        ]}
      />
      {data.map((d, idx) => {
        const isToday = idx === data.length - 1;
        const pct = Math.max(d.focusMin > 0 ? 18 : 8, Math.round((d.focusMin / maxVal) * 100));
        const met = d.focusMin >= goalMin;
        return (
          <View key={d.dateKey} style={styles.col}>
            <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
              <View
                style={[
                  styles.bar,
                  {
                    height: `${pct}%`,
                    backgroundColor: met
                      ? theme.text
                      : d.focusMin > 0
                      ? theme.textSecondary
                      : theme.borderStrong,
                  },
                ]}
              />
            </View>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text
                style={[
                  styles.day,
                  {
                    color: isToday ? theme.text : theme.textMuted,
                    fontWeight: isToday ? '900' : '700',
                  },
                ]}
              >
                {dayShortLabel(d.dateKey).slice(0, 1)}
              </Text>
              <View
                style={{
                  width: 3,
                  height: 3,
                  borderRadius: 1.5,
                  backgroundColor: isToday ? theme.text : 'transparent',
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 5,
    height: 66,
    position: 'relative',
  },
  goalLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    zIndex: 1,
  },
  col: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    height: '100%',
  },
  track: {
    flex: 1,
    width: '100%',
    borderRadius: 3,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  bar: {
    width: '100%',
    borderRadius: 2,
  },
  day: {
    fontSize: 9,
    letterSpacing: 0.4,
  },
});
