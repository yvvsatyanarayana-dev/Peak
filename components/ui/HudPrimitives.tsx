import React, { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { usePeak } from '@/context/PeakContext';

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
  const { theme } = usePeak();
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
  const { theme } = usePeak();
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
 * Architectural monochrome dot-matrix backdrop for hero Bento modules.
 * Lightweight vector pattern (zero blur, zero images).
 */
export const DotGridBackdrop: React.FC<{
  inverted?: boolean;
  spacing?: number;
  opacity?: number;
  breathing?: boolean;
}> = React.memo(function DotGridBackdrop({
  inverted = false,
  spacing = 14,
  opacity = 1,
  breathing = false,
}) {
  const { theme } = usePeak();
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!breathing) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.48,
          duration: 1800,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathing, pulse]);

  const dotColor = inverted
    ? theme.isDark
      ? 'rgba(0,0,0,0.09)'
      : 'rgba(255,255,255,0.12)'
    : theme.isDark
    ? 'rgba(255,255,255,0.065)'
    : 'rgba(9,9,11,0.065)';

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { opacity: breathing ? Animated.multiply(pulse, opacity) : opacity },
      ]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id={inverted ? 'dotInv' : 'dotBase'}
            width={spacing}
            height={spacing}
            patternUnits="userSpaceOnUse"
          >
            <Circle cx={spacing / 2} cy={spacing / 2} r={1} fill={dotColor} />
          </Pattern>
        </Defs>
        <Rect
          width="100%"
          height="100%"
          fill={`url(#${inverted ? 'dotInv' : 'dotBase'})`}
        />
      </Svg>
    </Animated.View>
  );
});

/**
 * Disabled ambient backdrop placeholder.
 * Strictly grayscale (zero neon/indigo/purple AI-slop).
 */
export const GlassAmbientBackdrop: React.FC = () => null;

/**
 * Live breathing hardware telemetry indicator dot.
 */
export const PulseDot: React.FC<{ color?: string; size?: number; active?: boolean }> = ({
  color,
  size = 6,
  active = true,
}) => {
  const { theme } = usePeak();
  const [opacity] = useState(() => new Animated.Value(1));
  const [ringScale] = useState(() => new Animated.Value(1));
  const [ringOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) {
      opacity.setValue(0.45);
      ringScale.setValue(1);
      ringOpacity.setValue(0);
      return;
    }
    const useNative = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.4, duration: 950, useNativeDriver: useNative }),
          Animated.timing(opacity, { toValue: 1, duration: 950, useNativeDriver: useNative }),
        ]),
        Animated.sequence([
          Animated.parallel([
            Animated.timing(ringScale, { toValue: 2.35, duration: 1400, useNativeDriver: useNative }),
            Animated.sequence([
              Animated.timing(ringOpacity, { toValue: 0.55, duration: 200, useNativeDriver: useNative }),
              Animated.timing(ringOpacity, { toValue: 0, duration: 1200, useNativeDriver: useNative }),
            ]),
          ]),
          Animated.delay(500),
          Animated.parallel([
            Animated.timing(ringScale, { toValue: 1, duration: 0, useNativeDriver: useNative }),
            Animated.timing(ringOpacity, { toValue: 0, duration: 0, useNativeDriver: useNative }),
          ]),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, opacity, ringScale, ringOpacity]);

  const dotColor = color ?? theme.text;
  return (
    <View style={{ width: size * 2.2, height: size * 2.2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1,
          borderColor: dotColor,
          opacity: ringOpacity,
          transform: [{ scale: ringScale }],
        }}
      />
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: dotColor,
          opacity,
        }}
      />
    </View>
  );
};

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
