import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';

/**
 * "Ghost Streak" Comeback Challenge (#9):
 * When you lose a previous streak, tracks a 3-day Comeback Sprint to earn a restored emblem.
 */
export const GhostStreakCard: React.FC = React.memo(function GhostStreakCard() {
  const { theme, db } = useFocusLock();
  const current = db.streak.current;
  const best = db.streak.best;

  const rebuilding = best >= 3 && current < 3;
  const restored = best >= 3 && current >= 3 && current < best;
  const progress = Math.min(3, current);

  return (
    <Card inverted={restored} style={{ gap: 10 }}>
      {restored && <DotGridBackdrop inverted spacing={12} opacity={0.45} />}
      <View style={styles.rowBetween}>
        <View style={styles.iconRow}>
          <ShieldCheck size={14} color={restored ? theme.primaryText : theme.text} />
          <IndexLabel
            index="SPRINT"
            label={rebuilding ? 'COMEBACK CHALLENGE' : restored ? 'EMBLEM RESTORED' : 'STREAK STATUS'}
            inverted={restored}
          />
        </View>
        <Text
          style={{
            fontSize: 10,
            fontWeight: '900',
            letterSpacing: 0.7,
            color: restored ? theme.primaryText : theme.textMuted,
            fontVariant: ['tabular-nums'],
          }}
        >
          BEST {best}D
        </Text>
      </View>

      <Text
        style={{
          fontSize: 22,
          fontWeight: '900',
          letterSpacing: -0.5,
          color: restored ? theme.primaryText : theme.text,
        }}
      >
        {rebuilding
          ? `${progress}/3 Clean Days`
          : restored
          ? 'Comeback Earned'
          : `${current}D Active Streak`}
      </Text>

      <View style={styles.bars}>
        {[0, 1, 2].map((i) => {
          const filled = i < progress;
          return (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  backgroundColor: restored
                    ? theme.primaryText
                    : filled
                    ? theme.text
                    : theme.borderStrong,
                  opacity: filled || restored ? 1 : 0.45,
                },
              ]}
            />
          );
        })}
      </View>

      <Text
        style={{
          fontSize: 11,
          color: restored ? theme.primaryText : theme.textMuted,
          opacity: restored ? 0.72 : 1,
        }}
      >
        {rebuilding
          ? `Hit ${3 - progress} more clean day${3 - progress === 1 ? '' : 's'} to earn your Comeback Emblem after your ${best}D peak.`
          : restored
          ? `You bounced back from losing your ${best}D streak. Keep pushing to break your record.`
          : best < 3
          ? 'Build a 3-day streak to unlock your Comeback Challenge safety net.'
          : 'Your peak streak is intact — zero comeback needed.'}
      </Text>
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 8, borderRadius: 4 },
});
