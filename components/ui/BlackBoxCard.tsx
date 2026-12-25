import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Radio } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { GridCrosshair, MicroRuler } from '@/components/ui/TelemetryCrosshair';
import { formatClockTime } from '@/utils/time';

const SEGMENTS = 40;

/**
 * Focus "Black Box" Flight Recorder (#2):
 * Plots the exact flow timeline of your latest focus session against real blocked urges.
 */
export const BlackBoxCard: React.FC = React.memo(function BlackBoxCard() {
  const { theme, db } = usePeak();

  const rec = useMemo(() => {
    const latest = db.sessions[0] ?? null;
    if (!latest) return null;
    const startMs = latest.startTime;
    const durMs = Math.max(60_000, latest.elapsedSec * 1000);
    const endMs = latest.endTime ?? startMs + durMs;
    const span = Math.max(1, endMs - startMs);

    const bins = new Array<'flow' | 'blocked' | 'unlock'>(SEGMENTS).fill('flow');
    let blockedCount = 0;
    let unlockCount = 0;

    for (let i = 0; i < db.blockEvents.length; i++) {
      const ev = db.blockEvents[i];
      if (ev.timestamp < startMs || ev.timestamp > endMs) continue;
      const idx = Math.min(SEGMENTS - 1, Math.max(0, Math.floor(((ev.timestamp - startMs) / span) * SEGMENTS)));
      if (ev.unlocked) {
        bins[idx] = 'unlock';
        unlockCount += 1;
      } else {
        if (bins[idx] !== 'unlock') bins[idx] = 'blocked';
        blockedCount += 1;
      }
    }

    const cleanBins = bins.filter((b) => b === 'flow').length;
    const flowPct = Math.round((cleanBins / SEGMENTS) * 100);
    const timeFormat = db.settings.timeFormat === '24h' ? '24h' : '12h';
    const startLabel = formatClockTime(startMs, timeFormat);
    const endLabel = formatClockTime(endMs, timeFormat);

    return {
      label: latest.label,
      minutes: Math.max(1, Math.round(latest.elapsedSec / 60)),
      bins,
      blockedCount,
      unlockCount,
      flowPct,
      startLabel,
      endLabel,
    };
  }, [db.sessions, db.blockEvents, db.settings.timeFormat]);

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.rowBetween}>
        <View style={styles.iconRow}>
          <Radio size={14} color={theme.text} />
          <IndexLabel index="REC" label="SESSION RECAP" />
        </View>
        {rec && (
          <Text style={[styles.pctText, { color: theme.text }]}>
            {rec.flowPct}% FLOW
          </Text>
        )}
      </View>

      {rec ? (
        <>
          <View>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {rec.label}
            </Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              {rec.minutes}m session · {rec.startLabel} – {rec.endLabel}
            </Text>
          </View>

          <View style={styles.strip}>
            {rec.bins.map((state, idx) => (
              <View
                key={idx}
                style={[
                  styles.seg,
                  {
                    backgroundColor:
                      state === 'flow'
                        ? theme.text
                        : state === 'blocked'
                        ? theme.danger
                        : theme.textMuted,
                    opacity: state === 'flow' ? 0.92 : state === 'blocked' ? 1 : 0.45,
                  },
                ]}
              />
            ))}
          </View>
          <MicroRuler ticks={21} />
          <GridCrosshair bottom={6} right={6} size={7} />

          <View style={styles.legendRow}>
            <View style={styles.legItem}>
              <View style={[styles.dot, { backgroundColor: theme.text }]} />
              <Text style={[styles.legTxt, { color: theme.textMuted }]}>FLOW</Text>
            </View>
            <View style={styles.legItem}>
              <View style={[styles.dot, { backgroundColor: theme.danger }]} />
              <Text style={[styles.legTxt, { color: theme.textMuted }]}>
                BLOCKED ({rec.blockedCount})
              </Text>
            </View>
            <View style={styles.legItem}>
              <View style={[styles.dot, { backgroundColor: theme.textMuted, opacity: 0.55 }]} />
              <Text style={[styles.legTxt, { color: theme.textMuted }]}>
                UNLOCK ({rec.unlockCount})
              </Text>
            </View>
          </View>
        </>
      ) : (
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Finish your first focus session to view its timeline.
        </Text>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pctText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8, fontVariant: ['tabular-nums'] },
  title: { fontSize: 17, fontWeight: '900', letterSpacing: -0.3 },
  sub: { fontSize: 11.5, marginTop: 2 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 18 },
  seg: { flex: 1, height: '100%', borderRadius: 2 },
  legendRow: { flexDirection: 'row', gap: 14, marginTop: 2 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legTxt: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.7 },
});
