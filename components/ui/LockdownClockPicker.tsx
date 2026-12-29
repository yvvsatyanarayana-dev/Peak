import React, { useMemo, useRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { Lock, Minus, Plus } from 'lucide-react-native';
import { useNowMinBucket, usePeakTheme } from '@/context/PeakContext';
import { Button } from '@/components/ui/Button';
import { IndexLabel } from '@/components/ui/HudPrimitives';

interface LockdownClockPickerProps {
  minutes: number;
  onChangeMinutes: (next: number) => void;
  onConfirmLock: (mins: number) => void;
}

const SIZE = 152;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 56;
const STROKE = 8;

const QUICK_SNAPS = [15, 45, 60, 180];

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

/**
 * Piecewise dial mapping:
 * - 0°..180° -> 5m..120m (5m steps for fine short-lock precision)
 * - 180°..360° -> 120m..1440m (30m steps up to 24h)
 */
function minutesToAngle(mins: number): number {
  const m = Math.max(5, Math.min(1440, mins));
  if (m <= 120) {
    return ((m - 5) / 115) * 180;
  }
  return 180 + ((m - 120) / 1320) * 180;
}

function angleToMinutes(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  if (d <= 180) {
    const raw = 5 + (d / 180) * 115;
    return Math.max(5, Math.min(120, Math.round(raw / 5) * 5));
  }
  const raw = 120 + ((d - 180) / 180) * 1320;
  return Math.max(120, Math.min(1440, Math.round(raw / 30) * 30));
}

function formatDurationHero(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatUnlockAt(mins: number, baseMs: number): string {
  const d = new Date(baseMs + mins * 60_000);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${ampm}`;
}

export const LockdownClockPicker: React.FC<LockdownClockPickerProps> = React.memo(
  function LockdownClockPicker({ minutes, onChangeMinutes, onConfirmLock }) {
    const { theme, hapticTap } = usePeakTheme();
    const nowMinBucket = useNowMinBucket();
    const lastSnappedRef = useRef(minutes);

    const angle = minutesToAngle(minutes);
    const thumb = polar(CX, CY, R, angle);
    const arcPath = describeArc(CX, CY, R, 0, angle);

    const updateFromLocalCoords = (locX: number, locY: number) => {
      const dx = locX - CX;
      const dy = locY - CY;
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;
      const next = angleToMinutes(deg);
      if (next !== lastSnappedRef.current) {
        lastSnappedRef.current = next;
        hapticTap('light');
        onChangeMinutes(next);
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
      [onChangeMinutes]
    );

    const adjust = (delta: number) => {
      hapticTap('light');
      const next = Math.max(5, Math.min(1440, minutes + delta));
      lastSnappedRef.current = next;
      onChangeMinutes(next);
    };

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

    return (
      <View style={[styles.wrap, { borderTopColor: theme.border }]}>
        <View style={styles.topRow}>
          <IndexLabel index="TIMER" label="DRAG DIAL" />
          <Text style={[styles.unlockBadge, { color: theme.accent }]}>
            UNLOCKS {formatUnlockAt(minutes, nowMinBucket * 60_000)}
          </Text>
        </View>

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
            <Text style={[styles.durationText, { color: theme.text }]}>
              {formatDurationHero(minutes)}
            </Text>
            <Text style={[styles.subDuration, { color: theme.textMuted }]}>
              {minutes >= 60 ? `${minutes} MIN` : 'DURATION'}
            </Text>
          </View>
        </View>

        {/* Compact Stepper + 4 Quick Snaps in One Row */}
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => adjust(minutes > 120 ? -30 : -5)}
            style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            hitSlop={6}
          >
            <Minus size={13} color={theme.text} />
          </Pressable>

          <View style={styles.snapGroup}>
            {QUICK_SNAPS.map((m) => {
              const active = minutes === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    hapticTap('light');
                    lastSnappedRef.current = m;
                    onChangeMinutes(m);
                  }}
                  style={[
                    styles.snapChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: active ? theme.primaryText : theme.textSecondary,
                    }}
                  >
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => adjust(minutes >= 120 ? 30 : 5)}
            style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            hitSlop={6}
          >
            <Plus size={13} color={theme.text} />
          </Pressable>
        </View>

        <Button
          title={`Lock Rules · ${formatDurationHero(minutes)}`}
          variant="danger"
          compact
          fullWidth
          icon={<Lock size={14} color="#FFFFFF" />}
          onPress={() => onConfirmLock(minutes)}
          style={{ marginTop: 10 }}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unlockBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  dialContainer: {
    width: SIZE,
    height: SIZE,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationText: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  subDuration: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  snapGroup: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  snapChip: {
    flex: 1,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
