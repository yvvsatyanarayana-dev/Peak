import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useFocusLock } from '@/context/FocusLockContext';

interface ProgressRingProps {
  size: number;
  strokeWidth: number;
  progress: number; // 0..1
  color?: string;
  secondaryColor?: string;
  trackColor?: string;
  children?: React.ReactNode;
}

export const ProgressRing: React.FC<ProgressRingProps> = React.memo(function ProgressRing({
  size,
  strokeWidth,
  progress,
  color,
  trackColor,
  children,
}) {
  const { theme } = useFocusLock();
  const clamped = Math.max(0, Math.min(1, progress));
  const half = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}
      >
        <Circle
          cx={half}
          cy={half}
          r={radius}
          stroke={trackColor ?? theme.borderStrong}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={half}
          cy={half}
          r={radius}
          stroke={color ?? theme.primary}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={`${offset}`}
          strokeLinecap="butt"
        />
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
