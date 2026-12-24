import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { usePeakTheme } from '@/context/PeakContext';

interface SegmentedMeterProps {
  value: number; // 0..1
  segments?: number;
  height?: number;
  inverted?: boolean;
  style?: ViewStyle;
}

const SEGMENT_INDICES_CACHE: Record<number, number[]> = {};
function getSegmentIndices(count: number): number[] {
  let cached = SEGMENT_INDICES_CACHE[count];
  if (!cached) {
    cached = Array.from({ length: count }, (_, i) => i);
    SEGMENT_INDICES_CACHE[count] = cached;
  }
  return cached;
}

/**
 * Hardware-inspired discrete monochrome LED bar meter (zero gradients).
 */
export const SegmentedMeter: React.FC<SegmentedMeterProps> = React.memo(function SegmentedMeter({
  value,
  segments = 18,
  height = 8,
  inverted = false,
  style,
}) {
  const { theme } = usePeakTheme();
  const clamped = Math.max(0, Math.min(1, value));
  const filledCount = Math.round(clamped * segments);
  const indices = getSegmentIndices(segments);

  const activeColor = inverted ? theme.primaryText : theme.text;
  const inactiveColor = inverted
    ? theme.isDark
      ? 'rgba(0,0,0,0.14)'
      : 'rgba(255,255,255,0.20)'
    : theme.isDark
    ? '#1B1B20'
    : '#E4E4E7';

  return (
    <View style={[styles.meterRow, style]}>
      {indices.map((idx) => {
        const isOn = idx < filledCount;
        const isLeading = isOn && idx === filledCount - 1;
        return (
          <View
            key={idx}
            style={{
              flex: 1,
              height,
              borderRadius: Math.min(2, height / 2),
              backgroundColor: isOn ? activeColor : inactiveColor,
              opacity: isOn ? (isLeading ? 1 : 0.88) : 1,
            }}
          />
        );
      })}
    </View>
  );
});

interface RegistrationCornersProps {
  color?: string;
  size?: number;
  inset?: number;
}

/**
 * Minimal architectural corner L-brackets framing hero instrument tiles.
 */
export const RegistrationCorners: React.FC<RegistrationCornersProps> = () => null;

interface IndexLabelProps {
  index: string;
  label: string;
  inverted?: boolean;
}

/**
 * Swiss technical cell label e.g. "01 / FOCUS"
 */
export const IndexLabel: React.FC<IndexLabelProps> = React.memo(function IndexLabel({ index, label, inverted = false }) {
  const { theme } = usePeakTheme();
  const dimNum = inverted
    ? theme.isDark
      ? 'rgba(0,0,0,0.48)'
      : 'rgba(255,255,255,0.52)'
    : theme.textMuted;
  const dimSep = inverted
    ? theme.isDark
      ? 'rgba(0,0,0,0.30)'
      : 'rgba(255,255,255,0.32)'
    : theme.borderStrong;
  const dimTxt = inverted
    ? theme.isDark
      ? 'rgba(0,0,0,0.68)'
      : 'rgba(255,255,255,0.74)'
    : theme.textMuted;

  return (
    <View style={styles.idxRow}>
      <Text style={[styles.idxNum, { color: dimNum }]}>{index}</Text>
      <Text style={[styles.idxSep, { color: dimSep }]}>/</Text>
      <Text style={[styles.idxText, { color: dimTxt }]}>{label}</Text>
    </View>
  );
});

/**
 * Disabled dot-grid backdrop placeholder for clean, noise-free Bento surfaces.
 */
export const DotGridBackdrop: React.FC<{
  inverted?: boolean;
  spacing?: number;
  opacity?: number;
  breathing?: boolean;
}> = () => null;

/**
 * Disabled ambient backdrop placeholder.
 * Strictly grayscale (zero neon/indigo/purple AI-slop).
 */
export const GlassAmbientBackdrop: React.FC = () => null;

/**
 * Live breathing hardware telemetry indicator dot.
 */
export const PulseDot: React.FC<{ color?: string; size?: number; active?: boolean }> = React.memo(
  function PulseDot({ color, size = 6, active = true }) {
    const { theme } = usePeakTheme();
    const dotColor = color ?? theme.text;
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: dotColor,
          opacity: active ? 1 : 0.4,
        }}
      />
    );
  }
);

const styles = StyleSheet.create({
  meterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    width: '100%',
  },
  corner: {
    position: 'absolute',
  },
  idxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  idxNum: {
    fontSize: 9,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.6,
  },
  idxSep: {
    fontSize: 9,
    fontWeight: '600',
  },
  idxText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
});
