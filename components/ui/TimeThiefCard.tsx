import React, { useMemo } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, Share2 } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { GridCrosshair } from '@/components/ui/TelemetryCrosshair';
import { computeUrgeForecast } from '@/utils/urgeForecast';
import { Radius } from '@/constants/theme';

export const TimeThiefCard: React.FC = React.memo(function TimeThiefCard() {
  const { theme, db, hapticTap } = useFocusLock();

  const autopsy = useMemo(() => {
    const apps = db.blockedItems
      .filter((i) => i.type === 'app' && i.usedTodaySec > 0)
      .sort((a, b) => b.usedTodaySec - a.usedTodaySec);
    const totalSec = apps.reduce((acc, a) => acc + a.usedTodaySec, 0);
    const top = apps[0] ?? null;
    const totalMin = Math.round(totalSec / 60);
    const topMin = top ? Math.round(top.usedTodaySec / 60) : 0;
    const forecast = computeUrgeForecast(db.blockEvents);

    const hourlyRate = db.settings.hourlyValue ?? 100;
    const currency = db.settings.currencySymbol ?? '₹';
    const costToday = ((topMin / 60) * hourlyRate).toFixed(topMin > 0 ? 0 : 0);
    const daysPerYear = ((topMin * 365) / 1440).toFixed(1);

    const moviesLost = (topMin / 120).toFixed(1);
    const chaptersLost = Math.max(0, Math.round(topMin / 20));
    const workoutsLost = (topMin / 45).toFixed(1);

    return {
      top,
      topMin,
      totalMin,
      runnersUp: apps.slice(1, 3),
      fatalHour: forecast.hasData ? `${forecast.peakDayLabel} · ${forecast.peakHourLabel}` : 'No urges yet',
      costToday,
      currency,
      daysPerYear,
      moviesLost,
      chaptersLost,
      workoutsLost,
    };
  }, [db.blockedItems, db.blockEvents, db.settings.hourlyValue, db.settings.currencySymbol]);

  const handleShare = async () => {
    hapticTap('medium');
    const summary = autopsy.top
      ? `PEAK TIME REPORT\nTop Drain: ${autopsy.top.name} (${autopsy.topMin}m today)\nCost: ${autopsy.currency}${autopsy.costToday} · ${autopsy.daysPerYear} days/year\nEquiv: ${autopsy.chaptersLost} chapters or ${autopsy.workoutsLost} workouts\nPeak Distraction Hour: ${autopsy.fatalHour}\n\nReclaim your time with Peak.`
      : `PEAK TIME REPORT\nZero distracting app time logged today. Clean slate!\n\nStay locked in with Peak.`;
    try {
      await Share.share({ message: summary });
    } catch {
      // cancelled
    }
  };

  return (
    <Card inverted={!!autopsy.top && autopsy.topMin >= 30} style={{ gap: 12 }}>
      {autopsy.top && autopsy.topMin >= 30 && <DotGridBackdrop inverted spacing={14} opacity={0.45} />}
      <GridCrosshair bottom={6} right={6} size={7} inverted={!!autopsy.top && autopsy.topMin >= 30} />
      {(() => {
        const inv = !!autopsy.top && autopsy.topMin >= 30;
        const fg = inv ? theme.primaryText : theme.text;
        const muted = inv ? theme.primaryText : theme.textMuted;
        const divider = inv ? 'rgba(0,0,0,0.14)' : theme.border;
        return (
          <>
            <View style={styles.rowBetween}>
              <View style={styles.iconRow}>
                <AlertTriangle size={14} color={fg} />
                <IndexLabel index="REPORT" label="BIGGEST TIME DRAIN" inverted={inv} />
              </View>
              <Pressable
                onPress={handleShare}
                style={[
                  styles.shareBtn,
                  {
                    backgroundColor: inv ? 'rgba(0,0,0,0.12)' : theme.surfaceAlt,
                    borderColor: inv ? 'rgba(0,0,0,0.2)' : theme.borderStrong,
                  },
                ]}
              >
                <Share2 size={11} color={fg} />
                <Text style={{ fontSize: 9, fontWeight: '900', letterSpacing: 0.7, color: fg }}>SHARE</Text>
              </Pressable>
            </View>

            {autopsy.top ? (
              <>
                <View>
                  <Text style={[styles.bigName, { color: fg }]} numberOfLines={1}>
                    {autopsy.top.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: muted, opacity: inv ? 0.72 : 1, marginTop: 2 }}>
                    Stole {autopsy.topMin}m today · {autopsy.currency}{autopsy.costToday} lost · {autopsy.daysPerYear} days/yr pace
                  </Text>
                </View>

                <View style={[styles.statsStrip, { borderTopColor: divider, borderBottomColor: divider }]}>
                  <View style={styles.statCol}>
                    <Text style={[styles.statVal, { color: fg }]}>{autopsy.chaptersLost}</Text>
                    <Text style={[styles.statLbl, { color: muted, opacity: inv ? 0.65 : 1 }]}>CHAPTERS</Text>
                  </View>
                  <View style={[styles.vSep, { backgroundColor: divider }]} />
                  <View style={styles.statCol}>
                    <Text style={[styles.statVal, { color: fg }]}>{autopsy.workoutsLost}</Text>
                    <Text style={[styles.statLbl, { color: muted, opacity: inv ? 0.65 : 1 }]}>WORKOUTS</Text>
                  </View>
                  <View style={[styles.vSep, { backgroundColor: divider }]} />
                  <View style={styles.statCol}>
                    <Text style={[styles.statVal, { color: fg }]}>{autopsy.moviesLost}</Text>
                    <Text style={[styles.statLbl, { color: muted, opacity: inv ? 0.65 : 1 }]}>MOVIES</Text>
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: muted, opacity: inv ? 0.7 : 1 }}>
                    PEAK DISTRACTION HOUR: {autopsy.fatalHour}
                  </Text>
                  {autopsy.runnersUp.length > 0 && (
                    <Text style={{ fontSize: 10, color: muted, opacity: inv ? 0.6 : 1 }}>
                      Next: {autopsy.runnersUp.map((r) => `${r.name} ${Math.round(r.usedTodaySec / 60)}m`).join(' · ')}
                    </Text>
                  )}
                </View>
              </>
            ) : (
              <View>
                <Text style={[styles.bigName, { color: fg }]}>No Thief Today</Text>
                <Text style={{ fontSize: 12, color: muted, marginTop: 2 }}>
                  Zero minutes lost to tracked apps today. Grant Usage Access on Android for live usage reports.
                </Text>
              </View>
            )}
          </>
        );
      })()}
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  bigName: { fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 10,
  },
  statCol: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLbl: { fontSize: 8, fontWeight: '800', letterSpacing: 1.0, marginTop: 2 },
  vSep: { width: 1, height: 26 },
});
