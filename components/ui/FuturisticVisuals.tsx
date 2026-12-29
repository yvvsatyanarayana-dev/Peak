import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline } from 'react-native-svg';
import { usePeakTheme } from '@/context/PeakContext';

/**
 * Living Mountain: geometric monochrome peak showing real-time climb progress
 * driven by focus minutes or Summit Goal completion (0..1).
 */
export const LivingMountainSvg: React.FC<{
  progress: number;
  elevationLabel: string;
  camps?: number;
}> = React.memo(function LivingMountainSvg({ progress, elevationLabel, camps = 4 }) {
  const { theme } = usePeakTheme();
  const clamped = Math.max(0, Math.min(1, progress));
  const W = 280;
  const H = 132;
  const baseX = 34;
  const baseY = 114;
  const peakX = 148;
  const peakY = 20;
  const rightX = 248;

  const climberX = baseX + (peakX - baseX) * clamped;
  const climberY = baseY + (peakY - baseY) * clamped;

  return (
    <View style={styles.mountainWrap}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Horizon altitude rules */}
        {[38, 64, 90, 114].map((y) => (
          <Line
            key={y}
            x1={10}
            y1={y}
            x2={W - 10}
            y2={y}
            stroke={theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(9,9,11,0.08)'}
            strokeWidth={1}
            strokeDasharray="3 4"
          />
        ))}
        {/* Secondary ridge */}
        <Polygon
          points={`168,114 214,56 266,114`}
          fill={theme.surfaceAlt}
          stroke={theme.border}
          strokeWidth={1}
        />
        {/* Primary obsidian peak */}
        <Polygon
          points={`${baseX},${baseY} ${peakX},${peakY} ${rightX},${baseY}`}
          fill={theme.isDark ? '#121214' : '#E4E4E7'}
          stroke={theme.borderStrong}
          strokeWidth={1.2}
        />
        {/* Climb route */}
        <Line
          x1={baseX}
          y1={baseY}
          x2={peakX}
          y2={peakY}
          stroke={theme.borderStrong}
          strokeWidth={2}
          strokeDasharray="4 4"
        />
        {/* Completed climb */}
        <Polyline
          points={`${baseX},${baseY} ${climberX},${climberY}`}
          fill="none"
          stroke={theme.text}
          strokeWidth={3}
          strokeLinecap="round"
        />
        {/* Camp markers */}
        {Array.from({ length: camps }).map((_, i) => {
          const frac = (i + 1) / (camps + 1);
          const cx = baseX + (peakX - baseX) * frac;
          const cy = baseY + (peakY - baseY) * frac;
          const reached = clamped >= frac;
          return (
            <Circle
              key={i}
              cx={cx}
              cy={cy}
              r={3.2}
              fill={reached ? theme.text : theme.surface}
              stroke={reached ? theme.text : theme.borderStrong}
              strokeWidth={1.5}
            />
          );
        })}
        {/* Summit beacon */}
        <Circle
          cx={peakX}
          cy={peakY}
          r={clamped >= 1 ? 6 : 4}
          fill={clamped >= 1 ? theme.text : theme.surface}
          stroke={theme.text}
          strokeWidth={1.8}
        />
        {/* Climber marker */}
        <Circle cx={climberX} cy={climberY} r={5.5} fill={theme.text} />
        <Circle cx={climberX} cy={climberY} r={2.2} fill={theme.primaryText} />
      </Svg>
      <View style={styles.mountainMeta}>
        <Text style={[styles.metaVal, { color: theme.text }]}>{elevationLabel}</Text>
        <Text style={[styles.metaPct, { color: theme.textMuted }]}>
          {Math.round(clamped * 100)}% TO SUMMIT
        </Text>
      </View>
    </View>
  );
});

/**
 * Day Orbit: 24-hour monochrome orbital ring built from today's real focus sessions & block events.
 */
export const DayOrbitRing: React.FC<{
  focusHours: boolean[];
  blockHours: boolean[];
  size?: number;
  curHour?: number;
}> = React.memo(function DayOrbitRing({ focusHours, blockHours, size = 148, curHour: curHourProp }) {
  const { theme } = usePeakTheme();
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.42;
  const rInner = size * 0.30;
  const curHour = curHourProp ?? new Date().getHours();

  const focusCount = focusHours.filter(Boolean).length;
  const blockCount = blockHours.filter(Boolean).length;

  return (
    <View style={styles.orbitWrap}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={cx} cy={cy} r={rOuter} fill="none" stroke={theme.surfaceAlt} strokeWidth={8} />
        <Circle cx={cx} cy={cy} r={rInner} fill="none" stroke={theme.surfaceAlt} strokeWidth={4} />
        {Array.from({ length: 24 }).map((_, h) => {
          const angle = ((h / 24) * 360 - 90) * (Math.PI / 180);
          const x1 = cx + Math.cos(angle) * (rOuter - 4);
          const y1 = cy + Math.sin(angle) * (rOuter - 4);
          const x2 = cx + Math.cos(angle) * (rOuter + 4);
          const y2 = cy + Math.sin(angle) * (rOuter + 4);
          const isFocus = focusHours[h];
          const isBlock = blockHours[h];
          const bx = cx + Math.cos(angle) * rInner;
          const by = cy + Math.sin(angle) * rInner;
          return (
            <React.Fragment key={h}>
              <Line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isFocus ? theme.text : h === curHour ? theme.danger : theme.borderStrong}
                strokeWidth={isFocus || h === curHour ? 4 : 1.5}
                strokeLinecap="round"
              />
              {isBlock && <Circle cx={bx} cy={by} r={2.8} fill={theme.textSecondary} />}
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={styles.orbitCenter}>
        <Text style={[styles.orbitNum, { color: theme.text }]}>{focusCount}H</Text>
        <Text style={[styles.orbitLbl, { color: theme.textMuted }]}>FOCUS</Text>
      </View>
      <View style={styles.orbitLegend}>
        <Text style={[styles.legTxt, { color: theme.text }]}>■ {focusCount}H FOCUS</Text>
        <Text style={[styles.legTxt, { color: theme.textSecondary }]}>● {blockCount}H BLOCK</Text>
        <Text style={[styles.legTxt, { color: theme.danger }]}>| NOW {curHour % 12 || 12}{curHour >= 12 ? 'P' : 'A'}</Text>
      </View>
    </View>
  );
});

/**
 * Energy Map bar strip showing average energy rating (1..5) for logged hours.
 */
export const EnergyBarChart: React.FC<{
  data: { hour: number; avg: number; count: number }[];
}> = React.memo(function EnergyBarChart({ data }) {
  const { theme } = usePeakTheme();
  const logged = data.filter((d) => d.count > 0);
  if (logged.length === 0) {
    return (
      <Text style={[styles.empty, { color: theme.textMuted }]}>
        Rate your focus energy (1–5) below to map your peak cognitive hours.
      </Text>
    );
  }
  return (
    <View style={styles.energyRow}>
      {logged.slice(0, 10).map((d) => (
        <View key={d.hour} style={styles.energyCol}>
          <View style={[styles.energyTrack, { backgroundColor: theme.surfaceAlt }]}>
            <View
              style={{
                width: '100%',
                height: `${Math.round((d.avg / 5) * 100)}%`,
                backgroundColor: d.avg >= 4 ? theme.text : theme.textSecondary,
                borderRadius: 3,
              }}
            />
          </View>
          <Text style={[styles.energyLbl, { color: theme.textMuted }]}>
            {d.hour % 12 || 12}{d.hour >= 12 ? 'p' : 'a'}
          </Text>
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  mountainWrap: { width: '100%' },
  mountainMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  metaVal: { fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  metaPct: { fontSize: 9, fontWeight: '800', letterSpacing: 1.0 },
  orbitWrap: { alignItems: 'center', width: '100%' },
  orbitCenter: { position: 'absolute', top: 52, alignItems: 'center' },
  orbitNum: { fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  orbitLbl: { fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  orbitLegend: { flexDirection: 'row', gap: 12, marginTop: 8 },
  legTxt: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  empty: { fontSize: 11, lineHeight: 16, textAlign: 'center', paddingVertical: 8 },
  energyRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 74, marginTop: 6 },
  energyCol: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  energyTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', borderRadius: 4, overflow: 'hidden' },
  energyLbl: { fontSize: 9, fontWeight: '700' },
});
