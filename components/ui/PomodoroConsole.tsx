import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { Minus, Plus } from 'lucide-react-native';
import { useNowMinBucket, usePeakTheme } from '@/context/PeakContext';

interface PomodoroConsoleProps {
  focusMin: number;
  breakMin: number;
  cycles: number;
  singleTimer?: boolean;
  onChangeFocus: (n: number) => void;
  onChangeBreak: (n: number) => void;
  onChangeCycles: (n: number) => void;
}

type ParamTab = 'focus' | 'break' | 'cycles';

const SIZE = 148;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 54;
const STROKE = 8;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const clamped = Math.max(2, Math.min(359.5, endDeg));
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, clamped);
  const largeArc = clamped - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function formatEndClock(totalMinutes: number, baseMs: number): string {
  const d = new Date(baseMs + totalMinutes * 60_000);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${ampm}`;
}

function formatTotalSpan(totalMin: number): string {
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export const PomodoroConsole: React.FC<PomodoroConsoleProps> = React.memo(function PomodoroConsole({
  focusMin,
  breakMin,
  cycles,
  singleTimer = false,
  onChangeFocus,
  onChangeBreak,
  onChangeCycles,
}) {
  const { theme, hapticTap } = usePeakTheme();
  const nowMinBucket = useNowMinBucket();
  const [activeTab, setActiveTab] = useState<ParamTab>('focus');
  const currentTab: ParamTab = singleTimer ? 'focus' : activeTab;

  const totalSessionMin = singleTimer
    ? focusMin
    : focusMin * cycles + breakMin * Math.max(0, cycles - 1);

  const activeConfig =
    currentTab === 'focus'
      ? {
          label: singleTimer ? 'DURATION' : 'FOCUS',
          value: focusMin,
          min: 5,
          max: singleTimer ? 180 : 120,
          step: 5,
          unit: 'm',
          presets: [15, 25, 45, 60, 90],
          onChange: onChangeFocus,
        }
      : currentTab === 'break'
      ? {
          label: 'BREAK',
          value: breakMin,
          min: 1,
          max: 30,
          step: 1,
          unit: 'm',
          presets: [3, 5, 10, 15],
          onChange: onChangeBreak,
        }
      : {
          label: 'CYCLES',
          value: cycles,
          min: 1,
          max: 12,
          step: 1,
          unit: '×',
          presets: [1, 2, 4, 6, 8],
          onChange: onChangeCycles,
        };

  const activeConfigRef = useRef(activeConfig);
  activeConfigRef.current = activeConfig;
  const lastSnappedRef = useRef(activeConfig.value);

  const updateFromLocalCoords = (locX: number, locY: number) => {
    const cfg = activeConfigRef.current;
    const dx = locX - CX;
    const dy = locY - CY;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const ratio = deg / 360;
    const raw = cfg.min + ratio * (cfg.max - cfg.min);
    const snapped = Math.max(cfg.min, Math.min(cfg.max, Math.round(raw / cfg.step) * cfg.step));
    if (snapped !== lastSnappedRef.current) {
      lastSnappedRef.current = snapped;
      hapticTap('light');
      cfg.onChange(snapped);
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          updateFromLocalCoords(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
        onPanResponderMove: (evt) => {
          updateFromLocalCoords(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const dialRatio =
    (activeConfig.value - activeConfig.min) / Math.max(1, activeConfig.max - activeConfig.min);
  const angle = Math.max(6, Math.min(359, dialRatio * 360));
  const thumb = polar(CX, CY, R, angle);
  const arcPath = describeArc(CX, CY, R, 0, angle);

  const ticks = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const deg = i * 15;
        const isMajor = i % 6 === 0;
        const p1 = polar(CX, CY, R + 9, deg);
        const p2 = polar(CX, CY, R + (isMajor ? 14 : 11.5), deg);
        return { p1, p2, isMajor };
      }),
    []
  );

  const adjust = (delta: number) => {
    const next = Math.max(activeConfig.min, Math.min(activeConfig.max, activeConfig.value + delta));
    if (next === activeConfig.value) return;
    hapticTap('light');
    lastSnappedRef.current = next;
    activeConfig.onChange(next);
  };

  return (
    <View style={[styles.wrap, { borderTopColor: theme.border }]}>
      {/* Live Cycle Timeline Header */}
      <View style={styles.timelineHead}>
        <Text style={[styles.timelineMeta, { color: theme.textMuted }]}>
          TOTAL {formatTotalSpan(totalSessionMin).toUpperCase()}
        </Text>
        <Text style={[styles.timelineEnd, { color: theme.accent }]}>
          ENDS {formatEndClock(totalSessionMin, nowMinBucket * 60_000)}
        </Text>
      </View>

      {/* Interactive Radial SVG Clock Dial */}
      <View
        pointerEvents="box-only"
        {...panResponder.panHandlers}
        style={styles.dialContainer}
      >
        <Svg width={SIZE} height={SIZE}>
          <G>
            {ticks.map((t, idx) => (
              <Line
                key={idx}
                x1={t.p1.x}
                y1={t.p1.y}
                x2={t.p2.x}
                y2={t.p2.y}
                stroke={t.isMajor ? theme.textMuted : theme.borderStrong}
                strokeWidth={t.isMajor ? 1.5 : 1}
                strokeLinecap="round"
              />
            ))}
            <Circle
              cx={CX}
              cy={CY}
              r={R}
              stroke={theme.surfaceAlt}
              strokeWidth={STROKE}
              fill="none"
            />
            <Path
              d={arcPath}
              stroke={theme.primary}
              strokeWidth={STROKE}
              strokeLinecap="round"
              fill="none"
            />
            <Circle
              cx={thumb.x}
              cy={thumb.y}
              r={7.5}
              fill={theme.surface}
              stroke={theme.primary}
              strokeWidth={3}
            />
          </G>
        </Svg>

        <View pointerEvents="none" style={styles.centerReadout}>
          <Text style={[styles.dialValue, { color: theme.text }]}>
            {activeConfig.value}
            {activeConfig.unit}
          </Text>
          <Text style={[styles.dialSub, { color: theme.textMuted }]}>
            {activeConfig.label}
          </Text>
        </View>
      </View>

      {/* 3 Selectable Bento Parameter Pills (Pomodoro only) */}
      {!singleTimer && (
        <View style={styles.paramRow}>
          {(
            [
              { id: 'focus' as const, label: 'FOCUS', val: `${focusMin}m`, raw: focusMin },
              { id: 'break' as const, label: 'BREAK', val: `${breakMin}m`, raw: breakMin },
              { id: 'cycles' as const, label: 'CYCLES', val: `${cycles}×`, raw: cycles },
            ] as const
          ).map((item) => {
            const active = currentTab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  hapticTap('light');
                  lastSnappedRef.current = item.raw;
                  setActiveTab(item.id);
                }}
                style={[
                  styles.paramPill,
                  {
                    backgroundColor: active ? theme.primary : theme.surfaceAlt,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.paramLbl,
                    { color: active ? theme.primaryText : theme.textMuted, opacity: active ? 0.78 : 1 },
                  ]}
                >
                  {item.label}
                </Text>
                <Text
                  style={[
                    styles.paramVal,
                    { color: active ? theme.primaryText : theme.text },
                  ]}
                >
                  {item.val}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Contextual Presets + Precision Stepper */}
      <View style={styles.controlRow}>
        <Pressable
          onPress={() => adjust(-activeConfig.step)}
          hitSlop={6}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Minus size={13} color={theme.text} />
        </Pressable>

        <View style={styles.presetStrip}>
          {activeConfig.presets.map((p) => {
            const isSel = activeConfig.value === p;
            return (
              <Pressable
                key={p}
                onPress={() => {
                  hapticTap('light');
                  lastSnappedRef.current = p;
                  activeConfig.onChange(p);
                }}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: isSel ? theme.primarySoft : theme.surfaceAlt,
                    borderColor: isSel ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '800',
                    color: isSel ? theme.accent : theme.textSecondary,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {p}
                  {activeConfig.unit}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => adjust(activeConfig.step)}
          hitSlop={6}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Plus size={13} color={theme.text} />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  timelineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timelineMeta: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  timelineEnd: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  dialContainer: {
    width: SIZE,
    height: SIZE,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialValue: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  dialSub: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 1,
  },
  paramRow: {
    flexDirection: 'row',
    gap: 6,
  },
  paramPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  paramLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  paramVal: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetStrip: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
  },
  presetChip: {
    flex: 1,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
