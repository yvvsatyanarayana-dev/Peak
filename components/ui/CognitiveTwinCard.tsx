import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BrainCircuit, ShieldAlert, Zap } from 'lucide-react-native';
import { usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { PeakNative } from '@/modules/peak-blocker/src';

export const CognitiveTwinCard: React.FC = React.memo(function CognitiveTwinCard() {
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const timer = usePeakTimerStatus();
  const { theme, db, updateSettings, hapticTap } = usePeak();
  const [twin, setTwin] = useState(() => PeakNative.getCognitiveTwinState());
  const timerSnapRef = useRef({
    isRunning: timer.isRunning,
    accumulatedFocusSec: timer.elapsedMin * 60,
  });
  timerSnapRef.current = {
    isRunning: timer.isRunning,
    accumulatedFocusSec: timer.elapsedMin * 60,
  };

  const enabled = db.settings.cognitiveTwinEnabled !== false;

  useEffect(() => {
    if (!enabled || !isFocused) return;
    let isActive = AppState.currentState === 'active';
    const poll = () => {
      if (!isActive) return;
      const native = PeakNative.getCognitiveTwinState();
      if (PeakNative.isAvailable()) {
        setTwin(native);
      } else {
        const snap = timerSnapRef.current;
        setTwin({
          cognitiveLoad: snap.isRunning ? 48 : 22,
          distractionRisk: snap.isRunning ? 14 : 28,
          flowProbability: snap.isRunning ? 84 : 52,
          flowActive: snap.isRunning && snap.accumulatedFocusSec >= 180,
          switchEntropy: 0,
          sessionDepthSec: snap.isRunning ? snap.accumulatedFocusSec : 0,
          preemptionsToday: 0,
        });
      }
    };
    queueMicrotask(poll);
    const id = setInterval(poll, 3000);
    const sub = AppState.addEventListener('change', (next) => {
      isActive = next === 'active';
      if (isActive) poll();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [enabled, isFocused, timer.isRunning]);

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <PulseDot
            size={5.5}
            active={enabled && twin.flowActive}
            color={twin.flowActive ? theme.emerald : theme.primary}
          />
          <IndexLabel index="AI" label="SMART FOCUS GUARD" />
        </View>
        <Pressable
          onPress={() => {
            hapticTap('medium');
            updateSettings({ cognitiveTwinEnabled: !enabled });
          }}
          style={[
            styles.toggleBtn,
            {
              backgroundColor: enabled ? theme.primary : theme.surfaceAlt,
              borderColor: enabled ? theme.primary : theme.border,
            },
          ]}
        >
          <BrainCircuit size={11} color={enabled ? theme.primaryText : theme.textSecondary} />
          <Text
            style={[
              styles.toggleTxt,
              { color: enabled ? theme.primaryText : theme.textSecondary },
            ]}
          >
            {enabled ? 'ACTIVE' : 'OFF'}
          </Text>
        </Pressable>
      </View>

      {/* Live 3-Metric Neural Telemetry */}
      <View style={styles.grid}>
        <View style={[styles.cell, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Text style={[styles.cellLbl, { color: theme.textMuted }]}>MENTAL LOAD</Text>
          <Text style={[styles.cellVal, { color: theme.text }]}>{twin.cognitiveLoad}%</Text>
        </View>
        <View style={[styles.cell, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Text style={[styles.cellLbl, { color: theme.textMuted }]}>SCROLL RISK</Text>
          <Text
            style={[
              styles.cellVal,
              { color: twin.distractionRisk >= 72 ? theme.danger : theme.text },
            ]}
          >
            {twin.distractionRisk}%
          </Text>
        </View>
        <View style={[styles.cell, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Text style={[styles.cellLbl, { color: theme.textMuted }]}>FOCUS FLOW</Text>
          <Text
            style={[
              styles.cellVal,
              { color: twin.flowActive ? theme.emerald : theme.primary },
            ]}
          >
            {twin.flowProbability}%
          </Text>
        </View>
      </View>

      <SegmentedMeter value={twin.flowProbability / 100} segments={16} height={5} />

      <View style={styles.footRow}>
        <View style={styles.footItem}>
          <Zap size={11} color={twin.flowActive ? theme.emerald : theme.textMuted} />
          <Text style={[styles.footTxt, { color: theme.textSecondary }]}>
            {twin.flowActive ? 'DEEP FOCUS ACTIVE' : `FOCUSED ${Math.floor(twin.sessionDepthSec / 60)}M`}
          </Text>
        </View>
        <View style={styles.footItem}>
          <ShieldAlert size={11} color={theme.textMuted} />
          <Text style={[styles.footTxt, { color: theme.textMuted }]}>
            {twin.preemptionsToday} BLOCKED EARLY
          </Text>
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  toggleTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  grid: {
    flexDirection: 'row',
    gap: 7,
  },
  cell: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  cellLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  cellVal: {
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  footRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  footTxt: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
