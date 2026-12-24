import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { Activity } from 'lucide-react-native';
import { useNowMs, usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { formatHourShort } from '@/utils/urgeForecast';

const W = 310;
const H = 66;
const MID = H / 2;

export const SeismographCard: React.FC = React.memo(function SeismographCard() {
  const nowMs = useNowMs();
  const { theme, db } = usePeak();
  // Quantize to 1-minute buckets so the 48-bin SVG waveform never recomputes every 1s during active timers
  const nowBucketMin = Math.floor(nowMs / 60_000);

  const data = useMemo(() => {
    const bins = new Array<number>(48).fill(0); // 48 half-hour slots = last 24h
    const bucketNowMs = nowBucketMin * 60_000;
    const startMs = bucketNowMs - 24 * 3_600_000;
    let peak = 0;
    let peakBin = 0;
    let total24h = 0;

    for (let i = 0; i < db.blockEvents.length; i++) {
      const ts = db.blockEvents[i].timestamp;
      if (ts < startMs || ts > bucketNowMs) continue;
      const idx = Math.min(47, Math.max(0, Math.floor((ts - startMs) / 1_800_000)));
      bins[idx] += 1;
      total24h += 1;
      if (bins[idx] > peak) {
        peak = bins[idx];
        peakBin = idx;
      }
    }

    const scale = Math.max(1, peak);
    const pts: string[] = [];
    for (let i = 0; i < 48; i++) {
      const x = (i / 47) * W;
      const amp = (bins[i] / scale) * (MID - 6);
      const dir = i % 2 === 0 ? -1 : 1;
      const y = bins[i] > 0 ? MID + amp * dir : MID;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const peakHour = new Date(startMs + peakBin * 1_800_000).getHours();
    const status =
      total24h === 0 ? 'CALM' : total24h <= 4 ? 'STEADY' : total24h <= 10 ? 'ACTIVE' : 'HIGH ACTIVITY';

    return {
      points: pts.join(' '),
      peak,
      peakTimeLabel: peak > 0 ? formatHourShort(peakHour) : '—',
      total24h,
      status,
      swipes: db.settings.totalScrollEvents || 0,
    };
  }, [db.blockEvents, db.settings.totalScrollEvents, nowBucketMin]);

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.rowBetween}>
        <View style={styles.iconRow}>
          <Activity size={14} color={theme.text} />
          <IndexLabel index="SCROLL" label="ACTIVITY · 24H" />
        </View>
        <Text
          style={{
            fontSize: 9,
            fontWeight: '900',
            letterSpacing: 0.9,
            color: data.status === 'HIGH ACTIVITY' ? theme.danger : theme.textSecondary,
          }}
        >
          {data.status}
        </Text>
      </View>

      <View style={styles.svgWrap}>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
          <Line
            x1={0}
            y1={MID}
            x2={W}
            y2={MID}
            stroke={theme.border}
            strokeWidth={1}
            strokeDasharray="3 4"
          />
          <Polyline
            points={data.points}
            fill="none"
            stroke={theme.text}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      </View>

      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        <View style={styles.footCol}>
          <Text style={[styles.footLbl, { color: theme.textMuted }]}>ATTEMPTS (24H)</Text>
          <Text style={[styles.footVal, { color: theme.text }]}>{data.total24h}</Text>
        </View>
        <View style={[styles.vSep, { backgroundColor: theme.border }]} />
        <View style={styles.footCol}>
          <Text style={[styles.footLbl, { color: theme.textMuted }]}>PEAK TIME</Text>
          <Text style={[styles.footVal, { color: theme.text }]}>{data.peakTimeLabel}</Text>
        </View>
        <View style={[styles.vSep, { backgroundColor: theme.border }]} />
        <View style={styles.footCol}>
          <Text style={[styles.footLbl, { color: theme.textMuted }]}>TOTAL SWIPES</Text>
          <Text style={[styles.footVal, { color: theme.text }]}>{data.swipes}</Text>
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  svgWrap: { width: '100%', paddingVertical: 4 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  footCol: { flex: 1, alignItems: 'center' },
  footLbl: { fontSize: 8, fontWeight: '800', letterSpacing: 0.9 },
  footVal: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 2 },
  vSep: { width: 1, height: 24 },
});
