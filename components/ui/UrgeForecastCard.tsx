import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Flame, ShieldAlert, TrendingUp } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { GridCrosshair, MicroRuler } from '@/components/ui/TelemetryCrosshair';
import { computeUrgeForecast, formatHourShort, getStreakMultiplier } from '@/utils/urgeForecast';
import { Radius } from '@/constants/theme';

export const UrgeForecastCard: React.FC = React.memo(function UrgeForecastCard() {
  const { theme, db } = useFocusLock();

  const forecast = useMemo(
    () => computeUrgeForecast(db.blockEvents),
    [db.blockEvents]
  );
  const streakCurrent = db.streak.current;
  const multiplier = useMemo(
    () => getStreakMultiplier(streakCurrent),
    [streakCurrent]
  );
  const debtMin = Math.max(0, Math.round(db.settings.focusDebtMin ?? 0));
  const maxBar = Math.max(1, forecast.peakHourCount);

  return (
    <View style={styles.wrap}>
      {/* 24-Hour Urge Heatmap & Danger-Hour Forecast */}
      <Card style={{ gap: 12 }}>
        <View style={styles.rowBetween}>
          <View style={styles.iconRow}>
            <ShieldAlert size={14} color={theme.text} />
            <IndexLabel index="FORECAST" label="DANGER HOURS · 24H" />
          </View>
          <Text style={[styles.badgeText, { color: theme.textMuted }]}>
            {forecast.totalUrges7d} LAST 7D
          </Text>
        </View>

        <View style={styles.headlineRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.bigStat, { color: theme.text }]}>
              {forecast.hasData ? forecast.peakHourLabel : 'Clear'}
            </Text>
            <Text style={[styles.subText, { color: theme.textMuted }]}>
              {forecast.hasData
                ? `Most blocks hit on ${forecast.peakDayLabel} (${forecast.peakHourCount}× peak hour)`
                : 'Your urge pattern will appear after your first blocked attempt'}
            </Text>
          </View>
        </View>

        {/* 24-Hour Monochrome Spark Bar Chart */}
        <View style={styles.chartBox}>
          {forecast.hourlyCounts.map((count, hour) => {
            const isPeak = forecast.hasData && hour === forecast.peakHour;
            const ratio = forecast.hasData ? count / maxBar : 0;
            const barH = Math.max(count > 0 ? 6 : 2, Math.round(ratio * 42));
            return (
              <View key={hour} style={styles.barSlot}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: barH,
                      backgroundColor: isPeak
                        ? theme.text
                        : count > 0
                        ? theme.textMuted
                        : theme.border,
                      opacity: isPeak ? 1 : count > 0 ? 0.55 : 0.45,
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>

        <View style={styles.axisRow}>
          {[0, 6, 12, 18, 23].map((h) => (
            <Text key={h} style={[styles.axisLabel, { color: theme.textMuted }]}>
              {formatHourShort(h)}
            </Text>
          ))}
        </View>
        <MicroRuler ticks={25} />
      </Card>

      {/* 2-Column Bento Strip: Streak Multiplier & Focus Debt Ledger */}
      <View style={styles.splitRow}>
        <Card style={styles.splitCard} inverted={multiplier.multiplier >= 2}>
          {multiplier.multiplier >= 2 && <DotGridBackdrop inverted spacing={12} opacity={0.45} />}
          <GridCrosshair bottom={6} right={6} size={7} inverted={multiplier.multiplier >= 2} />
          <View style={styles.rowBetween}>
            <IndexLabel
              index="BOOST"
              label={multiplier.tierLabel}
              inverted={multiplier.multiplier >= 2}
            />
            <Flame
              size={13}
              color={multiplier.multiplier >= 2 ? theme.primaryText : theme.textMuted}
            />
          </View>
          <Text
            style={[
              styles.tileValue,
              { color: multiplier.multiplier >= 2 ? theme.primaryText : theme.text },
            ]}
          >
            {multiplier.multiplier.toFixed(1)}×
          </Text>
          <Text
            style={[
              styles.tileSub,
              {
                color: multiplier.multiplier >= 2 ? theme.primaryText : theme.textMuted,
                opacity: multiplier.multiplier >= 2 ? 0.72 : 1,
              },
            ]}
          >
            {multiplier.nextTierDays
              ? `${Math.max(0, multiplier.nextTierDays - db.streak.current)}d to next tier`
              : 'Max Focus Bank boost'}
          </Text>
          <SegmentedMeter
            value={multiplier.progressToNext}
            segments={10}
            height={5}
            inverted={multiplier.multiplier >= 2}
            style={{ marginTop: 8 }}
          />
        </Card>

        <Card style={styles.splitCard}>
          <View style={styles.rowBetween}>
            <IndexLabel index="LEDGER" label="FOCUS DEBT" />
            <TrendingUp size={13} color={debtMin > 0 ? theme.danger : theme.textMuted} />
          </View>
          <Text
            style={[
              styles.tileValue,
              { color: debtMin > 0 ? theme.danger : theme.text },
            ]}
          >
            {debtMin > 0 ? `${debtMin}m` : '0m'}
          </Text>
          <Text style={[styles.tileSub, { color: theme.textMuted }]}>
            {debtMin > 0 ? 'Focus to pay it back' : 'Clean slate · no bypass debt'}
          </Text>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: debtMin > 0 ? theme.dangerSoft : theme.surfaceAlt,
                borderColor: debtMin > 0 ? theme.danger : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 9,
                fontWeight: '900',
                letterSpacing: 0.8,
                color: debtMin > 0 ? theme.danger : theme.textSecondary,
              }}
            >
              {debtMin > 0 ? 'PAY BACK' : 'CLEAN'}
            </Text>
          </View>
        </Card>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  headlineRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  bigStat: { fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },
  subText: { fontSize: 11.5, marginTop: 2 },
  chartBox: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 46,
    gap: 3,
    paddingTop: 4,
  },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '100%', borderRadius: 2 },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between' },
  axisLabel: { fontSize: 9, fontWeight: '700', fontVariant: ['tabular-nums'] },
  splitRow: { flexDirection: 'row', gap: 10 },
  splitCard: { flex: 1, gap: 4 },
  tileValue: { fontSize: 26, fontWeight: '900', letterSpacing: -0.6, marginTop: 6 },
  tileSub: { fontSize: 10.5 },
  statusPill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
});
